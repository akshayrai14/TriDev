"""Real-input coverage for steady stairs, temple interiors and walking boat transfers."""
import argparse
import asyncio
import json
import math
import pathlib
import sys
import time

from playwright.async_api import async_playwright
from review_app import arrive, hold_until, ready, roam_menu, state

OUT = pathlib.Path(__file__).resolve().parents[1] / "test-results"


async def frames(page, milliseconds):
    return await page.evaluate("""ms => new Promise(resolve => {
        const start = performance.now(), samples = [];
        function frame(now) {
            const simulation = window.__banaras.getBoatSimulation();
            samples.push({time: now, ...simulation.character, transfer: simulation.transfer,
                camera: window.__banaras.getCamera(), ride: window.__banaras.getState().ride?.phase});
            if (now - start >= ms) resolve(samples); else requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
    })""", milliseconds)


async def walk_to(page, x, z, radius=0.18):
    deadline = time.monotonic() + 35
    while time.monotonic() < deadline:
        current = await state(page)
        position = await page.evaluate("window.__banaras.getBoatSimulation().character.position")
        dx, dz = x - position[0], z - position[2]
        if math.hypot(dx, dz) < radius:
            return
        yaw = current["heading"] - math.pi
        along = -dx * math.sin(yaw) - dz * math.cos(yaw)
        across = dx * math.cos(yaw) - dz * math.sin(yaw)
        key = ("ArrowUp" if along > 0 else "ArrowDown") if abs(along) > abs(across) else ("ArrowRight" if across > 0 else "ArrowLeft")
        await page.keyboard.down(key)
        try:
            await page.wait_for_timeout(min(190, max(45, math.hypot(dx, dz) * 170)))
        finally:
            await page.keyboard.up(key)
        await page.wait_for_timeout(35)
    raise AssertionError(f"Could not walk to {(x, z)}: {await state(page)}")


async def touch_hold(page, cdp, label, expression=None, milliseconds=900):
    button = page.get_by_role("button", name=label, exact=True)
    box = await button.bounding_box()
    assert box, f"Missing touch control: {label}"
    await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{
        "x": box["x"] + box["width"] / 2, "y": box["y"] + box["height"] / 2,
        "id": 1, "radiusX": 4, "radiusY": 4, "force": 1,
    }]})
    try:
        if expression:
            await page.wait_for_function(expression, timeout=20_000)
        else:
            await page.wait_for_timeout(milliseconds)
    finally:
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})


async def mobile_boating(browser, url, errors):
    mobile = await browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1,
        is_mobile=True, has_touch=True)
    page = await mobile.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        await roam_menu(page, url)
        await ready(page)
        await page.get_by_role("button", name="Free Roam").tap()
        cdp = await mobile.new_cdp_session(page)
        await touch_hold(page, cdp, "Walk right", "() => window.__banaras.getState().nearBoat?.id === 'assi-motor'")
        await page.get_by_role("button", name="Take a boat ride", exact=True).tap()
        await page.wait_for_function("() => window.__banaras.getState().ride?.phase === 'sailing'", timeout=20_000)
        home = await page.evaluate("window.__banaras.getBoats().find(b => b.id === 'assi-motor')")
        await touch_hold(page, cdp, "Boat forward", milliseconds=850)
        await page.wait_for_timeout(400)
        assert (await state(page))["ride"]["speed"] > 0.5
        assert (await page.evaluate("window.__banaras.getBoatAudio()"))["engineLevel"] == 0
        await page.screenshot(path=str(OUT / "detail-mobile-boat-controls.png"))
        for attempt in range(85):
            current = await state(page)
            vessel = await page.evaluate("window.__banaras.getBoats().find(b => b.id === 'assi-motor')")
            if current["ride"]["canDisembark"] and vessel["speed"] < 0.4 and vessel["x"] < home["x"] + 0.3:
                break
            speed = min(1.8, max(0.13, (vessel["x"] - home["x"]) * 0.7))
            lateral = max(-0.85, min(0.85, (home["z"] - vessel["z"]) * 0.5))
            heading = math.atan2(speed, -lateral)
            error = math.atan2(math.sin(heading - vessel["yaw"]), math.cos(heading - vessel["yaw"]))
            forward = vessel["velocity"][0] * math.sin(vessel["yaw"]) + vessel["velocity"][1] * math.cos(vessel["yaw"])
            desired = -math.hypot(speed, lateral)
            if abs(error) > 0.08 and forward < -0.1:
                await touch_hold(page, cdp, "Steer boat right" if error > 0 else "Steer boat left", milliseconds=100)
            if abs(forward - desired) > 0.1:
                await touch_hold(page, cdp, "Boat reverse" if forward > desired else "Boat forward", milliseconds=120)
            else:
                await page.wait_for_timeout(120)
        else:
            raise AssertionError("Touch controls could not return the boat to a safe landing.")
        await page.get_by_role("button", name="Moor & step ashore", exact=False).tap()
        await page.wait_for_function("() => window.__banaras.getState().ride?.phase === 'disembarking'", timeout=3000)
        await page.wait_for_function("() => !window.__banaras.getState().ride", timeout=20_000)
        assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        await page.screenshot(path=str(OUT / "detail-mobile-back-on-ghat.png"))
        return {"touch_driving": True, "walked_ashore": True}
    except Exception:
        await page.screenshot(path=str(OUT / "detail-error.png"))
        print(json.dumps({"errors": errors, "state": {key: value for key, value in (await state(page)).items() if key != "riverTraffic"}}, indent=2))
        raise
    finally:
        await mobile.close()


