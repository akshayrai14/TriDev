"""Play the Navik chapters, Two Skies and the sprint on a dev server or VITE_PROBE build."""
import asyncio
import json
import math
import sys

from playwright.async_api import async_playwright

from review_app import KEY, OUT, hold, hold_until, state

THREAD_KEY = "banaras-thread-home-v1"
NAVIK_KEY = "banaras-navik-v1"


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


async def wait(page, condition, timeout=15_000):
    await page.wait_for_function(
        "() => { const s = window.__banaras.getState(), t = s.threads; return " + condition + "; }",
        timeout=timeout)


async def briefing(page, number=None):
    if number:
        await page.get_by_role("dialog", name=f"Mission {number} film").wait_for()
    await button(page, "Skip film").click()
    await page.locator(".accept-mission").wait_for()


async def forward(page, condition):
    await page.keyboard.down("w")
    try:
        await wait(page, condition, 50_000)
    finally:
        await page.keyboard.up("w")


async def begin_leg(page, leg, count):
    await page.locator(".navik-film").wait_for()
    await page.keyboard.press("Enter")
    await page.locator(f'.navik-hud[data-leg="{leg}"]').wait_for()
    await wait(page, f"t.mode === 'navik' && t.collected.length === {count}")


async def touch_controls(page):
    """Use real simultaneous touches, then change orientation without lifting a finger."""
    await page.locator('main.home[data-ready="true"]').wait_for(timeout=65_000)
    await page.locator(".play-navik").tap()
    await film(page, "panorama")
    await wait(page, "window.__banaras.getBoatAudio().engineLevel > 0")
    assert not await page.locator(".transport kbd:visible").count()
    await button(page, "Skip film").tap()
    await page.locator(".thumbs").wait_for()
    await wait(page, "s.car?.jump === 'approach'")
    cdp = await page.context.new_cdp_session(page)
    points = []
    for name in ("Accelerate", "Steer left"):
        b = await button(page, name).bounding_box()
        points.append({"x": b["x"] + b["width"] / 2, "y": b["y"] + b["height"] / 2, "id": len(points)})
    try:
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": points})
        await wait(page, "s.car.steeredLeft && s.car.offset > 0.1 && window.__banaras.getBoatAudio().engineLevel > 0.55")
        await page.set_viewport_size({"width": 932, "height": 430})
        await wait(page, "window.__banaras.getBoatAudio().engineLevel < 0.45")
        assert await button(page, "Accelerate").is_visible()
        assert not await page.locator(".thumbs [data-down], .navik-keys:visible").count()
    finally:
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        await cdp.detach()
    await button(page, "Pause game").tap()
    await button(page, "Mute game sound").tap()
    await wait(page, "!window.__banaras.getBoatAudio().running")
    await button(page, "Enable game sound").tap()
    await wait(page, "window.__banaras.getBoatAudio().running")
    await page.set_viewport_size({"width": 1280, "height": 760})
    await button(page, "Resume").tap()
    await page.locator(".navik-keys").wait_for()
    assert not await page.locator(".thumbs:visible").count()
    await page.keyboard.down("d")
    await wait(page, "s.car.steeredRight")
    await page.keyboard.up("d")


