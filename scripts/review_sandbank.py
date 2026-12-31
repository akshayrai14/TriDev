"""Real-input jumping, opposite-bank transfers and horse/camel riding coverage."""
import argparse
import asyncio
import json
import math
import pathlib
import sys

from playwright.async_api import async_playwright, expect
from review_app import ready, roam_menu, state, hold_until, arrive
from review_details import walk_to, touch_hold
from review_boats import boat, steer_home

OUT = pathlib.Path(__file__).resolve().parents[1] / "test-results"


async def land(page):
    return await page.evaluate("window.__banaras.getLandSimulation()")


async def samples(page, milliseconds):
    return await page.evaluate("""ms => new Promise(resolve => {
        const start = performance.now(), frames = [];
        function frame(now) {
            const s = window.__banaras.getLandSimulation(), g = window.__banaras.getState();
            frames.push({y:s.character.position[1], position:s.character.position,
                grounded:s.grounded, saddle:s.character.saddle, velocity:s.velocity,
                camera:window.__banaras.getCamera().focus[1], world:window.__banaras.getCamera().worldOrigin,
                mount:g.mount?.phase, ride:g.ride?.phase});
            if (now-start >= ms) resolve(frames); else requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
    })""", milliseconds)


async def turn_animal(page, target):
    for _ in range(160):
        current = (await state(page))["mount"]["heading"]
        error = math.atan2(math.sin(target - current), math.cos(target - current))
        if abs(error) < 0.065:
            return
        key = "KeyA" if error > 0 else "KeyD"
        await page.keyboard.down(key)
        await page.wait_for_timeout(90)
        await page.keyboard.up(key)
        await page.wait_for_timeout(100)
    raise AssertionError("The animal could not be turned with its steering controls.")


async def jump_check(page, cdp=None):
    await page.wait_for_timeout(1000)
    before = (await land(page))["character"]["position"][1]
    if cdp:
        task = asyncio.create_task(samples(page, 1300))
        await touch_hold(page, cdp, "Jump", milliseconds=1250)
        frames = await task
    else:
        await page.keyboard.down("Space")
        frames = await samples(page, 1250)
        await page.keyboard.down("Space")
        await page.wait_for_timeout(200)
        await page.keyboard.up("Space")
    rise = max(frame["y"] for frame in frames) - before
    camera = max(frame["camera"] for frame in frames) - min(frame["camera"] for frame in frames)
    assert 0.95 < rise < 1.20, f"Incorrect jump height: {rise}"
    assert camera < 0.07, f"Jumping moved the whole view: {camera}"
    assert all(frame["world"] == [0, 0, 0] for frame in frames)
    assert (await land(page))["grounded"], "Holding jump repeatedly launched the character."
    return {"jump_height": round(rise, 3), "camera_travel": round(camera, 4)}


async def cross(page, cdp=None):
    if cdp:
        await touch_hold(page, cdp, "Walk right", "() => window.__banaras.getState().nearBoat?.id === 'assi-motor'")
        await page.get_by_role("button", name="Take a boat ride", exact=True).tap()
    else:
        await hold_until(page, "ArrowRight", "() => window.__banaras.getState().nearBoat?.id === 'assi-motor'")
        await page.get_by_role("button", name="Take a boat ride", exact=True).click()
    await page.wait_for_function("() => window.__banaras.getState().ride?.phase === 'sailing'", timeout=25_000)
    crew = (await boat(page))["crewId"]
    journal = await page.evaluate("localStorage.getItem('banaras-ghat-walk-v1')")
    walked = (await state(page))["distanceWalked"]
    if cdp:
        button = page.get_by_role("button", name="Boat forward", exact=True)
        box = await button.bounding_box()
        assert box
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": box["x"] + box["width"] / 2, "y": box["y"] + box["height"] / 2, "id": 1}]})
    else:
        await page.keyboard.down("KeyW")
    try:
        await page.wait_for_function("() => window.__banaras.getState().ride.grounded && window.__banaras.getState().ride.speed < .16", timeout=75_000)
    finally:
        if cdp:
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        else:
            await page.keyboard.up("KeyW")
    await page.wait_for_function("() => window.__banaras.getState().ride.canDisembark", timeout=8000)
    assert await page.get_by_role("button", name="Get off on sand", exact=False).is_enabled()
    assert await page.get_by_role("button", name="Push off sand", exact=True).is_enabled()
    assert (await state(page))["distanceWalked"] == walked
    await page.screenshot(path=str(OUT / ("sand-mobile-beach.png" if cdp else "sand-beach-landing.png")))
    if cdp:
        await page.get_by_role("button", name="Get off on sand", exact=False).tap()
    else:
        await page.get_by_role("button", name="Get off on sand", exact=False).click()
    await page.wait_for_function("() => !window.__banaras.getState().ride", timeout=25_000)
    assert (await state(page))["region"] == "sand"
    assert (await land(page))["grounded"]
    assert (await state(page))["returnBoat"]
    assert await page.evaluate("localStorage.getItem('banaras-ghat-walk-v1')") == journal
    assert (await boat(page))["crewId"] == crew
    return journal, crew