async def main(url, mobile_only=False):
    OUT.mkdir(exist_ok=True)
    errors, results = [], {}
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, args=["--enable-webgl", "--ignore-gpu-blocklist"] +
            (["--use-angle=d3d11"] if sys.platform == "win32" else []))
        if mobile_only:
            try:
                results["mobile"] = await mobile_boating(browser, url, errors)
                assert not errors, errors
                results["errors"] = errors
                (OUT / "mobile-boat-review.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
                print(json.dumps(results, indent=2))
            finally:
                await browser.close()
            return
        context = await browser.new_context(viewport={"width": 1440, "height": 960}, device_scale_factor=1)
        page = await context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        try:
            await roam_menu(page, url)
            await ready(page)
            await page.get_by_role("button", name="Free Roam").click()
            await page.get_by_role("button", name="Look toward the ghats").click()
            await page.wait_for_timeout(1700)
            await page.screenshot(path=str(OUT / "detail-assi-plaza.png"))
            initial_world = await page.evaluate("window.__banaras.getWorld()")
            assert len(initial_world["loaded"]) < 20, "All 84 detailed ghats were built eagerly."

            await arrive(page, "Chet Singh", "chet-singh")
            await page.keyboard.down("ArrowLeft")
            try:
                stairs = await frames(page, 6500)
            finally:
                await page.keyboard.up("ArrowLeft")
            risers = [(a, b) for a, b in zip(stairs, stairs[1:]) if b["position"][1] - a["position"][1] > 0.15]
            assert len(risers) >= 8, "The boy did not climb the longer fort stairs."
            assert all(a["camera"]["worldOrigin"] == [0, 0, 0] for a in stairs)
            maximum = max(abs(b["camera"]["focus"][1] - a["camera"]["focus"][1]) for a, b in risers)
            assert maximum < 0.085, f"The camera still jumps with individual risers: {maximum}"
            assert stairs[-1]["position"][1] - stairs[0]["position"][1] > 2
            results["stairs"] = {"risers": len(risers), "maximum_view_target_step": maximum}
            await page.screenshot(path=str(OUT / "detail-steady-fort-stairs.png"))
            await page.get_by_role("button", name="Look toward the ghats").click()
            await page.wait_for_timeout(1200)
            await page.screenshot(path=str(OUT / "detail-chet-singh-fort.png"))
            assert "assi" not in (await page.evaluate("window.__banaras.getWorld()"))["loaded"], "Distant details were not unloaded."

            await arrive(page, "Shivala", "shivala")
            await page.get_by_role("button", name="Look toward the ghats").click()
            await page.wait_for_timeout(1300)
            await page.screenshot(path=str(OUT / "detail-shivala-hotel.png"))
            await arrive(page, "Assi", "assi")
            world = await page.evaluate("window.__banaras.getWorld()")
            temple = next(chunk for chunk in world["life"] if chunk["ghat"] == "assi")["temples"][0]
            current = await state(page)
            await walk_to(page, current["x"], temple["z"])
            await walk_to(page, temple["entryX"] + 1.2, temple["z"], radius=0.09)
            await page.get_by_role("button", name="Look toward the ghats").click()
            await walk_to(page, temple["x"] + 0.45, temple["z"])
            await page.wait_for_function("() => !!window.__banaras.getState().temple")
            await page.get_by_role("button", name="Look toward the ghats").click()
            await page.mouse.move(1000, 560)
            await page.mouse.wheel(0, -850)
            await page.wait_for_timeout(1300)
            priest = await page.evaluate("window.__banaras.getWorld().life.find(c => c.ghat === 'assi').actors.find(a => a.activity === 'worship')")
            assert priest["detailed"], "No detailed worshipping pujari inside the shrine."
            await page.wait_for_timeout(900)
            later = await page.evaluate("window.__banaras.getWorld().life.find(c => c.ghat === 'assi').actors.find(a => a.activity === 'worship')")
            assert priest["arms"] != later["arms"] and priest["lamp"] != later["lamp"], "The pujari and aarti lamp are static."
            await page.screenshot(path=str(OUT / "detail-temple-interior.png"))
            results["temple"] = {"name": temple["name"], "animated_priest": True}
            await page.get_by_role("button", name="Face north along the walk").click()
            await walk_to(page, temple["entryX"] + 1.4, temple["z"])
            await page.wait_for_function("() => !window.__banaras.getState().temple")

            await arrive(page, "Assi", "assi")
            await hold_until(page, "ArrowRight", "() => window.__banaras.getState().nearBoat?.id === 'assi-motor'")
            await page.get_by_role("button", name="Take a boat ride", exact=True).click()
            boarding = await frames(page, 7500)
            await page.wait_for_function("() => window.__banaras.getState().ride?.phase === 'sailing'", timeout=15_000)
            walking = [sample for sample in boarding if sample["transfer"] == "walking"]
            assert len(walking) > 15 and all(sample["seated"] == 0 for sample in walking)
            assert max(sample["stride"] for sample in walking) > 0.4
            assert len({round(sample["legs"][0], 2) for sample in walking}) > 8, "Boarding still slides a rigid or seated figure."
            await page.get_by_role("button", name="Moor & step ashore", exact=False).click()
            await page.wait_for_timeout(1600)
            await page.screenshot(path=str(OUT / "detail-walking-off-boat.png"))
            disembarking = await frames(page, 6500)
            await page.wait_for_function("() => !window.__banaras.getState().ride", timeout=15_000)
            assert any(sample["transfer"] == "walking" and sample["stride"] > 0.4 and sample["seated"] == 0 for sample in disembarking)
            assert (await state(page))["y"] > 0.15
            await page.screenshot(path=str(OUT / "detail-parked-back-on-ghat.png"))
            results["transfers"] = {"walking_board_frames": len(walking), "walking_exit": True}

            retained = []
            for cycle in range(3):
                await arrive(page, "Chet Singh", "chet-singh")
                await arrive(page, "Assi", "assi")
                world = await page.evaluate("window.__banaras.getWorld()")
                assert len(world["loaded"]) < 20
                retained.append(world["retainedGeometry"])
            assert retained[-1] <= retained[-2] + 3, f"Streamed geometry keeps accumulating: {retained}"
            results["streaming"] = {"retained_geometry_after_repeat_visits": retained}

            await page.locator(".atlas-button").click()
            await page.get_by_role("textbox", name="Search ghats").fill("")
            cruiser = await page.evaluate("window.__banaras.getBoats().find(b => b.id === 'alaknanda')")
            assert cruiser and cruiser["kind"] == "cruise"
            index = max(0, min(83, math.floor(-cruiser["z"] / 28)))
            await page.locator(".ghat-card").nth(index).click()
            await page.get_by_role("button", name="Start walking here").click()
            await page.get_by_role("button", name="Daylight", exact=True).click()
            await hold_until(page, "ArrowRight", "() => window.__banaras.getState().y < 0.4")
            await page.get_by_role("button", name="Look toward the river").click()
            await page.wait_for_timeout(1800)
            cruiser_after = await page.evaluate("window.__banaras.getBoats().find(b => b.id === 'alaknanda')")
            assert math.hypot(cruiser_after["x"] - cruiser["x"], cruiser_after["z"] - cruiser["z"]) > 1
            await page.screenshot(path=str(OUT / "detail-alaknanda-cruising.png"))
            results["cruiser"] = {"present": True, "independent_movement": True}
            (OUT / "details-desktop-review.json").write_text(json.dumps(results, indent=2), encoding="utf-8")

            await context.close()
            results["mobile"] = await mobile_boating(browser, url, errors)
            assert not errors, errors
            results["errors"] = errors
            (OUT / "detail-review.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
            print(json.dumps(results, indent=2))
        except Exception:
            if not page.is_closed():
                await page.screenshot(path=str(OUT / "detail-error.png"))
                print(json.dumps({"errors": errors, "state": await state(page)}, indent=2))
            raise
        finally:
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:5174")
    parser.add_argument("--mobile-only", action="store_true")
    args = parser.parse_args()
    asyncio.run(main(args.url, args.mobile_only))
