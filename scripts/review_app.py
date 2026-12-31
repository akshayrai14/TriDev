"""Exercise the real ghat walk: WebGL, stairs, atlas, controls and persistence."""
import argparse
import asyncio
import json
import pathlib
import re
import sys
import time

from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "test-results"
KEY = "banaras-ghat-walk-v1"


async def roam_menu(page, url):
    """Exploration checks start with a completed first chapter, not a walk journal."""
    await page.add_init_script("""if (!localStorage.getItem('banaras-navik-v1'))
        localStorage.setItem('banaras-navik-v1', '{"count":20,"points":3000,"relic":"sword"}')""")
    await page.goto(url, wait_until="domcontentloaded")
    await page.locator(".roam-link:enabled").wait_for(timeout=180_000)


async def ready(page):
    await page.locator(".roam-link:enabled").wait_for(timeout=180_000)
    await page.wait_for_function("() => window.__banaras && window.__banaras.getState().drawCalls > 0")
    await page.wait_for_timeout(1100)


async def state(page):
    return await page.evaluate("() => window.__banaras.getState()")


async def hold_until(page, key, expression, timeout=20_000):
    await page.keyboard.down(key)
    try:
        await page.wait_for_function(expression, timeout=timeout)
    finally:
        await page.keyboard.up(key)
    await page.wait_for_timeout(220)


async def hold(page, keys, milliseconds=650):
    for key in keys:
        await page.keyboard.down(key)
    try:
        await page.wait_for_timeout(milliseconds)
    finally:
        for key in reversed(keys):
            await page.keyboard.up(key)
    await page.wait_for_timeout(220)


async def arrive(page, name, identifier):
    await page.keyboard.press("Escape")
    await page.locator(".atlas-button").click()
    await page.get_by_role("button", name=re.compile("^All ghats")).click()
    await page.get_by_role("textbox", name="Search ghats").fill(name)
    await page.get_by_role("button", name=f"Explore {name} Ghat", exact=True).click()
    await page.get_by_role("button", name="Start walking here").click()
    await page.wait_for_function("id => window.__banaras.getState().location === id", arg=identifier)
    await page.wait_for_timeout(700)