async def mount_nearby(page, kind, cdp=None):
    animals = (await land(page))["animals"]
    position = (await land(page))["character"]["position"]
    target = min((animal for animal in animals if animal["kind"] == kind),
        key=lambda animal: math.hypot(animal["x"] - position[0], animal["z"] - position[2]))
    await page.get_by_role("button", name="Face north along the walk").click()
    # Stay river-side of the camp and approach the animal's side, not its chest.
    await walk_to(page, target["x"] - 3.0, position[2], radius=0.3)
    await walk_to(page, target["x"] - 2.5, target["z"], radius=0.3)
    await page.wait_for_function("kind => window.__banaras.getState().nearAnimal?.kind === kind", arg=kind)
    await page.screenshot(path=str(OUT / f"sand-{'mobile-' if cdp else ''}{kind}-close.png"))
    if cdp:
        await page.get_by_role("button", name=f"Ride {kind}", exact=True).tap()
    else:
        await page.get_by_role("button", name=f"Ride {kind}", exact=True).click()
    transfer = await samples(page, 2800)
    await page.wait_for_function("() => window.__banaras.getState().mount?.phase === 'riding'", timeout=12_000)
    assert any(frame["mount"] == "mounting" for frame in transfer)
    assert any(0 < frame["saddle"] < 1 for frame in transfer)
    assert all(math.dist(a["position"], b["position"]) < 0.32 for a, b in zip(transfer, transfer[1:])), "Mounting teleported the character."
    pose = (await land(page))["character"]
    assert pose["saddle"] == 1 and pose["seated"] == 0
    assert pose["legSplay"][0] < -0.5 and pose["legSplay"][1] > 0.5
    await page.wait_for_timeout(1500)
    await page.screenshot(path=str(OUT / f"sand-{'mobile-' if cdp else ''}riding-{kind}.png"))
    return target["id"]


async def dismount(page, kind, cdp=None):
    await page.wait_for_function("() => window.__banaras.getState().mount?.canDismount", timeout=12_000)
    button = page.get_by_role("button", name=f"Dismount {kind}", exact=False)
    await (button.tap() if cdp else button.click())
    await page.wait_for_function("() => !window.__banaras.getState().mount", timeout=12_000)
    assert (await land(page))["character"]["saddle"] == 0
    assert (await land(page))["grounded"]
    before = (await land(page))["character"]["position"]
    await page.keyboard.down("ArrowUp")
    await page.wait_for_timeout(350)
    await page.keyboard.up("ArrowUp")
    assert math.dist((await land(page))["character"]["position"], before) > 0.3, "Dismount left the character trapped in the animal."