async def crossing(page):
    keys = page.keyboard
    hints = page.locator('.steer-hints span[aria-hidden="false"]')
    await wait(page, "s.x < 636 && s.car.speed > 0")
    assert await hints.count() == 2
    await keys.down("ArrowLeft")
    await keys.down("Space")
    await wait(page, "s.car.offset > 0.14")
    await keys.up("ArrowLeft")
    await keys.up("Space")
    assert await hints.count() == 1
    await keys.press("d")
    await wait(page, "s.car.steeredRight")
    assert await hints.count() == 0
    await keys.press("f")
    await wait(page, "s.x > 638 && !s.car.steeredLeft && !s.car.steeredRight")
    for result in ("wreck", "caught", "splash", "tunnel"):
        assert await hints.count() == 2
        await keys.down("w")
        try:
            if result == "caught":
                await page.wait_for_timeout(430)
                await keys.down("Space")
            elif result in ("splash", "tunnel"):
                turns = (516, 468, 439, 308, 277) if result == "splash" else (516, 473, 434, 317, 282, 209)
                for i, x in enumerate(turns):
                    await wait(page, f"s.x <= {x} && s.car.jump === 'approach'")
                    await (keys.down if i % 2 == 0 else keys.up)("aaddaa"[i])
                if result == "tunnel":
                    # A lined-up car launches automatically. Wait at the points without losing the run.
                    for phase in ("soar", "aboard", "switch"):
                        await wait(page, f"s.car.jump === '{phase}'", 6000)
                        assert not (await state(page))["threads"]["collected"]
                        await keys.up("w")
                        await pause_and_resume(page)
                    await page.locator(".fork-cue").wait_for()
                    await keys.down("a")
                    await page.wait_for_timeout(350)
                    await keys.up("a")
                    assert (await state(page))["car"]["jump"] == "switch"
                    await keys.down("w")
                    await page.wait_for_timeout(1600)
                    assert (await state(page))["car"]["jump"] == "switch"
                    await keys.down("ArrowLeft")
                    await wait(page, "s.car.jump === 'transfer'")
                    await keys.up("ArrowLeft")
                    await keys.up("w")
                    await pause_and_resume(page)
                    await wait(page, "s.car.jump === 'land' && s.x < 32")
            await wait(page, f"s.car.jump === '{result}'")
            assert not (await state(page))["threads"]["collected"]
            if result == "tunnel":
                await page.locator(".navik-keys").wait_for()
                await keys.down("w")
                await wait(page, "s.fade >= 0.96 && s.car?.jump === 'tunnel'")
                await wait(page, "t.collected.length === 10 && !s.car")
                await keys.up("w")
                await film(page, "establish")
                await wait(page, "s.fade === 0 && !s.walking")
                return
        finally:
            for key in ("w", "a", "d", "Space"):
                await keys.up(key)
        await page.locator(".crossing-end").wait_for()
        if result == "caught":
            await pause_and_resume(page, 1800)
            assert (await state(page))["car"]["jump"] == "caught"
        await wait(page, "s.x > 628 && s.car.jump === 'approach' && s.car.speed > 0", 6000)
        assert not (await state(page))["threads"]["collected"]


async def pause_and_resume(page, duration=250):
    await page.keyboard.press("Escape")
    await page.locator(".navik-pause").wait_for()
    await page.wait_for_timeout(180)
    before = await state(page)
    await page.wait_for_timeout(duration)
    after = await state(page)
    for field in ("x", "y", "z", "undertow"):
        assert before[field] == after[field], (field, before[field], after[field])
    await page.keyboard.press("Enter")
    await page.locator(".navik-hud").wait_for()


async def interact(page, action, key="x"):
    await wait(page, f"s.errand?.action === '{action}' && s.errand.ready", 5000)
    await page.keyboard.press(key)


async def city(page):
    """Stay on the route: walk up to each object rather than warping to it."""
    await film(page, "blade")
    await begin_leg(page, "lanes", 10)
    await page.keyboard.down("Shift")
    await page.keyboard.down("w")
    try:
        await page.wait_for_function("""() => !!document.querySelector('.navik-hud[data-action="sword"] .navik-action')""")
        # A runner needs time to read the prompt before reaching for X.
        await page.wait_for_timeout(500)
    finally:
        await page.keyboard.up("w")
        await page.keyboard.up("Shift")
    assert len((await state(page))["threads"]["collected"]) == 15
    await page.keyboard.press("x")
    await wait(page, "t.relic === 'sword' && s.cinematic")
    await wait(page, "!s.cinematic && !s.errand")
    await page.keyboard.down("Shift")
    await forward(page, "t.collected.length === 20")
    await page.keyboard.up("Shift")
    await page.get_by_role("dialog", name="Chapter 1 complete").wait_for()
    assert not await page.locator(".navik-film").count()
    assert await page.get_by_role("button", name="Free Roam").is_enabled()
    await page.keyboard.press("Enter")
    await film(page, "ignition")
    await film(page, "lantern")
    await begin_leg(page, "road", 20)
    await forward(page, "s.errand?.action === 'park' && s.errand.ready")
    await interact(page, "park")
    await film(page, "keeper")
    await film(page, "glass")
    await begin_leg(page, "road", 30)
    await forward(page, "s.errand?.ready")
    await interact(page, "shop")
    await page.get_by_role("dialog", name="Choose a ship").wait_for()
    await button(page, "Black Pearl").click()
    await page.get_by_role("button", name="Buy Black Pearl").click()
    await wait(page, "t.relic === 'bottle' && t.bottle === 'Black Pearl' && !s.pearl && !s.cinematic")
    await forward(page, "s.errand?.ready")
    await interact(page, "return")
    await film(page, "depart")
    await film(page, "drift")
    await film(page, "cast")
    await wait(page, "s.pearl === 'held' && window.__banaras.getPearl().miniature === 'Black Pearl'")
    await begin_leg(page, "ghats", 30)
    await page.keyboard.press("t")
    await wait(page, "s.pearl === 'held' && !s.errand.ready")
    await forward(page, "s.errand?.ready")
    await interact(page, "throw", "t")
    for phase in ("flight", "float", "sinking", "rising"):
        await wait(page, f"s.pearl === '{phase}'")
    await film(page, "ladder")
    await begin_leg(page, "ghats", 30)
    await page.keyboard.down("Shift")
    await forward(page, "s.swim && t.collected.length === 40")
    await page.keyboard.up("Shift")
    await wait(page, "t.relic === 'afloat' && s.bundle && !t.gate && s.errand.action === 'board'")
    await page.keyboard.press("f")
    await forward(page, "s.errand?.ready")
    await interact(page, "board")
    await climb_to_helm(page)
    print("Bridge, sword, pawn shop and ship:", (await state(page))["threads"]["points"], flush=True)


