"""The infinite mode: the world opens up without a jump, bigger things turn up, nobody can end your run, it goes on past the last
place, results and record, and the 60-second game left as it was.   python3 tests/ever.py"""
import pathlib, sys
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent; URL = (ROOT / 'build/test.html').as_uri(); fails = []
BOT = (ROOT / 'tests/bot.js').read_text(encoding='utf8')
def check(name, ok, info=''): print(('PASS ' if ok else 'FAIL ') + name, info, flush=True); ok or fails.append(name)
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader']); pg = b.new_context(viewport={'width': 360, 'height': 740}, is_mobile=True, has_touch=True).new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300])); pg.route('http://localhost:878*/**', lambda r: r.abort())
    # the page's own loop can be held, so the test alone moves the game on
    pg.add_init_script("window.__raf = requestAnimationFrame.bind(window); window.requestAnimationFrame = f => __raf(t => window.__hold ? requestAnimationFrame(f) : f(t))")
    ev = lambda s: pg.evaluate('s => __ev(s)', s)
    def run(secs): return ev(f"(() => {{ for (let k = 0; k < {secs} * 30 && G.mode === 'play'; k++) {{ if (window.__wantDash) {{ window.__wantDash = false; dash(); }} update(1 / 30); updateCamera(1 / 30); cull(); }} return G.mode; }})()")
    def hold(on): pg.evaluate(f"window.__hold = {'true' if on else 'false'}")
    pg.goto(URL + '#lite'); pg.wait_for_selector('#toEver'); check('open from the first game', pg.is_enabled('#toEver'))
    pg.click('#toEver'); pg.wait_for_function("__ev('G.mode') === 'play'", timeout=30000); hold(True)
    r = ev("[EVER, INF, MS.list.length, +(B.rT * M_PER_R).toFixed(1), UNIT, EDGE]"); check('starts in the city: no missions, 1.5 m', r[:3] == [True, False, 0] and r[3] < 3 and r[4:] == [1, 60], r)

    # the moment the world opens up: the same picture, smaller numbers, the size you read does not change
    ev("readInput = () => [0, 0]; seek.on = false; rivals.forEach(rv => { rv.x = B.x + 50; rv.z = B.z + 50; }); B.inv = 1e9; B.rT = B.r = 4.49; G.camD = camDist(); updateCamera(0)")
    r = ev("""(() => { const o = city.objs.filter(o => o.alive && !o.mov && o.s > 1).slice(0, 20), pos = () => o.map(o => screenOf(o.x, o.k.h * o.sc / 2, o.z)), size = everM(); camera.updateMatrixWorld();
      const a = pos(), d0 = G.camD; everShrink(EV_F); const d1 = G.camD; updateCamera(0); camera.updateMatrixWorld(); const c = pos(); return [Math.max(...a.map((q, i) => Math.hypot(q[0] - c[i][0], q[1] - c[i][1]))), everM() / size, d0 / d1]; })()""")
    check('shrinking the world does not move the picture', r[0] < 1 and abs(r[1] - 1) < 1e-6 and abs(r[2] - 2.5) < 1e-6, r)
    ev("pause(); startGame()"); hold(False); pg.wait_for_function("__ev('G.mode') === 'play'", timeout=30000); hold(True)
    r = ev("[UNIT, EV.n, EDGE, city.ground.scale.x]"); check('a new run starts over from the city', r == [1, 0, 60, 1], r)
    ev("readInput = () => [0, 0]; B.inv = 1e9; B.rT = B.r = 4.51"); run(.1); r = ev("[EV.n, UNIT, EDGE, $('#toastBox').textContent]"); check('22.5 m: the world opens up, and you are told', r[0] == 1 and r[1] == 2.5 and r[2] < 30 and 'Gustav' in r[3], r)
    run(4); r = ev("[EDGE, ['tank', 'airliner', 'gustav', 'jet', 'flats'].map(id => city.objs.filter(o => o.k.id === id && o.alive).length), city.objs.every(o => Math.abs(o.x) < 60 && Math.abs(o.z) < 60), EV.wait.length, EV.melt.length]")
    check('the land is 2.5 times as wide, with tanks, planes, the Gustav and blocks of flats', r[0] == 60 and all(n > 0 for n in r[1]) and r[2:] == [True, 0, 0], r)
    r = ev("(() => { const o = city.objs.find(o => o.alive && o.k.id === 'gustav'), n = B.eaten; B.rT = B.r = 2; B.x = o.x; B.z = o.z + 4.4; B.vz = -3; B.vx = 0; for (let k = 0; k < 10; k++) physics(B, 0, -1, 1 / 30, true); const small = o.alive; B.rT = B.r = 4.2; for (let k = 0; k < 40 && o.alive; k++) physics(B, 0, -1, 1 / 30, true); return [small, o.alive, B.eaten > n]; })()")
    check('the Gustav: too big at first, swallowed once you are big enough', r == [True, False, True], r)

    # rivals bite but never end it, and you never get too small to eat
    r = ev("(() => { B.inv = 0; B.fever = B.dash = 0; const big = rivals[0]; big.rT = big.r = B.r * 3; big.x = B.x + B.r; big.z = B.z; ballsMeet(); const m = G.mode; for (let k = 0; k < 40; k++) { B.inv = 0; bitten(big, 'bite'); } everTick(1 / 30); return [m, G.mode, G.dead, +B.rT.toFixed(2), city.objs.some(o => o.alive && o.s < B.rT * EAT)]; })()")
    check('bitten by a giant 40 times: still rolling, still something to eat', r == ['play', 'play', None, 1.3, True], r)

    # on and on: straight through every place, and past the last one
    ev("resetBalls(); B.inv = 1e9"); seen = []
    for k in range(14):
        ev("B.rT = B.r = 4.51"); run(3); seen.append(ev("[EV.n, evAt(EV.n).name, city.objs.filter(o => o.alive && EK[o.k.id]).length, world.children.length, EDGE]"))
    check('fifteen worlds later it still goes on', all(s[2] > 60 and s[4] == 60 for s in seen) and seen[-1][0] == 15 and 'Vũ trụ' in seen[-1][1], [s[1:4] for s in seen])
    check('nothing piles up', seen[-1][3] < 150 and ev("EV.plates.length") <= 5, ev("EV.plates.length"))
    r = ev("[1, 999, 1500, 2.5e6, 4e9, 3e13, 2e16, 1e40].map(everFmt)"); check('sizes stay readable', r[:4] == ['1 m', '999 m', '1,5 km', '2,5 nghìn km'] and all(len(x) < 28 for x in r), r)
    # a bot that plays: it opens new places by eating
    ev("startGame()"); hold(False); pg.wait_for_function("__ev('G.mode') === 'play'", timeout=30000); hold(True); ev(BOT)
    for _ in range(12): run(20)
    r = ev("[EV.n, everFmt(everM()), B.eaten]"); check('a playing bot gets to new places by itself in 4 minutes', r[0] >= 2, r)

    # stopping: pause, then the results; the record is kept and shown
    ev("pause()"); check('pause offers to stop', pg.is_visible('#finish') and 'đã lăn' in ev("panelEl.textContent")); hold(False); pg.click('#finish'); pg.wait_for_selector('#again', timeout=8000)
    r = ev("[panelEl.textContent, store.get('everBest', 0)]"); check('results with your size, record kept', 'To bằng' in r[0] and r[1] > 22, r[1])
    pg.click('#home'); pg.wait_for_selector('#toEver'); r = ev("[EVER, UNIT, EDGE, SCENERY.scale.x, '#' + SKY.getHexString(), $('#toEver').textContent.includes('Kỷ lục')]"); check('back home: the city, the sky and the sizes are as they were', r == [False, 1, 60, 1, '#f0d6a0', True], r)
    ev("startGame()"); pg.wait_for_function("__ev('G.mode') === 'play'", timeout=30000); r = ev("[EVER, INF, G.t > 50, $('#tmW').hidden, fmtM(.3)]"); check('the 60-second game is as it was', r[:3] == [False, False, True] and r[4] == '1,5 m', r)
    check('no page errors', not errs, errs); b.close()
print('\n' + ('all passed' if not fails else 'FAILED: ' + ', '.join(fails))); sys.exit(1 if fails else 0)
