"""Real-input browser coverage for boarding, free navigation, audio and beaching."""
import argparse
import asyncio
import json
import math
import pathlib
import sys
import time

from playwright.async_api import async_playwright
from review_app import ready, roam_menu, state, hold_until, arrive

OUT = pathlib.Path(__file__).resolve().parents[1] / "test-results"


async def boat(page, identifier="assi-motor"):
    return await page.evaluate("id => window.__banaras.getBoats().find(b => b.id === id)", identifier)


async def steer_home(page):
    deadline = time.monotonic() + 85
    held = set()
    try:
        while time.monotonic() < deadline:
            vessel = await boat(page)
            if vessel["landing"] and vessel["speed"] < 0.5:
                for key in held:
                    await page.keyboard.up(key)
                held = set()
                await page.wait_for_timeout(160)
            if (await state(page))["ride"]["canDisembark"]:
                break
            along = max(0, -vessel["z"] / 28)
            index = math.floor(along)
            t = along - index
            boundary = lambda i: math.sin(i * 0.13) * 7 + math.sin(i * 0.31) * 1.4
            shore = boundary(index) * (1 - t) + boundary(index + 1) * t
            target = shore + 17.5
            speed = min(5.2, max(0.18, (vessel["x"] - target) * 0.65))
            lateral = max(-1.7, min(1.7, (-9 - vessel["z"]) * 0.5))
            desired_heading = math.atan2(speed, -lateral)
            error = math.atan2(math.sin(desired_heading - vessel["yaw"]), math.cos(desired_heading - vessel["yaw"]))
            forward_speed = vessel["velocity"][0] * math.sin(vessel["yaw"]) + vessel["velocity"][1] * math.cos(vessel["yaw"])
            desired_speed = -math.hypot(speed, lateral)
            power = "KeyS" if forward_speed > desired_speed + 0.13 else "KeyW" if forward_speed < desired_speed - 0.13 else None
            steering = "KeyD" if error > 0.075 else "KeyA" if error < -0.075 else None
            keys = {key for key in [power, steering] if key}
            for key in held - keys:
                await page.keyboard.up(key)
            for key in keys - held:
                await page.keyboard.down(key)
            held = keys
            await page.wait_for_timeout(120)
        else:
            raise AssertionError(f"The boat could not be brought back to dry steps: {await boat(page)}")
    finally:
        for key in held:
            await page.keyboard.up(key)
    await page.keyboard.press("KeyE")
    await page.wait_for_function("() => !window.__banaras.getState().ride", timeout=20_000)