async def climb_to_helm(page):
    for stage in ("ladder", "walk"):
        await wait(page, f"s.ship?.stage === '{stage}'")
        await page.wait_for_timeout(500)
        player = await state(page)
        assert player["ship"]["stage"] == stage and player["outfit"] == "street"
        await forward(page, f"s.ship.stage !== '{stage}'")
    await wait(page, "t.relic === 'helm' && s.ship?.stage === 'helm' && s.outfit === t.outfit && t.outfit === 'captain'")


async def resume_on_phone(page, checkpoint):
    await page.evaluate("([key, save]) => localStorage.setItem(key, JSON.stringify(save))", [NAVIK_KEY, checkpoint])
    await page.reload(wait_until="domcontentloaded")
    await page.locator('main.home[data-ready="true"]').wait_for(timeout=65_000)
    await page.locator(".play-navik").tap()


async def wrong_ship(page):
    """A wrong choice is playable all the way to the river, not rejected at the counter."""
    await resume_on_phone(page, dict(count=30, points=4050, roadPoints=2650, relic="parked"))
    await begin_leg(page, "road", 30)
    await forward(page, "s.errand?.ready")
    await button(page, "Choose a bottle").tap()
    await button(page, "Interceptor").tap()
    await page.get_by_role("button", name="Buy Interceptor").tap()
    await wait(page, "t.bottle === 'Interceptor' && !s.cinematic")
    await forward(page, "s.errand?.ready")
    await button(page, "Get in").tap()
    await film(page, "cast")
    await begin_leg(page, "ghats", 30)
    assert await page.evaluate("window.__banaras.getPearl().miniature") == "Interceptor"
    await forward(page, "s.errand?.ready")
    await button(page, "Throw the bottle").tap()
    for phase in ("flight", "float", "sinking", "sunk"):
        await wait(page, f"s.pearl === '{phase}' && !s.ship && t.relic === 'cargo'")
    await page.locator(".cinema-caption").filter(has_text="You chose the wrong ship").wait_for()
    await film(page, "ignition")
    await begin_leg(page, "road", 20)
    await wait(page, "s.car && t.gate?.step === 1 && t.points === 2650 && t.relic === 'sword' && !t.bottle")
    saved = await page.evaluate("key => JSON.parse(localStorage.getItem(key))", NAVIK_KEY)
    assert saved["count"] == 20 and saved["points"] == 2650 and saved["relic"] == "sword" and not saved.get("bottle")


async def boat_approach(page):
    """Take the other route to the same ladder from a post-bottle checkpoint."""
    await resume_on_phone(page, dict(count=30, points=4500, relic="afloat"))
    await begin_leg(page, "ghats", 30)
    await button(page, "Drive boat").tap()
    await wait(page, "s.ride?.phase === 'boarding' && !s.errand.ready")
    await button(page, "Pause game").tap()
    await button(page, "Retry checkpoint").tap()
    await wait(page, "!s.ride && s.errand?.ready")
    await interact(page, "swim")
    await wait(page, "s.ride?.phase === 'sailing' && s.ride.kind === 'motor'", 25_000)
    await forward(page, "s.x > 45")
    assert len((await state(page))["threads"]["collected"]) == 30
    await pause_and_resume(page)
    await forward(page, "s.errand?.action === 'board' && s.errand.ready")
    await interact(page, "board")
    await wait(page, "s.ship?.pearl && s.ship.stage === 'grab' && !s.ride")
    await climb_to_helm(page)
    run = (await state(page))["threads"]
    assert len(run["collected"]) == 40 and run["points"] == 6000