async def run_desktop(browser, url, errors, quick):
    context = await browser.new_context(viewport={"width": 1440, "height": 960}, device_scale_factor=1)
    page = await context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
    results = {}
    try:
        await roam_menu(page, url)
        await ready(page)
        await page.get_by_role("button", name="Free Roam").click()
        results["city_jump"] = await jump_check(page)
        for running, name in [(False, "walk"), (True, "run")]:
            if running:
                await page.keyboard.down("Shift")
            await page.keyboard.down("KeyW")
            # The gait accelerates into its stride, so let it settle before
            # measuring; the guarantee is about sustained pace, not the launch.
            await page.wait_for_timeout(500)
            start = await page.evaluate("({p:window.__banaras.getLandSimulation().character.position, time:window.__banaras.getBoatSimulation().time})")
            await page.wait_for_timeout(900)
            end = await page.evaluate("({p:window.__banaras.getLandSimulation().character.position, time:window.__banaras.getBoatSimulation().time})")
            await page.keyboard.up("KeyW")
            await page.keyboard.up("Shift")
            speed = math.hypot(end["p"][0] - start["p"][0], end["p"][2] - start["p"][2]) / (end["time"] - start["time"])
            assert abs(speed - (8 if running else 4.2)) < 0.28, (name, speed)
            results[name + "_speed"] = round(speed, 3)
        await arrive(page, "Assi", "assi")
        print("Jump and movement verified; crossing to the sandbank.", flush=True)
        journal, crew = await cross(page)
        results["sand_jump"] = await jump_check(page)
        await page.screenshot(path=str(OUT / "sand-walking-ashore.png"))
        horse = await mount_nearby(page, "horse")
        print("Mounted the horse; checking steering, pace, pause and beach boundaries.", flush=True)
        # A clear northward track along the water, outside the shade camp.
        await turn_animal(page, math.pi)
        await page.keyboard.down("Shift")
        await page.keyboard.down("KeyW")
        try:
            await page.wait_for_function("() => window.__banaras.getState().mount.speed > 11.7", timeout=12_000)
            results["horse_speed"] = (await state(page))["mount"]["speed"]
            await page.wait_for_timeout(1800)
            await page.screenshot(path=str(OUT / "sand-horse-canter.png"))
        finally:
            await page.keyboard.up("KeyW")
            await page.keyboard.up("Shift")
        await page.wait_for_timeout(1900)
        before = await state(page)
        await page.mouse.move(950, 470)
        await page.mouse.down()
        await page.mouse.move(1180, 490, steps=8)
        await page.mouse.up()
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(250)
        after = await state(page)
        assert abs(after["heading"] - before["heading"]) > 0.1
        assert abs(after["mount"]["heading"] - before["mount"]["heading"]) < 0.01, "Looking around steered the animal."
        await page.get_by_role("button", name="Ghat atlas", exact=False).first.click()
        frozen = next(a for a in (await land(page))["animals"] if a["id"] == horse)
        clock = await page.evaluate("window.__banaras.getBoatSimulation().time")
        await page.wait_for_timeout(600)
        assert next(a for a in (await land(page))["animals"] if a["id"] == horse) == frozen
        assert await page.evaluate("window.__banaras.getBoatSimulation().time") == clock
        await page.get_by_role("button", name="Explore Assi Ghat", exact=True).click()
        assert await page.get_by_role("button", name="Start walking here").is_disabled()
        await page.get_by_role("button", name="Close panel").click()
        if not quick:
            await turn_animal(page, -math.pi / 2)
            await page.keyboard.down("Shift")
            await page.keyboard.down("KeyW")
            try:
                await page.wait_for_function("() => window.__banaras.getState().mount.blocked", timeout=20_000)
            finally:
                await page.keyboard.up("KeyW")
                await page.keyboard.up("Shift")
            await page.wait_for_timeout(1300)
            animal = next(a for a in (await land(page))["animals"] if a["id"] == horse)
            edge = 169 + math.sin(animal["z"] * .012) * 8.5 + math.sin(animal["z"] * .028 + 1.4) * 3.8
            assert animal["x"] - edge >= 3.55, "The animal entered the river."
            results["horse_shore_clearance"] = round(animal["x"] - edge, 3)
        await dismount(page, "horse")
        await mount_nearby(page, "camel")
        await turn_animal(page, math.pi)
        await page.keyboard.down("Shift")
        await page.keyboard.down("KeyW")
        try:
            await page.wait_for_function("() => window.__banaras.getState().mount.speed > 7.2", timeout=12_000)
            results["camel_speed"] = (await state(page))["mount"]["speed"]
            await page.screenshot(path=str(OUT / "sand-camel-pacing.png"))
        finally:
            await page.keyboard.up("KeyW")
            await page.keyboard.up("Shift")
        await page.wait_for_timeout(1300)
        await dismount(page, "camel")
        assert await page.evaluate("localStorage.getItem('banaras-ghat-walk-v1')") == journal, "Sand walking or animal riding marked city ghats."
        assert (await state(page))["returnBoat"]
        print("Both animals ridden; returning to the same boat.", flush=True)
        landing = (await boat(page))["landing"]
        position = (await land(page))["character"]["position"]
        await page.get_by_role("button", name="Face north along the walk").click()
        await walk_to(page, position[0], position[2] - 3.5, radius=0.3)
        await walk_to(page, landing[0] + 3.2, position[2] - 3.5, radius=0.3)
        await walk_to(page, landing[0] + 1.2, landing[2], radius=0.3)
        await page.wait_for_function("() => window.__banaras.getState().nearBoat?.id === 'assi-motor'")
        await page.get_by_role("button", name="Take a boat ride", exact=True).click()
        await page.wait_for_function("() => window.__banaras.getState().ride?.phase === 'sailing'", timeout=25_000)
        assert (await boat(page))["crewId"] == crew
        await page.get_by_role("button", name="Push off sand", exact=True).click()
        await page.wait_for_timeout(4300)
        if not quick:
            await steer_home(page)
            assert (await state(page))["region"] == "ghats"
            results["round_trip"] = True
            await page.screenshot(path=str(OUT / "sand-round-trip-back-on-ghat.png"))
        results["journal_preserved_on_sand"] = True
        return results
    except Exception:
        await page.screenshot(path=str(OUT / "sand-error.png"))
        s = await state(page)
        print(json.dumps({"errors": errors, "state": {key: s[key] for key in ["x", "y", "z", "nearAnimal", "mount", "nearBoat", "ride", "returnBoat", "fps"]}}, indent=2), flush=True)
        raise
    finally:
        await context.close()


