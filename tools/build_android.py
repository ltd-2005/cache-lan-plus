"""Build the Android app: one APK with the whole game inside (game, three.js, fonts), playable with no network.

  npm ci                                     three.js and the fonts, versions pinned in package-lock.json
  python3 tools/build_android.py             -> build/cache-lan.apk
  python3 tools/build_android.py --assets    only the files that go inside (android/app/src/main/assets)

Needs a JDK (17 or newer) and the Android SDK (ANDROID_HOME). It always starts from the current src/.
Set ANDROID_KEYSTORE and ANDROID_KEYSTORE_PASSWORD to sign with your own key. Android only installs an update
over the old app when both have the same key, so use the same one every time. Without it: the debug key.
"""
import os, pathlib, re, shutil, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
MODULES = ROOT / 'node_modules'
ASSETS = ROOT / 'android/app/src/main/assets'
FONTS = {'ibm-plex-mono': (500, 600, 700), 'space-mono': (400, 700)}   # the ones src/head.html asks Google Fonts for
CDN = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'


def sub_once(pattern, new, text, what):
    out, n = re.subn(pattern, lambda m: new, text)
    if n != 1:
        sys.exit(f'build_android: expected one {what} in index.html, found {n}')
    return out


def assets():
    if not (MODULES / 'three/build/three.min.js').exists():
        sys.exit('build_android: run "npm ci" first')
    subprocess.run([sys.executable, str(ROOT / 'tools/build.py')], check=True)
    shutil.rmtree(ASSETS, ignore_errors=True)
    (ASSETS / 'fonts').mkdir(parents=True)
    shutil.copy(MODULES / 'three/build/three.min.js', ASSETS / 'three.min.js')
    shutil.copy(ROOT / 'tools/android_bridge.js', ASSETS / 'android_bridge.js')
    css = ''
    for name, weights in FONTS.items():
        src = MODULES / '@fontsource' / name
        shutil.copy(src / 'LICENSE', ASSETS / 'fonts' / f'{name}-LICENSE.txt')
        for w in weights:
            part = re.sub(r",\s*url\([^)]*\.woff\)\s*format\(['\"]woff['\"]\)", '', (src / f'{w}.css').read_text(encoding='utf8'))
            for f in re.findall(r'url\(\./files/([^)]+)\)', part):
                shutil.copy(src / 'files' / f, ASSETS / 'fonts' / f)
            css += part.replace('./files/', '') + '\n'
    (ASSETS / 'fonts/fonts.css').write_text(css, encoding='utf8')

    page = (ROOT / 'index.html').read_text(encoding='utf8')
    page = sub_once(re.escape(f'<script src="{CDN}"></script>'), '<script src="three.min.js"></script>\n<script src="android_bridge.js"></script>', page, 'three.js script')
    page = sub_once(r'<link href="https://fonts\.googleapis\.com/[^>]*>', '<link href="fonts/fonts.css" rel="stylesheet">', page, 'Google Fonts link')
    page = re.sub(r'<link rel="(?:preconnect|canonical)"[^>]*>\n?', '', page)
    page = re.sub(r'<meta (?:property="og:|name="twitter:)[^>]*>\n?', '', page)
    left = re.findall(r'<(?:script|link|img|iframe|audio|source)\b[^>]*(?:src|href)="(?:https?:)?//[^>]*>', page) + re.findall(r'url\(["\']?https?://[^)]*\)|@import[^;]*', page)
    if left:
        sys.exit('build_android: still loaded from the network, bundle it too:\n  ' + '\n  '.join(left))
    (ASSETS / 'index.html').write_text(page, encoding='utf8')
    print('assets', sum(f.stat().st_size for f in ASSETS.rglob('*') if f.is_file()) // 1024, 'KB')


def apk():
    gradlew = ROOT / 'android' / ('gradlew.bat' if os.name == 'nt' else 'gradlew')
    subprocess.run([str(gradlew), '-p', str(ROOT / 'android'), '--console=plain', 'assembleRelease'], check=True)
    out = ROOT / 'build/cache-lan.apk'
    shutil.copy(ROOT / 'android/app/build/outputs/apk/release/app-release.apk', out)
    print(out.relative_to(ROOT), out.stat().st_size // 1024, 'KB')


assets()
if '--assets' not in sys.argv:
    apk()