async def power_course(page, finish):
    """Steer with the same keys as a player, without repositioning the hull or carpet."""
    held = set()
    air = finish == 80
    dives = 0
    submerged = 0
    previous = None
    if not air:
        await page.keyboard.down("w")
        await wait(page, "t.collected.length === 50 && s.bundle", 30_000)
        await wait(page, "s.undertow?.ahead < 46", 30_000)
        await page.keyboard.press("Space")
        await hold(page, ["ArrowDown"], 780)
        await wait(page, "s.undertow?.phase === 'caught'")
        await page.keyboard.up("w")
        await wait(page, "s.undertow?.phase === 'lost'")
        assert len((await state(page))["threads"]["collected"]) == 50
        await wait(page, "s.undertow?.phase === 'sailing' && t.collected.length === 50")
        await hold_until(page, "q", "() => window.__banaras.getState().undertow.trim < -12")
        await hold_until(page, "e", "() => window.__banaras.getState().undertow.trim > 2")
    deadline = asyncio.get_running_loop().time() + (105 if air else 240)
    try:
        while asyncio.get_running_loop().time() < deadline:
            count, x, y, z, yaw, target, tide = await page.evaluate("""() => {
                const s = window.__banaras.getState();
                return [s.threads.collected.length, s.x, s.y, s.z, s.heading, s.threads.target, s.undertow];
            }""")
            if count == finish:
                if not air:
                    assert dives == submerged == 2 and tide and tide["phase"] == "under"
                return
            keys = {"w"}
            if tide:
                phase = tide["phase"]
                assert phase not in ("caught", "sinking", "lost"), f"Ship lost at diamond {count + 1}"
                assert 0 <= tide["power"] <= 1 and 0 < tide["hull"] <= 3
                if phase == "sailing" and 0 < tide["ahead"] <= 56:
                    keys.add("ArrowDown")
                if phase == "diving" and previous != phase:
                    dives += 1
                if phase == "under" and previous != phase:
                    assert tide["depth"] > 30
                    submerged += 1
                    print("Underwater crossing", submerged, "at diamond", count + 1, flush=True)
                    if submerged == 1:
                        for key in held:
                            await page.keyboard.up(key)
                        held.clear()
                        await pause_and_resume(page)
                previous = phase
            ahead = target["z"] - z
            assert ahead > -5.2, f"Passed diamond {count + 1} outside the gate"
            course = (target["x"] - x) / max(ahead, 16 if air else 24)
            correction = max(-0.25, min(0.25, course)) - math.atan2(math.sin(yaw), math.cos(yaw))
            if not air:
                correction -= 0.01  # River current
            if abs(correction) > 0.042:
                keys.add("a" if correction > 0 else "d")
            if air and abs(target["y"] - y) > 0.84:
                keys.add("ArrowUp" if target["y"] > y else "ArrowDown")
            for key in held - keys:
                await page.keyboard.up(key)
            for key in keys - held:
                await page.keyboard.down(key)
            held = keys
            await page.wait_for_timeout(90)
        raise TimeoutError(f"Did not reach diamond {finish}")
    finally:
        for key in held:
            await page.keyboard.up(key)


async def film(page, shot):
    await wait(page, f"window.__banaras.getStory().shot === '{shot}' && window.__banaras.getStory().cursor > 0.12", 25_000)


async def takeoff(page):
    await film(page, "surface")
    start = await state(page)
    assert start["ship"] and start["y"] < -25 and start["z"] < -1000
    assert len(start["threads"]["collected"]) == 70
    await film(page, "weave")
    await wait(page, "s.ship && s.y > 3 && s.undertow.depth < 1")
    deck = await state(page)
    assert 25 < deck["z"] - start["z"] < 80 and abs(deck["x"] - start["x"]) < 15
    await film(page, "takeoff")
    await wait(page, "s.ship && s.y > 10")
    await page.keyboard.press("Space")
    await page.locator(".navik-film.paused").wait_for()
    frozen = await page.evaluate("window.__banaras.getStory()")
    await page.wait_for_timeout(350)
    paused = await page.evaluate("window.__banaras.getStory()")
    assert frozen["cursor"] == paused["cursor"] and frozen["player"] == paused["player"]
    await page.keyboard.press("r")
    await wait(page, "s.ship && s.y < 7")
    await film(page, "establish")
    await wait(page, "!s.ship && !s.undertow && s.outfit === 'prince'")
    await page.locator('.navik-hud[data-leg="flight"]').wait_for()


