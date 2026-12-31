"""Checks the lighting and camera stage in a real browser, on a real GPU.

Loads each time of day, confirms the captured sky, the scanned props and the
camera stage are actually in use, and saves a screenshot of each mood to
test-results so the grade can be judged by eye.

    python scripts\\review_visuals.py [url]

Needs a development server running (npm run dev) because the checks read the
DEV-only window.__banaras hooks. Software rendering is refused: the stage and
the shadows are switched off there by design, so a screenshot would not show
what a visitor sees.
"""
import asyncio
import json
import sys
from pathlib import Path

from playwright.async_api import async_playwright
from review_app import roam_menu

OUT = Path(__file__).resolve().parent.parent / "test-results"
MOODS = (("Dawn", "dawn"), ("Daylight", "day"), ("Evening", "evening"))


async def main(url):
    OUT.mkdir(exist_ok=True)
    report = {"moods": {}, "errors": []}
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            args=["--use-angle=gl", "--ignore-gpu-blocklist"],
        )
        page = await browser.new_page(viewport={"width": 1280, "height": 760})
        page.on("pageerror", lambda error: report["errors"].append(str(error)))
        page.on("console", lambda message: report["errors"].append(message.text)
                if message.type == "error" else None)
        await roam_menu(page, url)
        await page.wait_for_function("() => window.__banaras", timeout=90_000)
        await page.get_by_role("button", name="Free Roam").click()
        await page.evaluate("window.__banaras.setQuality('high')")

        for label, key in MOODS:
            await page.get_by_role("button", name=label).click()
            # The sky capture is fetched and prefiltered on demand, and the
            # props stream in behind the terrain.
            await page.wait_for_function(
                "() => window.__banaras.getWorld().lighting.capturedSky", timeout=60_000)
            await page.wait_for_function(
                "() => window.__banaras.getWorld().lighting.dressedChunks > 0", timeout=60_000)
            await page.evaluate("window.__banaras.setQuality('high')")
            await page.wait_for_timeout(1500)
            lighting = (await page.evaluate("window.__banaras.getWorld()"))["lighting"]
            visuals = await page.evaluate("window.__banaras.getVisuals()")
            await page.screenshot(path=str(OUT / f"visuals-{key}.png"))
            report["moods"][key] = {"lighting": lighting, "visuals": visuals}

            assert not visuals["software"], "No GPU: run this where hardware WebGL is available."
            assert visuals["post"] == "full", f"{key}: the camera stage did not reach full detail."
            assert visuals["shadows"], f"{key}: dynamic shadows are switched off."
            assert not lighting["proceduralSkyVisible"], f"{key}: fell back to the painted sky."
            assert lighting["castsShadows"], f"{key}: the sun stopped casting."
            # The sky is fill only. Let it past the key light and the contact
            # shadows wash out, which is the bug this check exists to catch.
            assert lighting["ambientIntensity"] < lighting["sunIntensity"] * 0.2, \
                f"{key}: ambient fill has overtaken the sun."

        await browser.close()
    print(json.dumps(report, indent=2))
    assert not report["errors"], report["errors"]
    print(f"\nScreenshots for all three moods in {OUT}.")


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/"))
