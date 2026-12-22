"""The seven languages: English unless you choose another, the choice is remembered, every text is in src/lang.txt, and the panels
fit a small phone in each of them.   python3 tests/lang.py [folder for screenshots]"""
import pathlib, re, sys
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent; URL = (ROOT / 'build/test.html').as_uri(); SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None; fails = []
def check(name, ok, info=''): print(('PASS ' if ok else 'FAIL ') + name, info, flush=True); ok or fails.append(name)
LANGS = ['en', 'vi', 'fr', 'zh', 'ja', 'es', 'pt']
en = {r.split(' | ')[0].strip() for r in (ROOT / 'src/lang.txt').read_text(encoding='utf8').splitlines() if r and not r.startswith('# ')}

# every T('...') in the source has a row (texts in English first: a missing one would stay English in the other languages)
code = {f.name: f.read_text(encoding='utf8') for f in (ROOT / 'src').glob('*.js')}; missing = set()
for f, s in code.items():
    for call in re.finditer(r"\bT\((?:[^()'\"]*\? *)?(?:'((?:[^'\\]|\\.)*)'|\"([^\"]*)\")(?: *: *'((?:[^'\\]|\\.)*)')?", s):
        missing |= {(f, t) for t in (g.replace("\\'", "'") for g in call.groups() if g) if t not in en}
check('every text in the code is in the table', not missing, sorted(missing)[:10])
VI = re.compile('[ăđơưĂĐƠƯạ-ỹẠ-Ỹ]')
left = [(f, m[0]) for f, s in code.items() for m in re.finditer(r"'[^'\n]*'", s) if VI.search(m[0]) and not any(ok in m[0] for ok in ('Tiếng Việt', 'Bùi Việt Dũng', 'Cache Lăn', 'Ki-ốt Cache'))]
check('no Vietnamese left in the code itself', not left, left[:5])

# text cut off sideways, or a panel that needs scrolling
WIDE = """() => [...document.querySelectorAll('#panel button, #panel span, #panel b, #panel h1, #panel h2, #boostOv *')].filter(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline' && !e.closest('svg')).map(e => e.textContent.trim().slice(0, 40))"""
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader']); cx = b.new_context(viewport={'width': 320, 'height': 568}, is_mobile=True, has_touch=True, locale='vi-VN'); pg = cx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300])); pg.route('http://localhost:878*/**', lambda r: r.abort()); ev = lambda s: pg.evaluate('s => __ev(s)', s)
    pg.goto(URL + '#lite'); pg.wait_for_selector('#start')
    check('English by default, on a Vietnamese phone too', ev("[LANG, document.documentElement.lang, document.title, $('#start').textContent]") == ['en', 'en', 'Bowl Over', 'Start rolling'], ev('LANG'))
    check('all seven on the first screen', pg.eval_on_selector_all('.langs button', 'e => e.map(x => x.dataset.l)') == LANGS)
    lost = ev("""(() => { const en = new Set(L10N.map(r => r[0]).concat('…')), bad = new Set(), see = s => { if (typeof s === 'string' && s && !en.has(s)) bad.add(s); };
      KIND_LIST.forEach(k => { see(k.label); see(k.cat); }); [VOICE, SAY, SAY_CAT, SCREAM, TITLE_CAT].forEach(o => Object.values(o).flat().forEach(see)); TIERS.forEach(t => t.slice(1).forEach(see)); TITLE_ALL.forEach(see);
      SKINS.forEach(k => see(k.name)); Object.values(BOOSTS).forEach(k => { see(k.n); see(k.d); }); [...RIVALS, ...BOTS].forEach(r => see(r[0])); EV_AT.forEach(a => { see(a.name); see(a.say); }); return [...bad]; })()""")
    check('every thing, line, ball, boost and place has its translations', not lost, lost[:10])
    ev("store.set('best', 21.4); store.set('explore', true); store.set('seen', true); store.set('everBest', 123456); store.set('infBest', 150); renderer.render = () => {}; title()"); starts = set()
    for l in LANGS:
        pg.click(f'.langs [data-l={l}]'); pg.wait_for_timeout(60); bad = pg.evaluate(WIDE); starts.add(pg.inner_text('#start'))
        fits = ev('panelEl.scrollHeight <= panelEl.clientHeight + 1')
        if SHOTS: SHOTS.mkdir(exist_ok=True); pg.screenshot(path=str(SHOTS / f'l-{l}.png'))
        for page in ('howTo()', 'settings()', 'ballsPage()', 'about(title)'):
            ev(page); pg.wait_for_timeout(40); bad += pg.evaluate(WIDE)
        ev("startGame(); G.mode = 'play'; window.__boost = true; boostDeal(['charge', 'armor', 'combo'], T('You passed {0}', '9 m'))"); pg.wait_for_timeout(400); bad += pg.evaluate(WIDE)
        if SHOTS: pg.screenshot(path=str(SHOTS / f'l-{l}-boost.png'))
        ev("$('#boostOv').remove(); G.mode = 'end'; B.rT = 27 / M_PER_R; B.eaten = 77; G.dead = null; store.set('titled', true); results()"); pg.wait_for_timeout(150); bad += pg.evaluate(WIDE)
        if SHOTS: pg.screenshot(path=str(SHOTS / f'l-{l}-results.png'))
        check(f'{l}: the title screen fits 320 x 568, nothing cut off', fits and not bad, bad); ev('title()')
    check('each language has its own words', len(starts) == 7, starts)
    pg.click('.langs [data-l=fr]'); pg.reload(); pg.wait_for_selector('#start'); r = ev("[LANG, document.documentElement.lang, document.title, fmtM(.3), getComputedStyle(document.documentElement).getPropertyValue('--tRun')]")
    check('the choice is remembered, numbers and tags follow', r[:2] == ['fr', 'fr'] and r[2] == 'Boule Folle' and r[3] == '1,5 m' and 'FUIS' in r[4], r)
    ev("store.set('coll', ['Mèo', 'Ki-ốt Cache', 'Xe máy', 'gone'])"); pg.reload(); pg.wait_for_selector('#start'); check('a collection from before is kept', ev('[...coll].sort()') == ['Cat', 'Scooter', 'Snack kiosk'], ev('[...coll]'))
    check('no page errors', not errs, errs); b.close()
print('\n' + ('all passed' if not fails else 'FAILED: ' + ', '.join(fails))); sys.exit(1 if fails else 0)
