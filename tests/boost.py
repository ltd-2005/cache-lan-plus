"""Boosts at the milestones, and the ball styles you unlock.   python3 tests/boost.py [folder for screenshots]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent; URL = (ROOT / 'build/test.html').as_uri(); SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; fails = []
def check(name, ok, info=''): print(('PASS ' if ok else 'FAIL ') + name, info, flush=True); ok or fails.append(name)
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader']); pg = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True).new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300])); pg.route('http://localhost:878*/**', lambda r: r.abort()); pg.add_init_script('window.__boost = true')   # (the cards really come up)
    ev = lambda s: pg.evaluate('s => __ev(s)', s)
    def shot(n):
        if SHOTS: SHOTS.mkdir(exist_ok=True); pg.screenshot(path=str(SHOTS / f'{n}.png'))
    CALM = "readInput = () => [0, 0]; rivals.forEach(rv => { rv.x = B.x + 60; rv.z = B.z + 60; rv.think = 999; rv.goal = {x: rv.x, z: rv.z}; }); eatObj = () => {}; eatDebris = () => {};"
    pg.goto(URL + '#lite'); pg.wait_for_selector('#start'); ev("store.set('seen', true)"); pg.click('#start'); pg.wait_for_function("__ev('G.mode') === 'play'", timeout=30000); ev(CALM)

    # the cards
    pg.wait_for_timeout(300); check('nothing before the first milestone', ev("[!!$('#boostOv'), boostN(), $('#boostBar').hidden]") == [False, 0, True])
    ev("B.rT = B.r = 3.1 / M_PER_R; boostTick(); $('.bcard').click()"); t = ev('G.t'); pg.wait_for_timeout(700); shot('q0-cards')
    check('3 m: three different boosts to pick from', len(set(ev('G.boostIds'))) == 3 and pg.locator('.bcard').count() == 3 and 'you passed 3 m' in pg.inner_text('#boostOv').lower(), ev('G.boostIds'))
    check('a tap in the first instant does not count, the clock stands still', ev("[!!$('#boostOv'), G.mode, boostN()]") == [True, 'boost', 0] and ev('G.t') == t)
    k = ev('G.boostIds[1]'); pg.click('.bcard[data-i="1"]'); pg.wait_for_timeout(300); check('picked: you have it, the game goes on', ev("[G.mode, !!$('#boostOv')]") == ['play', False] and ev(f"boost('{k}')") == 1 and pg.locator('.bpill').count() == 1, k); shot('q1-play')
    ev('B.rT = B.r = 9.1 / M_PER_R'); pg.wait_for_selector('#boostOv'); pg.wait_for_timeout(450); pg.keyboard.press('1'); pg.wait_for_timeout(300); check('8 m: the next one, with a key', ev('G.boostI') == 2 and ev('Object.values(G.boosts).reduce((a, n) => a + n)') == 2)
    offered = ev("Object.keys(BOOSTS).filter(k => !BOOSTS[k].on || BOOSTS[k].on())")
    check('the 60-second game offers extra time, not the slow shrink', 'time' in offered and 'slow' not in offered, offered)

    # what each one does, with level 3 against none
    FN = {'speed': "(() => { B.x = B.z = B.vx = B.vz = B.dash = B.fever = 0; for (let k = 0; k < 90; k++) physics(B, 1, 0, 1 / 60, true); return Math.hypot(B.vx, B.vz); })()",
          'grow': "(() => { B.rT = 1; grow(B, .5, 'x', 'x'); const r = B.rT; B.rT = B.r; return r * r - 1; })()"}
    ev('city.hash.clear(); city.movers = []; B.rT = B.r = 1; G.boostI = 99; B.inv = 1e9')   # (nothing in the way)
    for k, f in FN.items():
        a = (ev('G.boosts = {}'), ev(f))[1]; c = (ev(f"G.boosts = {{{k}: 3}}"), ev(f))[1]; check(f'{k}: works', c > a * 1.2, (round(a, 3), round(c, 3)))
    a = ev("[1, 2, 5].map(n => { G.boosts = {armor: n}; return +armor().toFixed(3); })"); check('armor: less lost at every level, never nothing', 1 > a[0] > a[1] > a[2] > .2, a)
    a = ev("(() => { const f = n => { G.boosts = {charge: n}; B.x = B.z = B.dashCd = B.dash = 0; B.vx = 3; dash(); let s = 0; while (B.dashCd > 0 && s < 60) { rollPlayer(1 / 30, true); update(1 / 30); s += 1 / 30; } return s; }; return [f(0), f(3)]; })()"); check('charge: the dash is back sooner', a[1] < a[0] * .85, a)
    a = ev("(() => { G.boosts = {}; const t = G.t; boostTake('time'); return G.t - t; })()"); check('extra time: 5 s at once', abs(a - 5) < .01, a)

    # the other modes, and a new game
    ev("title(); EVER = true; startGame()"); pg.wait_for_function("__ev('G.mode') === 'play'", timeout=30000); check('a new game starts without boosts', ev('[boostN(), G.boostI]') == [0, 0])
    a = ev("(() => { const L = []; for (G.boostI = 0; G.boostI < 6; G.boostI++) L.push(boostNext()); G.boostI = 0; return L; })()"); check('Endless Roll: milestones without end', a[:3] == [5, 12, 25] and a[5] > a[4] > a[3] > 25, a)
    ev("title(); INF = true; startGame()"); pg.wait_for_function("__ev('G.mode') === 'play'", timeout=30000); check('Survival: from wave 3, every second wave', ev("(() => { const L = []; for (G.boostI = 0; G.boostI < 3; G.boostI++) L.push(boostNext()); G.boostI = 0; return L; })()") == [3, 5, 7])
    check('Survival: slower shrinking helps, no extra time', ev("(() => { G.boosts = {}; const a = infDecay(); G.boosts = {slow: 3}; const c = infDecay(); return c < a * .75 && BOOSTS.slow.on() && !BOOSTS.time.on(); })()"))
    ev('title()')

    # the balls
    ev("['best', 'everBest', 'ball', 'ballsSeen'].forEach(k => localStorage.removeItem('cachelan-' + k)); title()"); pg.click('#toBalls'); pg.wait_for_selector('.skin')
    check('a new player: the bowling ball, the others locked', ev('ballPick()') == 'bowling' and pg.locator('.skin.locked').count() == ev('SKINS.length') - 1 and pg.locator('.skin').count() >= 12)
    pg.click('.skin[data-id=soccer]', force=True); check('a locked one cannot be picked', ev('ballPick()') == 'bowling')
    ev("store.set('ball', 'disco')"); check('...nor by hand in the storage', ev('ballPick()') == 'bowling')
    ev("store.set('best', 12.4); ballsPage()"); check('12.4 m opens tennis, volleyball and soccer', ev("SKINS.filter(skinOpen).map(k => k.id)") == ['bowling', 'tennis', 'volley', 'soccer'], ev("SKINS.filter(skinOpen).map(k => k.id)"))
    pg.click('.skin[data-id=soccer]'); check('picked', ev("[ballPick(), $('.skin.on').dataset.id]") == ['soccer', 'soccer']); shot('q2-balls')
    ev("store.set('best', 99); store.set('everBest', 1e9); ballsPage()"); shot('q3-all'); bad = []
    for s in ev('SKINS.map(k => k.id)'):
        ev(f"useBall('{s}'); title(); startGame()"); r = ev("(() => { const g = []; B.ballG.traverse(o => { if (o.isMesh && o.geometry) { const p = o.geometry.attributes.position; g.push(p.count > 0 && isFinite(p.array[0])); } }); return [ballPick(), g.length > 0 && g.every(Boolean)]; })()"); r == [s, True] or bad.append((s, r)); ev('title()')
    check('every ball can be rolled', not bad, bad)
    ev("localStorage.removeItem('cachelan-everBest'); store.set('best', 0); store.set('ballsSeen', ['bowling']); store.set('ball', 'bowling'); store.set('titled', true); startGame(); G.mode = 'end'; B.rT = 8.3 / M_PER_R; G.dead = null; results()"); pg.wait_for_selector('.skinWon')
    check('a new record shows the balls it opened', pg.locator('.skinWon button').count() == 2, pg.inner_text('.skinWon').replace('\n', ' ')); pg.locator('.skinWon').scroll_into_view_if_needed(); shot('q4-won')
    pg.click('.skinWon button[data-id=volley]'); check('and you can use one at once', ev('ballPick()') == 'volley')
    ev("startGame(); G.mode = 'end'; B.rT = 8.4 / M_PER_R; G.dead = null; results()"); pg.wait_for_timeout(400); check('told only once', pg.locator('.skinWon').count() == 0)
    check('no page errors', not errs, errs); b.close()
print('\n' + ('all passed' if not fails else 'FAILED: ' + ', '.join(fails))); sys.exit(1 if fails else 0)