async def duel(page):
    monster = page.get_by_role("meter", name="Assi Nala health")
    await page.locator('[aria-label="Adi health"][aria-valuenow="9"]').wait_for()
    assert await monster.get_attribute("aria-valuenow") == "12"
    await wait(page, "s.shadow.phase === 'lost'", 20_000)
    await page.locator(".navik-pause").wait_for()
    await page.keyboard.press("f")
    await wait(page, "s.shadow.health === 12 && t.collected.length === 80")
    await page.keyboard.down("b")
    thrown = False
    try:
        while True:
            await wait(page, "['warning', 'throw', 'won', 'lost'].includes(s.shadow.phase)")
            fight = (await state(page))["shadow"]
            if fight["phase"] == "won":
                assert thrown and fight["hits"] == 12 and fight["health"] == 4.8
                break
            assert fight["phase"] != "lost", fight
            if fight["phase"] == "throw":
                assert not thrown and fight["hits"] == 6 and fight["health"] == 12
                thrown = True
                await wait(page, "s.shadow.phase === 'throw' && s.shadow.health === 4.8")
                await page.locator('[aria-label="Adi health"][aria-valuenow="4.8"]').wait_for()
                assert await monster.get_attribute("aria-valuenow") == "6"
                await wait(page, "s.shadow.phase !== 'throw'")
                continue
            key = "d" if fight["side"] == 1 else "a"
            await page.keyboard.down(key)
            try:
                await wait(page, "!['warning', 'swing'].includes(s.shadow.phase)")
            finally:
                await page.keyboard.up(key)
    finally:
        await page.keyboard.up("b")


async def navik(page):
    await page.locator('main.home[data-ready="true"]').wait_for(timeout=65_000)
    assert await page.locator(".roam-link").is_disabled()
    await page.keyboard.press("Enter")
    await film(page, "panorama")
    await wait(page, "window.__banaras.getStory().cursor > 4.9")
    assert not await page.locator(".film-caption").count()
    for shot in ("approach", "helm", "landing", "drum", "eyes", "reply", "vow", "crossing", "establish", "breach"):
        await film(page, shot)
        if shot == "helm":
            train = await page.evaluate("window.__banaras.getStory().train")
            assert train["built"] and not train["visible"]
        if shot == "drum":
            await page.wait_for_timeout(800)
            await page.keyboard.press("Space")
            await page.locator(".navik-film.paused").wait_for()
            frozen = await page.evaluate("window.__banaras.getStory().cursor")
            await page.wait_for_timeout(360)
            assert await page.evaluate("window.__banaras.getStory().cursor") == frozen
            await page.keyboard.press("r")
            await wait(page, f"window.__banaras.getStory().cursor < {frozen / 2}")
        if shot == "breach":
            crew = """() => window.__banaras.getWorld().life.find(c => c.ghat === 'raj')
                .actors.filter(a => a.x > 160).map(a => [a.x, a.z])"""
            before = await page.evaluate(crew)
            await wait(page, "window.__banaras.getStory().cursor > 0.85")
            assert before and await page.evaluate(crew) != before
            bridge = await page.evaluate("window.__banaras.getStory()")
            assert bridge["train"]["visible"] and bridge["pursuit"]["time"] < 0
            await page.keyboard.press("Space")
            await page.locator(".navik-film.paused").wait_for()
            stopped = await page.evaluate(crew)
            await page.wait_for_timeout(250)
            assert await page.evaluate(crew) == stopped
            await page.keyboard.press("Space")
            await page.locator(".navik-film.paused").wait_for(state="detached")
    await film(page, "route")
    before = await page.evaluate("window.__banaras.getStory().pursuit")
    await page.wait_for_timeout(500)
    after = await page.evaluate("window.__banaras.getStory().pursuit")
    assert before["herd"] > after["herd"] and before["wagon"] > after["wagon"]
    await page.locator('.navik-hud[data-leg="bridge"]').wait_for()
    await crossing(page)
    await city(page)
    for shot in ("wheel", "silk", "undertow"):
        await film(page, shot)
    await begin_leg(page, "ship", 40)
    await power_course(page, 70)
    await takeoff(page)
    await power_course(page, 80)
    before = (await state(page))["threads"]
    print("Ship and flight:", before["points"], flush=True)
    await film(page, "stillness")
    await begin_leg(page, "shadow", 80)
    await duel(page)
    for shot in ("return", "door", "home"):
        await film(page, shot)
    await wait(page, "t.collected.length === 81 && t.sky === 'dawn' && !s.shadow")
    await page.keyboard.press("Enter")
    await page.get_by_role("heading", name="Both home.").wait_for()
    saved = await page.evaluate("key => JSON.parse(localStorage.getItem(key))", NAVIK_KEY)
    assert saved["count"] == 81 and saved["points"] == before["points"] + 100
    await button(page, "Chapters").click()
    await page.locator(".chapter-select button").filter(has_text="Through the gallis").click()
    await begin_leg(page, "lanes", 10)
    await forward(page, "t.collected.length === 11")
    await page.keyboard.press("Escape")
    await button(page, "Main menu").click()
    assert await page.evaluate("key => JSON.parse(localStorage.getItem(key))", NAVIK_KEY) == saved
    return saved


