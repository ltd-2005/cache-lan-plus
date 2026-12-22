"""Build the single-file game.

  python3 tools/build.py            -> index.html (playable, loads three.js r128 from cdnjs)
                                       build/test.html (same game + a test hook, for tests/ and sim/)

For offline tests set THREE_JS to a local three.min.js (r128), e.g.
  THREE_JS=node_modules/three/build/three.min.js python3 tools/build.py
"""
import json, os, pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
CDN = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'

head = (ROOT / 'src/head.html').read_text(encoding='utf8')
body = (ROOT / 'src/body.html').read_text(encoding='utf8')
js = ''.join((ROOT / 'src' / f).read_text(encoding='utf8') for f in ('sim.js', 'game.js'))
qr = (ROOT / 'src/vendor/qrcode.min.js').read_text(encoding='utf8')   # QR code for the share card (MIT)
js = js.replace('/*MP*/', '\n'.join((ROOT / 'src' / f).read_text(encoding='utf8') for f in ('balls.js', 'boost.js', 'mp.js', 'board.js', 'inf.js', 'ever.js')))   # ball styles, boosts, multiplayer (client side), the leaderboard, Survival and the infinite mode


def languages():
    """src/lang.txt as rows of [English, vi, fr, zh, ja, es, pt]; stops on a row that is not complete."""
    rows, seen, bad = [], set(), []
    for n, line in enumerate((ROOT / 'src/lang.txt').read_text(encoding='utf8').splitlines(), 1):
        if not line or line.startswith('# '):
            continue
        row = [c.strip() for c in line.split(' | ')]
        if len(row) != 7 or not all(row):
            bad.append(f'line {n}: 7 texts are needed, found {sum(map(bool, row))}: {line[:70]}')
        elif row[0] in seen:
            bad.append(f'line {n}: "{row[0]}" is there twice')
        elif any(sorted(set(re.findall(r'\{\d\}', c))) != sorted(set(re.findall(r'\{\d\}', row[0]))) for c in row):
            bad.append(f'line {n}: not the same {{0}}, {{1}}… in every language: {row[0]}')
        row[2] = re.sub(r' (?=[!?:;%])', '\u00a0', row[2])   # French: no line may start with one of these
        rows.append(row)
        seen.add(row[0])
    if bad:
        sys.exit('src/lang.txt\n  ' + '\n  '.join(bad))
    return json.dumps(rows, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')


js = js.replace('/*LANG*/[]', languages())
TOP = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
page = TOP + head + '\n</head>\n<body>\n' + body + '<script>\n' + qr + '\n</script>\n<script>\n' + js + '</script>\n</body>\n</html>\n'
(ROOT / 'index.html').write_text(page.replace('/*TESTHOOK*/', ''), encoding='utf8')

# test build: exposes window.__ev (evaluate inside the game's scope) and skips the one-time tutorial
three = os.environ.get('THREE_JS')
t = page if not three else page.replace(CDN, pathlib.Path(three).resolve().as_uri())
t = t.replace('/*TESTHOOK*/', 'window.__ev = s => eval(s); window.__autoDeal = true; try { if (localStorage.getItem("cachelan-tut") === null) localStorage.setItem("cachelan-tut", "true"); } catch (e) {}')
(ROOT / 'build').mkdir(exist_ok=True)
(ROOT / 'build/test.html').write_text(t, encoding='utf8')
print('index.html', len(page) // 1024, 'KB')
