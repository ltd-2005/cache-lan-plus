"""The files that go inside the Android app, with every network request refused: the game starts, plays, and has its fonts.

  npm ci && python3 tools/build_android.py --assets
  python3 tests/android.py
"""
import mimetypes, pathlib, sys
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent; ASSETS = ROOT / 'android/app/src/main/assets'; HOME = 'https://appassets.androidplatform.net/'; fails = []
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name, info, flush=True); ok or fails.append(name)
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader'])
    cx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); refused = []; errs = []
    def serve(route):   # what MainActivity does
        u = route.request.url; f = ASSETS / u[len(HOME):].split('#')[0]
        if u.startswith(HOME) and f.is_file(): route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'font/woff2')
        else: refused.append(u); route.abort()
    cx.route('**/*', serve)
    cx.add_init_script("window.__app = []; window.AndroidApp = {share: (d, t) => __app.push(['share', d, t]), save: d => __app.push(['save', d])}")
    pg = cx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.goto(HOME + 'index.html#lite')
    pg.wait_for_selector('#start'); pg.evaluate('document.fonts.ready')
    ok = pg.evaluate("Promise.all(['700 16px \"Space Mono\"', '500 16px \"IBM Plex Mono\"'].map(f => document.fonts.load(f, 'Lăn ế'))).then(r => r.every(x => x.length > 0))")
    check('the title screen, with its own fonts', ok)
    if len(sys.argv) > 1: pg.screenshot(path=sys.argv[1])
    pg.evaluate("store.set('tut', true); store.set('seen', true); startGame()")
    pg.wait_for_function("G.mode === 'play' || !!document.querySelector('.deal')", timeout=60000)
    check('a game starts', True)
    # a result card goes to Android, both ways
    png = pg.evaluate("""async () => { const c = document.createElement('canvas'); c.width = c.height = 2; const bl = await new Promise(r => c.toBlob(r)); const f = new File([bl], 'cache-lan.png', {type: 'image/png'});
      if (!navigator.canShare({files: [f]})) return null; await navigator.share({files: [f], text: 'hi'});
      const a = document.createElement('a'); a.download = 'cache-lan.png'; a.href = URL.createObjectURL(bl); document.body.append(a); a.click(); for (let i = 0; i < 50 && __app.length < 2; i++) await new Promise(r => setTimeout(r, 50)); return __app; }""")
    check('share and save hand the picture to Android', bool(png) and [x[0] for x in png] == ['share', 'save'] and all(x[1].startswith('iVBOR') for x in png), png and [x[0] for x in png])
    check('nothing asked from the network, no errors', not refused and not errs, (refused, errs))
    b.close()
print('\n' + ('all passed' if not fails else 'FAILED: ' + ', '.join(fails))); sys.exit(1 if fails else 0)