async def main(url, quick):
    OUT.mkdir(exist_ok=True)
    errors = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, args=["--enable-webgl", "--ignore-gpu-blocklist"] + (["--use-angle=d3d11"] if sys.platform == "win32" else []))
        context = await browser.new_context(viewport={"width": 1600, "height": 1000}, device_scale_factor=1)
        page = await context.new_page()
        await page.emulate_media(reduced_motion="reduce")
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        try:
            await roam_menu(page, url)
            await ready(page)
            waiting = await boat(page)
            assert waiting["crew"]["seated"] and waiting["crew"]["detailed"], "No boatman was seated before approaching."
            await page.get_by_role("button", name="Free Roam").click()
            await hold_until(page, "ArrowRight", "() => window.__banaras.getState().nearBoat?.id === 'assi-motor'")
            await page.get_by_role("button", name="Look toward the river").click()
            await page.wait_for_timeout(500)
            await page.screenshot(path=str(OUT / "sim-01-waiting-boatman.png"))
            await page.keyboard.press("KeyE")
            await page.wait_for_function("() => window.__banaras.getState().ride?.phase === 'sailing'", timeout=20_000)
            assert (await boat(page))["crewId"] == waiting["crewId"], "The boatman was spawned only after boarding."
            assert await page.evaluate("window.__banaras.getBoatSimulation().seated") == 1
            await page.get_by_role("button", name="Look at the boatman").click()
            await page.wait_for_timeout(600)
            await page.screenshot(path=str(OUT / "sim-02-boatman-close.png"))
            await page.get_by_role("button", name="Follow the boat").click()
            walked = (await state(page))["distanceWalked"]
            visited = await page.evaluate("JSON.parse(localStorage.getItem('banaras-ghat-walk-v1')).visited")
            await page.keyboard.down("KeyW")
            try:
                await page.wait_for_function("() => window.__banaras.getState().ride.speed > 3", timeout=8000)
                audio = await page.evaluate("window.__banaras.getBoatAudio()")
                assert audio["running"] and audio["engineLevel"] > 0.2, "Throttle did not produce engine sound."
                await page.screenshot(path=str(OUT / "sim-03-under-power.png"))
            finally:
                await page.keyboard.up("KeyW")
            coast_from = (await boat(page))["x"]
            await page.wait_for_timeout(1200)
            coast = await boat(page)
            assert coast["x"] > coast_from + 1, "The boat stopped instantly rather than coasting."
            assert (await page.evaluate("window.__banaras.getBoatAudio()"))["engineLevel"] == 0, "Motor continued after releasing throttle."
            heading = (await state(page))["heading"]
            hull_heading = coast["yaw"]
            await page.mouse.move(1000, 500)
            await page.mouse.down()
            await page.mouse.move(1210, 520, steps=7)
            await page.mouse.up()
            await page.wait_for_timeout(300)
            await page.keyboard.press("Escape")
            assert abs((await state(page))["heading"] - heading) > 0.15, "Mouse-look was lost aboard."
            assert abs((await boat(page))["yaw"] - hull_heading) < 0.02, "Looking around incorrectly steered the hull."
            await page.get_by_role("button", name="Ghat atlas", exact=False).first.click()
            paused = await boat(page)
            clock = await page.evaluate("window.__banaras.getBoatSimulation().time")
            await page.keyboard.down("KeyW")
            await page.wait_for_timeout(650)
            await page.keyboard.up("KeyW")
            assert abs((await boat(page))["x"] - paused["x"]) < 0.0001, "Boating continued behind a modal."
            assert await page.evaluate("window.__banaras.getBoatSimulation().time") == clock
            await page.get_by_role("button", name="Explore Assi Ghat", exact=True).click()
            assert await page.get_by_role("button", name="Start walking here").is_disabled(), "Fast travel can strand an active boat."
            await page.get_by_role("button", name="Close panel").click()
            await page.get_by_role("button", name="Follow the boat").click()
            stats = {"initial_crew": waiting["crew"], "coasting_distance": coast["x"] - coast_from, "motor_audio": audio}

            if not quick:
                await page.keyboard.down("KeyW")
                try:
                    await page.wait_for_function("() => window.__banaras.getState().ride.grounded && window.__banaras.getState().ride.speed < 0.16", timeout=60_000)
                finally:
                    await page.keyboard.up("KeyW")
                await page.wait_for_timeout(300)
                await page.screenshot(path=str(OUT / "sim-04-beached-on-sand.png"))
                stats["beached"] = await boat(page)
                assert (await state(page))["distanceWalked"] == walked
                assert await page.evaluate("JSON.parse(localStorage.getItem('banaras-ghat-walk-v1')).visited") == visited, "Offshore travel marked unvisited ghats."
                await page.get_by_role("button", name="Push off sand", exact=False).click()
                await page.wait_for_timeout(4300)
                assert (await boat(page))["x"] < stats["beached"]["x"] - 1.5, "Push-off teleported or failed to move seaward."
                await steer_home(page)
                ashore = await state(page)
                assert ashore["y"] > 0.1 and ashore["ride"] is None
                assert (await boat(page))["crewId"] == waiting["crewId"], "The boatman did not stay with the returned boat."
                await page.screenshot(path=str(OUT / "sim-05-back-on-the-steps.png"))
                await arrive(page, "Ganga Mahal (South)", "ganga-mahal-south")
                await hold_until(page, "ArrowRight", "() => window.__banaras.getState().nearBoat?.kind === 'rowing'")
                await page.get_by_role("button", name="Take a boat ride", exact=True).click()
                await page.wait_for_function("() => window.__banaras.getState().ride?.phase === 'sailing'")
                await page.get_by_role("button", name="Look at the boatman").click()
                rower_before = await boat(page, "ganga-mahal-south-rowing")
                await page.keyboard.down("KeyW")
                await page.wait_for_timeout(1800)
                rower_after = await boat(page, "ganga-mahal-south-rowing")
                await page.keyboard.up("KeyW")
                assert rower_after["oars"] != rower_before["oars"], "Manual oars did not move."
                assert rower_after["crew"]["armReachError"] < 0.001, "The boatman's hands miss the rowing handles."
                await page.screenshot(path=str(OUT / "sim-06-rowing-close.png"))
                stats["rowing"] = rower_after

            stats["errors"] = errors
            stats["final"] = {key: value for key, value in (await state(page)).items() if key != "riverTraffic"}
            (OUT / "boat-review.json").write_text(json.dumps(stats, indent=2), encoding="utf-8")
            print(json.dumps(stats, indent=2))
            assert not errors, errors
        except Exception:
            if not page.is_closed():
                await page.screenshot(path=str(OUT / "sim-error.png"))
                print(json.dumps({"errors": errors, "state": await state(page)}, indent=2))
            raise
        finally:
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:5174")
    parser.add_argument("--quick", action="store_true")
    args = parser.parse_args()
    asyncio.run(main(args.url, args.quick))