async def run_mobile(browser, url, errors):
    context = await browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
    page = await context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        await roam_menu(page, url)
        await ready(page)
        await page.get_by_role("button", name="Free Roam").tap()
        cdp = await context.new_cdp_session(page)
        result = {"jump": await jump_check(page, cdp)}
        journal, _ = await cross(page, cdp)
        await mount_nearby(page, "horse", cdp)
        await touch_hold(page, cdp, "Ride forward", milliseconds=1300)
        assert (await state(page))["mount"]["speed"] > 1
        await touch_hold(page, cdp, "Hold to slow down", milliseconds=1000)
        heading = (await state(page))["mount"]["heading"]
        await touch_hold(page, cdp, "Steer animal left", milliseconds=500)
        assert abs((await state(page))["mount"]["heading"] - heading) > 0.2
        assert await page.get_by_role("button", name="Hold to ride faster", exact=True).is_visible()
        await page.screenshot(path=str(OUT / "sand-mobile-animal-controls.png"))
        await dismount(page, "horse", cdp)
        await jump_check(page, cdp)
        assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        assert await page.evaluate("localStorage.getItem('banaras-ghat-walk-v1')") == journal
        result["touch_landing_mounting_steering_dismounting"] = True
        return result
    except Exception:
        await page.screenshot(path=str(OUT / "sand-mobile-error.png"))
        raise
    finally:
        await context.close()