async def enter(page, mode):
    if mode == "story":
        await page.get_by_role("button", name="Continue Two Skies").click()
        await briefing(page)
        await page.locator(".accept-mission").click()
    else:
        await button(page, "Start sprint").click()
    await page.locator(".thread-nav").wait_for()
    await wait(page, f"t?.mode === '{mode}' && s.drawCalls > 0")
    return (await state(page))["threads"]


async def run_to_next(page):
    game = (await state(page))["threads"]
    if game["target"]["sky"] != game["sky"]:
        await page.keyboard.press("q")
    await page.keyboard.press("f")
    await page.keyboard.down("Shift")
    try:
        await hold_until(page, "w", f"() => window.__banaras.getState().threads.collected.length > {len(game['collected'])}")
    finally:
        await page.keyboard.up("Shift")


async def checkpoint(page, course, remaining):
    saved = await page.evaluate("key => JSON.parse(localStorage.getItem(key))", THREAD_KEY)
    saved["story"]["collected"] = [piece["id"] for piece in course if piece not in remaining]
    await page.evaluate("([key, value]) => localStorage.setItem(key, JSON.stringify(value))", [THREAD_KEY, saved])
    await page.reload(wait_until="domcontentloaded")
    return await enter(page, "story")


async def opening(page):
    await button(page, "Two Skies · Original story").click()
    await page.locator(".shot-wake").wait_for(timeout=60_000)
    speech = page.locator(".subtitles .voice-meter")
    await speech.wait_for()
    await page.wait_for_timeout(350)
    await button(page, "Pause film").click()
    await speech.wait_for(state="detached")
    await page.wait_for_timeout(200)
    lens = await page.evaluate("window.__banaras.getCamera().position")
    await page.wait_for_timeout(450)
    assert await page.evaluate("window.__banaras.getCamera().position") == lens
    await button(page, "Resume film").click()
    await speech.wait_for()
    await page.wait_for_timeout(300)
    assert await page.evaluate("window.__banaras.getCamera().position") != lens
    await button(page, "Replay line").click()
    # Leave the first edit to the recording, not a timer or a Next click.
    await page.locator(".shot-deck").wait_for()
    await button(page, "Next").click()
    await button(page, "Scroll the web").click()
    await page.locator(".shot-invite").wait_for()
    await speech.wait_for()
    await speech.wait_for(state="detached")
    assert await page.locator("input").count() == 0
    await button(page, "Register as Adi").click()
    await button(page, "Go to sleep").click()
    for shot in ("sleep", "together", "pattern", "pact"):
        await page.locator(".shot-" + shot).wait_for()
        await page.locator(".film-actions .launch").click()
    await page.locator(".shot-establish").wait_for()
    await button(page, "Next").click()
    await page.locator(".shot-partner").wait_for()
    await button(page, "Next").click()
    await page.locator(".shot-route").wait_for()
    await button(page, "See controls").click()
    await page.get_by_role("dialog", name="Mission 01: The Yellow Line").wait_for()
    await button(page, "Replay mission film").click()
    await briefing(page, "01")
    await page.locator(".brief-voice .voice-meter").wait_for()
    await button(page, "Mute dialogue").click()
    await page.locator(".voice-meter").wait_for(state="detached")
    await button(page, "Replay B2 briefing").click()
    await page.locator(".brief-voice .voice-meter").wait_for()
    start = await state(page)
    await hold(page, ["w"], 400)
    assert (await state(page))["z"] == start["z"]
    await button(page, "Outfits").click()
    assert await button(page, "Kite racer").is_disabled()
    await button(page, "Weaver").click()
    await wait(page, "s.outfit === 'weaver'")
    await button(page, "Drive motorboat").click()
    await page.locator(".thread-nav").wait_for()
    first = (await state(page))["threads"]
    assert len(first["course"]) == 81 and not first["collected"]
    assert "Adi" in await page.evaluate("window.__banaras.getCharacter()")
    assert await page.locator(".power-belt").count() == 0
    return first


