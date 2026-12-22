# Link-preview image (Open Graph, 1200x630): a live game frame with the title card on the left.
# npm ci, then: python3 tools/shot_og.py assets/og.png
# (then convert to assets/og.jpg, e.g. with Pillow, quality 88)
from playwright.sync_api import sync_playwright
import pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / "build/test.html").as_uri(); FONTS = ROOT / 'node_modules/@fontsource'; FONT = [(FONTS / f'{n}/files/{n}-latin-{w}-normal.woff2').as_uri() for n, w in (('space-mono', 700), ('ibm-plex-mono', 600))]
OUT = sys.argv[1]; bot = open(ROOT / 'tests/bot.js', encoding='utf8').read()
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader']); errs = []
    pg = b.new_page(viewport={'width': 1200, 'height': 630}, device_scale_factor=1); pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(URL); pg.wait_for_timeout(1500); pg.click('#start'); pg.wait_for_timeout(3200)
    pg.evaluate('s => __ev(s)', bot)
    pg.evaluate("__ev('for (let k = 0; k < 34 * 30; k++) { if (window.__wantDash) { window.__wantDash = false; dash(); } update(1 / 30); }')")
    pg.evaluate('f => { window.__font = f; }', FONT)
    pg.evaluate("""() => __ev(`(() => {
      endFever(); document.body.classList.remove('fever', 'danger'); G.mode = 'pause'; readInput = () => [0, 0];
      document.querySelectorAll('#hud,.hud,#tags,#dashBtn,#hint,#toastBox,#callout,#combo,.combo,#veil,#fx,#newBadge,.cm,#seek,.seek,.ptr,#feverBox,#boostBar').forEach(e => e && (e.style.display = 'none'));
      updateCamera(0, true); camera.setViewOffset(innerWidth, innerHeight, -innerWidth * .2, innerHeight * .04, innerWidth, innerHeight); renderer.render(scene, camera); renderer.render = () => {};
      const st = document.createElement('style'); st.textContent = "@font-face{font-family:OgT;src:url(" + window.__font[0] + ")}@font-face{font-family:OgB;src:url(" + window.__font[1] + ")}";
      document.head.appendChild(st);
      const c = document.createElement('div'); c.style.cssText = 'position:fixed;left:52px;top:50%;transform:translateY(-50%);z-index:99;width:510px;padding:48px 36px 34px;background:linear-gradient(#d9541e 0 8px,#e8a317 8px 16px,#5e7020 16px 24px,#f6eedc 24px);border:4px solid #3b2316;border-radius:10px;box-shadow:7px 9px 0 #3b2316;font-family:OgB,monospace;color:#3b2316';
      c.innerHTML = '<div style="font:700 74px/1 OgT;white-space:nowrap;letter-spacing:-.05em;margin:0 0 18px;text-transform:uppercase"><span style="color:#b8431a">Bowl</span> Over</div>'
        + '<div style="font-size:23px;line-height:1.4;color:#6b4a35">Roll through the city and swallow everything smaller than you. You have <b style="color:#3b2316">60 seconds</b>!</div>'
        + '<div style="margin-top:22px;display:inline-block;background:#b8431a;color:#f8f1e2;font:700 20px OgT;padding:12px 20px;border:3px solid #3b2316;border-radius:6px;box-shadow:0 5px 0 #3b2316">PLAY ON YOUR PHONE</div>';
      document.body.appendChild(c);
    })()`)""")
    pg.wait_for_timeout(1200); pg.screenshot(path=OUT, type='png'); print(errs); b.close()