async def run_production(browser, url, errors):
    context = await browser.new_context(viewport={"width": 1440, "height": 960}, device_scale_factor=1)
    page = await context.new_page()
    maps = {}
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
    page.on("response", lambda response: maps.update({response.url.rsplit("/", 1)[-1]: response.status}) if response.url.endswith(".webp") else None)
    try:
        await roam_menu(page, url)
        assert await page.evaluate("!window.__banaras && !window.__verdant"), "Development diagnostics entered production."
        await page.get_by_role("button", name="Free Roam").click()
        await page.keyboard.press("Space")
        await expect(page.locator(".location-details")).to_contain_text("In the air")
        await page.screenshot(path=str(OUT / "production-jump.png"))
        await page.wait_for_timeout(1100)
        await page.keyboard.down("ArrowRight")
        try:
            await page.get_by_role("button", name="Take a boat ride", exact=True).wait_for(timeout=12_000)
        finally:
            await page.keyboard.up("ArrowRight")
        journal = await page.evaluate("localStorage.getItem('banaras-ghat-walk-v1')")
        await page.get_by_role("button", name="Take a boat ride", exact=True).click()
        await expect(page.locator(".boat-hud .boat-status")).to_contain_text("Afloat", timeout=25_000)
        await page.keyboard.down("KeyW")
        try:
            await page.get_by_role("button", name="Get off on sand", exact=False).wait_for(timeout=75_000)
            await page.wait_for_timeout(3000)
        finally:
            await page.keyboard.up("KeyW")
        landing = page.get_by_role("button", name="Get off on sand", exact=False)
        await expect(landing).to_be_enabled(timeout=12_000)
        await landing.click()
        await page.locator("main.on-sandbank").wait_for(timeout=25_000)
        await page.get_by_role("button", name="Face north along the walk").click()
        await page.keyboard.down("ArrowRight")
        try:
            await page.get_by_role("button", name="Ride horse", exact=True).wait_for(timeout=12_000)
        finally:
            await page.keyboard.up("ArrowRight")
        await page.get_by_role("button", name="Ride horse", exact=True).click()
        dismount_button = page.get_by_role("button", name="Dismount horse", exact=False)
        await expect(dismount_button).to_be_enabled(timeout=15_000)
        await page.get_by_role("button", name="Daylight", exact=True).click()
        await page.keyboard.down("KeyA")
        await page.wait_for_timeout(280)
        await page.keyboard.up("KeyA")
        await page.mouse.move(920, 440)
        await page.mouse.down()
        await page.mouse.move(1350, 420, steps=12)
        await page.mouse.up()
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(900)
        await page.screenshot(path=str(OUT / "production-sand-horse-profile.png"))
        await page.keyboard.down("Shift")
        await page.keyboard.down("KeyW")
        await page.wait_for_timeout(3700)
        speed = float(await page.locator(".animal-hud .boat-speed strong").inner_text())
        await page.keyboard.up("KeyW")
        await page.keyboard.up("Shift")
        assert speed > 30, f"Production riding controls did not accelerate the horse: {speed}"
        await expect(dismount_button).to_be_enabled(timeout=12_000)
        await dismount_button.click()
        await page.locator("main.on-sandbank:not(.is-mounted)").wait_for(timeout=15_000)
        assert await page.get_by_role("button", name="Face your parked boat").is_visible()
        assert await page.evaluate("localStorage.getItem('banaras-ghat-walk-v1')") == journal
        assert len(maps) == 12 and all(status == 200 for status in maps.values()), maps
        await page.screenshot(path=str(OUT / "production-sandbank.png"))
        return {"no_development_hooks": True, "jump": True, "sand_landing": True, "mount_ride_dismount": True,
            "horse_kmh": speed, "local_materials_loaded": len(maps), "journal_preserved": True}
    except Exception:
        await page.screenshot(path=str(OUT / "production-sand-error.png"))
        raise
    finally:
        await context.close()


async def main(url, quick, mobile_only, production):
    OUT.mkdir(exist_ok=True)
    errors = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, args=["--enable-webgl", "--ignore-gpu-blocklist"] + (["--use-angle=d3d11"] if sys.platform == "win32" else []))
        try:
            results = {}
            if production:
                results["production"] = await run_production(browser, url, errors)
            elif not mobile_only:
                results["desktop"] = await run_desktop(browser, url, errors, quick)
            if not production and (not quick or mobile_only):
                results["mobile"] = await run_mobile(browser, url, errors)
            assert not errors, errors
            results["errors"] = errors
            filename = "production-sand-review.json" if production else "sand-mobile-review.json" if mobile_only else "sand-quick-review.json" if quick else "sand-review.json"
            (OUT / filename).write_text(json.dumps(results, indent=2), encoding="utf-8")
            print(json.dumps(results, indent=2))
        finally:
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:5174")
    parser.add_argument("--quick", action="store_true")
    parser.add_argument("--mobile-only", action="store_true")
    parser.add_argument("--production", action="store_true", help="Use only rendered UI, without development diagnostics.")
    args = parser.parse_args()
    asyncio.run(main(args.url, args.quick, args.mobile_only, args.production))