async def main(url, smoke):
    OUT.mkdir(exist_ok=True)
    errors = []
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            headless=True,
            args=["--enable-webgl", "--ignore-gpu-blocklist"] + (["--use-angle=d3d11"] if sys.platform == "win32" else []),
        )
        context = await browser.new_context(viewport={"width": 1600, "height": 1000}, device_scale_factor=1)
        page = await context.new_page()
        await page.emulate_media(reduced_motion="reduce")
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        started = time.monotonic()
        try:
            await roam_menu(page, url)
            await ready(page)
            stats = {
                "ready_seconds": round(time.monotonic() - started, 2),
                "initial": await state(page),
                "character": await page.evaluate("window.__banaras.getCharacter()"),
                "renderer": await page.evaluate("""() => {
                    const gl = document.querySelector('.world-canvas canvas').getContext('webgl2');
                    const info = gl.getExtension('WEBGL_debug_renderer_info');
                    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unavailable';
                }"""),
            }
            await page.screenshot(path=str(OUT / "01-banaras-welcome.png"))
            await page.get_by_role("button", name="Free Roam").click()
            await page.wait_for_timeout(1600)
            await page.screenshot(path=str(OUT / "02-assi-walk.png"))
            stats["after_start"] = await state(page)
            assert "boy" in stats["character"], "The walking character is not the new boy."
            assert stats["after_start"]["location"] == "assi"
            assert stats["after_start"]["triangles"] > 10_000, "The riverfront did not render."

            if not smoke:
                legacy = '{"version":1,"discovered":["rose"],"planted":[]}'
                await page.evaluate("value => localStorage.setItem('verdant-garden-v1', value)", legacy)
                start = await state(page)
                await hold_until(page, "ArrowUp", "() => window.__banaras.getState().z < -16")
                forward = await state(page)
                assert start["z"] - forward["z"] > 6, "Forward movement failed."
                await hold_until(page, "ArrowUp", "() => window.__banaras.getState().nearby?.kind === 'chai'")
                await page.keyboard.press("KeyE")
                await page.get_by_role("dialog", name="A little chai break").wait_for()
                await page.screenshot(path=str(OUT / "03-chai-detail.png"))
                paused = await state(page)
                await hold(page, ["KeyW"])
                assert abs((await state(page))["z"] - paused["z"]) < 0.01, "Movement continued behind a modal."
                await page.keyboard.press("Shift+Tab")
                assert await page.evaluate("!!document.activeElement.closest('[role=dialog]')"), "Dialog focus escaped."
                await page.get_by_role("button", name="Back to the river").click()

                await arrive(page, "Rewa", "rewa")
                low = await state(page)
                await hold_until(page, "ArrowLeft", f"() => window.__banaras.getState().y > {low['y'] + 2.25}")
                upper = await state(page)
                assert upper["y"] - low["y"] > 2.2, "Upper stair flight is not climbable."
                await page.screenshot(path=str(OUT / "04-upper-terrace.png"))
                await hold_until(page, "ArrowRight", "() => window.__banaras.getState().y < 0.4")
                lower = await state(page)
                assert upper["y"] - lower["y"] > 3.5, "Character did not descend the stone steps."
                await page.screenshot(path=str(OUT / "05-river-steps.png"))
                await hold_until(page, "ArrowRight", "() => window.__banaras.getState().swim?.stance === 'swimming'")
                assert (await state(page))["region"] == "river", "Walking off the steps did not start a swim."
                await hold_until(page, "ArrowLeft", "() => window.__banaras.getState().region === 'ghats'")
                ashore = await state(page)
                assert not ashore["swim"] and ashore["y"] > 0, "Character could not return to the steps."
                stats["stairs"] = {"promenade": low["y"], "upper": upper["y"], "lower": lower["y"]}

                await arrive(page, "Assi", "assi")
                walk_start = await state(page)
                await hold(page, ["KeyW"])
                walked = await state(page)
                await hold(page, ["ShiftLeft", "KeyW"])
                jogged = await state(page)
                assert walked["z"] - jogged["z"] > (walk_start["z"] - walked["z"]) * 1.3, "Shift did not increase speed."
                await page.keyboard.press("KeyE")
                await page.get_by_role("dialog", name="Assi Ghat").wait_for()
                await page.get_by_role("button", name="Close panel").click()

                await page.keyboard.press("KeyM")
                await page.get_by_role("textbox", name="Search ghats").fill("")
                assert await page.locator(".ghat-card").count() == 84, "The atlas does not contain all 84 ghats."
                await page.get_by_role("button", name=re.compile("^Landmarks")).click()
                assert await page.locator(".ghat-card").count() == 15, "The landmark filter is incorrect."
                await page.get_by_role("button", name=re.compile("^All ghats")).click()
                await page.get_by_role("textbox", name="Search ghats").fill("Chet Singh")
                assert await page.locator(".ghat-card").count() == 1, "Atlas search did not filter correctly."
                await page.locator(".ghat-card").click()
                await page.get_by_role("button", name="Show the way from here").click()
                await page.locator(".waypoint-chip").wait_for()
                assert (await state(page))["waypointDistance"] > 100, "Waypoint was not set."
                await page.get_by_role("button", name="Clear destination").click()
                assert (await state(page))["waypointDistance"] is None

                for name, identifier, screenshot in [
                    ("Chet Singh", "chet-singh", "06-chet-singh-fort.png"),
                    ("Kedar", "kedar", "07-kedar-ghat.png"),
                    ("Darbhanga", "darbhanga", "08-darbhanga-palace.png"),
                    ("Lalita", "lalita", "09-lalita-nepali-roofs.png"),
                    ("Panchganga", "panchganga", "10-panchganga.png"),
                    ("Raj", "raj", "11-raj-bridge.png"),
                    ("Adi Keshav", "adi-keshav", "12-adi-keshav.png"),
                ]:
                    await arrive(page, name, identifier)
                    assert (await state(page))["drawCalls"] > 0, f"{name} did not render."
                    await page.get_by_role("button", name="Look toward the ghats").click()
                    await page.wait_for_timeout(800)
                    assert abs((await state(page))["heading"] - 4.71238898038) < 0.01, "Architecture view did not face the ghat."
                    if await page.get_by_role("button", name="Dismiss notification").count():
                        await page.get_by_role("button", name="Dismiss notification").click()
                    await page.screenshot(path=str(OUT / screenshot))
                    await page.get_by_role("button", name="Face north along the walk").click()

                await arrive(page, "Dashashwamedh", "dashashwamedh")
                await page.get_by_role("button", name="Evening", exact=True).click()
                await page.wait_for_timeout(800)
                await page.screenshot(path=str(OUT / "13-evening-on-the-ganga.png"))
                await page.get_by_role("button", name="Look toward the river").click()
                await page.wait_for_timeout(800)
                assert abs((await state(page))["heading"] - 1.57079632679) < 0.01, "River view did not turn the camera."
                await page.screenshot(path=str(OUT / "18-river-boats.png"))
                await page.get_by_role("button", name="Face north along the walk").click()
                await page.get_by_role("button", name="Settings and controls").click()
                await page.get_by_label("WORLD DETAIL", exact=True).select_option("balanced")
                await page.screenshot(path=str(OUT / "14-walk-settings.png"))
                await page.get_by_role("button", name="Close panel").click()
                async with page.expect_download() as download:
                    await page.get_by_role("button", name="Save a postcard").click()
                assert (await download.value).suggested_filename == "banaras-dashashwamedh-postcard.png"
                await (await download.value).save_as(str(OUT / "postcard.png"))

                await page.keyboard.press("KeyH")
                assert not await page.locator(".atlas-button").is_visible(), "Hide interface did not hide the HUD."
                await page.keyboard.press("KeyH")
                assert await page.locator(".atlas-button").is_visible(), "H did not restore the interface."
                before_look = await state(page)
                await page.mouse.move(790, 390)
                await page.mouse.down()
                await page.mouse.move(1030, 420, steps=12)
                await page.mouse.up()
                await page.wait_for_timeout(400)
                assert abs((await state(page))["heading"] - before_look["heading"]) > 0.1, "Mouse-look failed."
                await page.keyboard.press("Escape")
                await page.wait_for_function("document.pointerLockElement === null")
                await page.get_by_role("button", name="Mute game sound").click()
                await page.get_by_role("button", name="Enable game sound").wait_for()
                await page.get_by_role("button", name="Enable game sound").click()
                await page.get_by_role("button", name="Mute game sound").wait_for()

                await arrive(page, "Manikarnika", "manikarnika")
                assert await page.get_by_role("button", name="Save a postcard").is_disabled(), "Quiet-site postcard restriction is missing."
                await page.keyboard.press("KeyE")
                await page.get_by_role("dialog", name="Manikarnika Ghat").wait_for()
                assert "Funeral activity is omitted" in await page.locator(".detail-story").inner_text()
                await page.get_by_role("button", name="Close panel").click()
                saved = await page.evaluate(f"JSON.parse(localStorage.getItem('{KEY}'))")
                assert "kedar" in saved["visited"] and "adi-keshav" in saved["visited"], "Visits were not saved."
                assert await page.evaluate("localStorage.getItem('verdant-garden-v1')") == legacy, "The old garden save was changed."
                await page.reload(wait_until="domcontentloaded")
                await ready(page)
                await page.get_by_role("button", name="Free Roam Manikarnika Ghat").click()
                assert (await state(page))["location"] == "manikarnika", "Resume did not restore the last ghat."
                await page.get_by_role("button", name="Settings and controls").click()
                await page.get_by_role("button", name="Return to Assi Ghat").click()
                assert (await state(page))["location"] == "assi"
                stats["desktop_final"] = await state(page)
                stats["checks"] = [
                    "3D boy and riverfront", "84-stop atlas", "landmark filter and search",
                    "forward movement and Shift jogging", "upper and lower stair flights",
                    "swim from steps and return to land", "modal pause and focus containment", "chai interaction",
                    "waypoint and clear destination", "eight distinct landmark arrivals", "city, river and north camera views",
                    "dawn and evening rendering", "quality settings", "postcard download",
                    "mouse-look and Escape", "H interface toggle", "audio enable and mute",
                    "quiet-site capture restriction", "persistent visits and resume",
                    "old garden save preserved", "return to Assi",
                ]
                await context.close()
                phone_context = await browser.new_context(
                    viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True,
                )
                phone = await phone_context.new_page()
                phone.on("pageerror", lambda error: errors.append(str(error)))
                phone.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
                await phone.emulate_media(reduced_motion="reduce")
                await roam_menu(phone, url)
                await ready(phone)
                await phone.screenshot(path=str(OUT / "15-mobile-welcome.png"))
                await phone.get_by_role("button", name="Free Roam").click()
                await phone.locator(".touch-controls").wait_for(state="visible")
                phone_start = await state(phone)
                bounds = await phone.get_by_role("button", name="Walk forward", exact=True).bounding_box()
                assert bounds is not None
                await phone.mouse.move(bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2)
                await phone.mouse.down()
                await phone.wait_for_timeout(900)
                await phone.mouse.up()
                await phone.wait_for_timeout(300)
                assert (await state(phone))["z"] < phone_start["z"] - 1, "Touch walking failed."
                await phone.screenshot(path=str(OUT / "16-mobile-walk.png"))
                assert await phone.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Mobile world overflows."
                await phone.locator(".atlas-button").click()
                await phone.get_by_role("textbox", name="Search ghats").fill("Kedar")
                await phone.screenshot(path=str(OUT / "17-mobile-atlas.png"))
                assert await phone.locator(".ghat-card").count() == 1
                assert await phone.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Mobile atlas overflows."
                await phone.locator(".ghat-card").click()
                await phone.get_by_role("button", name="Start walking here").click()
                assert (await state(phone))["location"] == "kedar", "Mobile arrival failed."
                stats["mobile_final"] = await state(phone)
                stats["checks"] += ["mobile layout", "touch movement", "mobile search and arrival"]
                await phone_context.close()

                bad_context = await browser.new_context(viewport={"width": 1000, "height": 720})
                await bad_context.add_init_script(f"localStorage.setItem('{KEY}', '{{broken');")
                bad_page = await bad_context.new_page()
                await roam_menu(bad_page, url)
                await ready(bad_page)
                await bad_page.locator(".persistence-warning").wait_for()
                await bad_page.get_by_role("button", name="Free Roam").click()
                assert await bad_page.evaluate(f"localStorage.getItem('{KEY}')") == "{broken", "Corrupt save was silently overwritten."
                stats["checks"].append("corrupt save preserved with an explicit warning")
                await bad_context.close()

            stats["errors"] = errors
            (OUT / ("smoke.json" if smoke else "review.json")).write_text(json.dumps(stats, indent=2), encoding="utf-8")
            print(json.dumps(stats, indent=2))
            assert not errors, f"Browser errors: {errors}"
        except Exception:
            if not page.is_closed():
                await page.screenshot(path=str(OUT / "error-startup.png"))
                print(json.dumps({"errors": errors, "body": (await page.locator("body").inner_text())[:1600]}, indent=2))
            raise
        finally:
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:5173")
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    asyncio.run(main(args.url, args.smoke))