async def vehicles(page, first):
    await page.keyboard.press("e")
    await page.keyboard.press("Space")
    await wait(page, "s.ride?.kind === 'motor' && t.gate.step === 1 && !s.swim")
    await forward(page, "t.gate.step === 2")
    await page.keyboard.press("f")
    await wait(page, "t.gate.step === 2 && !t.collected.length && s.ride.speed < 0.2")
    await forward(page, "t.gate.step === 3")
    await forward(page, "t.collected.length === 1")
    await briefing(page, "02")
    await button(page, "Outfits").click()
    await button(page, "Kite racer").click()
    await wait(page, "s.outfit === 'racer'")
    await button(page, "Drive the Kite").click()
    await page.keyboard.press("e")
    await page.keyboard.press("r")
    await page.keyboard.press("1")
    await wait(page, "s.car?.direction === 1 && !s.ride")
    await forward(page, "t.inGate && s.car.speed === 0")
    blocked = await state(page)
    await hold(page, ["w"], 400)
    assert (await state(page))["z"] == blocked["z"]
    assert blocked["threads"]["collected"] == ["assi"]
    await page.locator(".shift-sky").click()
    await wait(page, "t.gate.step === 2 && t.collected.length === 1")
    await forward(page, "t.collected.length === 2")

    await briefing(page, "03")
    await button(page, "Ride bicycle").click()
    await wait(page, "!s.car && s.story?.kind === 'bike' && t.sky !== t.gate.sky")
    await page.keyboard.press("r")
    await page.keyboard.press("q")
    await forward(page, "t.inGate && Math.abs(window.__banaras.getBike().speed) < 0.1")
    assert len((await state(page))["threads"]["collected"]) == 2
    await button(page, "Ring bicycle bell").click()

    await briefing(page, "04")
    await button(page, "Outfits").click()
    await button(page, "Captain").click()
    await button(page, "Take the helm").click()
    await wait(page, "s.ship?.stage === 'helm' && s.outfit === 'captain' && t.sky !== t.target.sky")
    await page.keyboard.press("q")
    await forward(page, "t.gate.step === 2 && t.collected.length === 4")
    await page.keyboard.press("g")
    await button(page, "Main menu").click()
    saved = await page.evaluate("key => JSON.parse(localStorage.getItem(key)).story", THREAD_KEY)
    assert saved["collected"] == [t["id"] for t in first["course"][:4]]
    await button(page, "Revisit Two Skies intro").click()
    await page.locator(".shot-wake").wait_for()
    await button(page, "Skip film").click()
    await briefing(page, "04")
    assert await page.evaluate("key => JSON.parse(localStorage.getItem(key)).story", THREAD_KEY) == saved
    await page.reload(wait_until="domcontentloaded")
    restored = await enter(page, "story")
    assert restored["seed"] == first["seed"] and restored["outfit"] == "captain"
    assert restored["gate"]["step"] == 2 and restored["target"]["id"] == first["course"][4]["id"]
    await forward(page, "t.gate.step === 3 && t.collected.length === 5")
    await forward(page, "t.inGate && s.ship.speed < 0.1 && t.sky !== t.target.sky")
    await page.keyboard.press("q")
    await briefing(page, "05")
    await button(page, "Outfits").click()
    await button(page, "Kite racer").click()
    await button(page, "Play mission").click()
    await wait(page, "!s.ship && !s.pearl && !t.gate && t.collected.length === 6 && s.region === 'ghats'")
    for name in ("Kite car", "Pirate ship", "Flying carpet", "Auto-rickshaw"):
        assert await button(page, name).is_enabled()


async def story(page):
    first = await opening(page)
    await vehicles(page, first)
    print("Opening, four playable rides, outfits and partial ship checkpoint OK", flush=True)
    course = first["course"]
    await run_to_next(page)
    await page.locator(".woven-notice").filter(has_text="Piece 7 woven").wait_for()
    await button(page, "Kite car").click()
    await wait(page, "s.car && t.target.site === 'Ring Road'")
    start = await state(page)
    await hold(page, ["w", "d"], 900)
    driven = await state(page)
    assert driven["z"] < start["z"] - 1 and driven["x"] > start["x"] and driven["car"]["speed"] > 0
    await hold_until(page, "Space", "() => window.__banaras.getState().car.speed === 0")
    await page.keyboard.press("r")
    await wait(page, "s.car.direction === 1")
    await page.keyboard.press("r")
    if start["threads"]["target"]["sky"] != start["threads"]["sky"]:
        await page.keyboard.press("q")
    await forward(page, "t.collected.length === 8")
    await page.keyboard.press("e")
    await wait(page, "!s.car && s.outfit === 'racer'")
    await button(page, "B2 shortcut").click()
    await wait(page, "s.location === t.course[8].id")
    await run_to_next(page)
    await briefing(page, "06")
    await button(page, "Play mission").click()
    await button(page, "Pirate ship").click()
    await wait(page, "s.pearl === 'held' && !s.cinematic")
    await page.get_by_role("button", name="Throw toward the river").click()
    await wait(page, "s.pearl === 'afloat'", 35_000)
    await page.get_by_role("button", name="Recall ship").click()
    await wait(page, "!s.pearl && s.outfit === 'racer' && !s.cinematic", 25_000)

    await checkpoint(page, course, course[9:])
    await button(page, "Flying carpet").click()
    await wait(page, "window.__banaras.getStory().lamp.stage === 'flight'", 30_000)
    # Slow down over the promenade so the landing footprint stays clear until touchdown.
    await page.keyboard.down("s")
    try:
        await hold(page, ["Space"], 500)
        await wait(page, "s.story?.status.includes('Clear to land') && window.__banaras.getStory().lamp.body.speed < 2")
        await page.keyboard.press("e")
        await wait(page, "window.__banaras.getStory().lamp.stage === 'landing'")
    finally:
        await page.keyboard.up("s")
    await wait(page, "window.__banaras.getStory().grounded && !s.cinematic && !s.story && s.outfit === 'racer'", 25_000)

    final = await checkpoint(page, course, course[-1:])
    assert final["target"] == course[-1] and len(final["collected"]) == 80
    await run_to_next(page)
    for shot in ("return", "door", "home"):
        await page.locator(".shot-" + shot).wait_for()
        await page.locator(".film-actions .launch").click()
    await page.get_by_role("heading", name="Two ways home.").wait_for()
    assert await page.locator(".result .brocade span").count() == 81
    await button(page, "Play again").click()
    await page.locator(".shot-wake").wait_for()
    await button(page, "Skip film").click()
    await briefing(page, "01")
    replay = (await state(page))["threads"]
    assert not replay["collected"] and replay["seed"] != first["seed"]
    await button(page, "Main menu").click()
    assert await page.evaluate("key => localStorage.getItem(key)", KEY) is None


async def sprint(page):
    before = await page.evaluate("key => JSON.parse(localStorage.getItem(key)).story", THREAD_KEY)
    await page.get_by_role("button", name="Seven-ghat sprint").click()
    route = await enter(page, "sprint")
    await page.keyboard.press("1")
    await page.keyboard.press("e")
    await page.locator(".thread-count").click()
    await page.get_by_role("dialog", name="The weave").wait_for()
    frozen = (await state(page))["threads"]["seconds"]
    await page.wait_for_timeout(450)
    assert (await state(page))["threads"]["seconds"] == frozen
    await page.keyboard.press("Escape")
    assert not (await state(page))["car"] and await page.locator(".power-belt").count() == 0
    for _ in range(7):
        await run_to_next(page)
    await page.locator(".result").wait_for()
    saved = await page.evaluate("key => JSON.parse(localStorage.getItem(key))", THREAD_KEY)
    assert saved["best"] > 0 and saved["story"] == before
    await page.get_by_role("button", name="Retry this route").click()
    await wait(page, "t.collected.length === 0 && t.seconds > 0")
    retry = (await state(page))["threads"]
    assert retry["course"] == route["course"] and retry["seconds"] < saved["best"]
    await page.locator(".thread-count").click()
    await page.get_by_role("button", name="Main menu").click()
    await button(page, "Seven-ghat sprint").click()
    another = await enter(page, "sprint")
    assert another["course"][0]["id"] != retry["course"][0]["id"]


async def main(url):
    OUT.mkdir(exist_ok=True)
    errors = []
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(args=["--use-angle=gl", "--ignore-gpu-blocklist"])
        page = await browser.new_page(viewport={"width": 1280, "height": 760}, service_workers="block")
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        try:
            await page.goto(url, wait_until="domcontentloaded", timeout=60_000)
            saved = await navik(page)
            print("Assi Nala, homecoming and chapter replay:", saved, flush=True)
            await story(page)
            print("Story, powers, checkpoint and ending OK", flush=True)
            await sprint(page)
            print("Seven-ghat sprint, personal best and rematch OK", flush=True)
            assert await page.evaluate("key => JSON.parse(localStorage.getItem(key))", NAVIK_KEY) == saved
            await page.close()
            page = await browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, service_workers="block")
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
            await page.goto(url, wait_until="domcontentloaded", timeout=60_000)
            await touch_controls(page)
            await page.set_viewport_size({"width": 390, "height": 844})
            await wrong_ship(page)
            await boat_approach(page)
            assert not errors, errors
        except Exception:
            await page.screenshot(path=str(OUT / "story-failure.png"))
            print(json.dumps(await page.evaluate("""() => {
              const s = window.__banaras?.getState();
              return [s?.x, s?.z, s?.threads?.collected.length, s?.threads?.target, s?.pearl, s?.story?.kind,
                      window.__banaras?.getStory().lamp.stage, document.body.innerText.slice(0, 480)];
            }""")), errors)
            raise
        finally:
            await browser.close()


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/"))
