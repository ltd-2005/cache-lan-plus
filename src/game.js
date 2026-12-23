/* ============================================================================================
   BOWL OVER - a Katamari-style game. A bowling ball rolls through a low-poly city and swallows
   everything smaller than itself. 60 seconds, drag to roll, grow as big as you can.
   ============================================================================================ */
const $ = s => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem('cachelan-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('cachelan-' + k, JSON.stringify(v)); } catch (e) {} }
};
/* ---------------- languages ---------------- */
// Every text in the code is English and goes through T() just before it is shown, so a new language takes effect at once.
// The other languages come from src/lang.txt, put here by tools/build.py: [English, vi, fr, zh, ja, es, pt] per row.
const L10N = /*LANG*/[];
const LANGS = [['en', 'EN', 'English'], ['vi', 'VI', 'Tiếng Việt'], ['fr', 'FR', 'Français'], ['zh', '中文', '简体中文'], ['ja', '日本語', '日本語'], ['es', 'ES', 'Español'], ['pt', 'PT', 'Português']];
const LANG_TAG = {en: 'en-GB', vi: 'vi-VN', fr: 'fr-FR', zh: 'zh-CN', ja: 'ja-JP', es: 'es-ES', pt: 'pt-BR'};
let LANG = 'en', DICT = new Map();
const T = (s, ...a) => { const t = DICT.get(s) ?? s; return a.length ? t.replace(/\{(\d)\}/g, (_, i) => a[i]) : t; };
const LOCALE = () => LANG_TAG[LANG];
function setLang(id) {
  const k = Math.max(0, LANGS.findIndex(l => l[0] === id)); LANG = LANGS[k][0]; DICT = new Map(k ? L10N.map(r => [r[0], r[k]]) : []); store.set('lang', LANG);
  const root = document.documentElement; root.lang = LANG === 'zh' ? 'zh-Hans' : LANG; document.title = T('Bowl Over');
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = T(e.dataset.t); }); document.querySelectorAll('[data-ta]').forEach(e => e.setAttribute('aria-label', T(e.dataset.ta)));
  for (const [v, t] of [['tEat', 'EDIBLE'], ['tBite', 'BITE!'], ['tDash', 'DASH-BITE'], ['tDodge', 'DODGE!'], ['tRun', 'RUN!']]) root.style.setProperty('--' + v, JSON.stringify(T(t)));   // the words on the rivals' tags (.rtag in head.html)
  const h = $('#hint span'); if (h) h.textContent = T(matchMedia('(hover: hover) and (pointer: fine)').matches ? 'WASD / arrows to roll, Space to dash' : 'Touch and drag to roll');
}
setLang(store.get('lang', 'en'));
if (location.hash === '#reset') ['best', 'seen', 'titled'].forEach(k => { try { localStorage.removeItem('cachelan-' + k); } catch (e) {} });
if (!window.THREE) { document.body.insertAdjacentHTML('beforeend', `<div class="err">${T('Could not load the 3D library. Check your connection and reload the page.')}</div>`); throw new Error('three missing'); }

const LITE = (() => { if (location.hash === '#lite') return true; if (location.hash === '#full') return false; const v = store.get('gfx', null); if (v) return v === 'lite'; return (navigator.deviceMemory || 8) <= 4; })();
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- tuning ---------------- */
let DUR = 60;                   // seconds per run (a multiplayer match sets its own)
const CAP = LITE ? 36 : 64;     // most objects kept visibly stuck to the ball
const TIERS = [                 // [radius, name, what it unlocks, the same in short]
  [.3, 'Tiny ball', 'bubble tea, cones, cats', 'cats'], [.4, 'Bench size', 'benches, scooters, trees', 'scooters'], [.75, 'Car size', 'cars, kiosks', 'cars'],
  [1.44, 'House size', 'houses, buses', 'houses'], [2.25, 'Office block size', 'office blocks', 'office blocks'], [3, 'Primary Tower size', 'the Primary Tower', 'the Primary Tower'],
  [4, 'Central Tower size', 'the Central Tower', 'the Central Tower'], [5.5, 'Swallow the whole city!', '', 'the whole city']];
const RANK = {S: 35, A: 25, B: 9};       // metres
const rankOf = m => m >= RANK.S ? 'S' : m >= RANK.A ? 'A' : m >= RANK.B ? 'B' : 'C';

/* ---------------- renderer, scene, camera ---------------- */
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({canvas, antialias: !LITE, powerPreference: LITE ? 'low-power' : 'high-performance'});
renderer.setPixelRatio(LITE ? 1 : Math.min(2, devicePixelRatio || 1));
renderer.shadowMap.enabled = !LITE; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
// colours are written in sRGB (as designed) and converted to linear for lighting; the renderer converts back on output.
// Light then falls off naturally: lit faces keep their colour, shaded faces get rich instead of flat and washed out
const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
renderer.outputEncoding = THREE.sRGBEncoding;
const SKY = new THREE.Color('#f0d6a0'); scene.background = SKY; scene.fog = new THREE.Fog(lin('#f0d6a0'), 30, 90);
const camera = new THREE.PerspectiveCamera(42, 1, .3, 500);
const hemi = new THREE.HemisphereLight('#f6e2b8', '#6f6347', .3); scene.add(hemi);   // the city's warm light: soft sky, strong low sun
const sun = new THREE.DirectionalLight('#ffd9a0', 1.12);
sun.castShadow = !LITE; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02;
scene.add(sun, sun.target);
const world = new THREE.Group(); scene.add(world);
let PH = false;   // a phone held upright: the compact HUD (the .ph rules in head.html) and a camera further back
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
  camera.fov = w / h < .7 ? 48 : 42; camera.updateProjectionMatrix(); PH = w / h < .8 && w <= 600; document.body.classList.toggle('ph', PH);
}
addEventListener('resize', resize); resize();

/* ---------------- the model kit: rounded, smooth-shaded parts merged into one vertex-coloured geometry ----------------
   Every model is built at two levels of detail from the same recipe. The light one is for things that are small on screen; the
   detailed one (HD, built by hiOf when first needed) has round wheels, soft edges and many more triangles, and is what you see up close */
const MAT = LITE ? new THREE.MeshLambertMaterial({vertexColors: true}) : new THREE.MeshStandardMaterial({vertexColors: true, roughness: .88, metalness: 0});
const stdMat = (o = {}) => LITE ? new THREE.MeshLambertMaterial(o) : new THREE.MeshStandardMaterial(Object.assign({roughness: .7, metalness: 0}, o));
let HD = false;                                          // true while a detailed model is being built
const hq = n => HD ? n * 2 : n;                          // segments of a one-off shape
const round = g => { const p = g.attributes.position; g.setAttribute('normal', new THREE.BufferAttribute(p.array.slice(), 3)); return g; };   // a unit ball: the normals are the points
const icoG = [], ico = d => icoG[d] || (icoG[d] = round(new THREE.IcosahedronGeometry(1, d)));
const PRIM = {box: new THREE.BoxGeometry(1, 1, 1), sph: ico(1), ico: ico(0)};
const cylG = {}, coneG = {};
const cyl = seg => cylG[seg] || (cylG[seg] = new THREE.CylinderGeometry(1, 1, 1, seg));
const coneGeo = seg => coneG[seg] || (coneG[seg] = new THREE.ConeGeometry(1, 1, seg));
const _c = new THREE.Color(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s3 = new THREE.Vector3();
// normals for a shape without any: faces that meet at less than the angle (its cosine) are blended into one curve, sharper edges stay sharp
function crease(g, cos = .8) {
  const p = g.attributes.position.array, n = p.length / 3, f = new Float32Array(n), nor = new Float32Array(n * 3), at = new Map();
  for (let i = 0; i < n; i += 3) {   // a face's normal, as long as the face is big: big faces decide
    const a = i * 3, ux = p[a + 3] - p[a], uy = p[a + 4] - p[a + 1], uz = p[a + 5] - p[a + 2], vx = p[a + 6] - p[a], vy = p[a + 7] - p[a + 1], vz = p[a + 8] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    f[a / 3] = Math.hypot(x, y, z) || 1e-12; for (let k = 0; k < 3; k++) { const j = i + k, b = j * 3; nor[b] = x; nor[b + 1] = y; nor[b + 2] = z; f[j] = f[i]; const key = Math.round(p[b] * 5e3) * 73856093 + Math.round(p[b + 1] * 5e3) * 19349663 + Math.round(p[b + 2] * 5e3) * 83492791, l = at.get(key); if (l) l.push(j); else at.set(key, [j]); }
  }
  const out = new Float32Array(n * 3);
  at.forEach(l => { for (const i of l) { let x = 0, y = 0, z = 0; const a = i * 3; for (const j of l) { const b = j * 3; if (nor[a] * nor[b] + nor[a + 1] * nor[b + 1] + nor[a + 2] * nor[b + 2] >= cos * f[i] * f[j]) { x += nor[b]; y += nor[b + 1]; z += nor[b + 2]; } } const d = Math.hypot(x, y, z) || 1; out[a] = x / d; out[a + 1] = y / d; out[a + 2] = z / d; } });
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3)); return g;
}
function part(geo, color, p, r, s) {
  const g = (geo.index ? geo.toNonIndexed() : geo.clone()), q = geo.parameters;
  if (!g.attributes.normal || (q && q.radialSegments && (q.thetaLength || Math.PI * 2) / q.radialSegments > 1.1 && !q.tube)) crease(g);   // three to five sides: a prism or a pyramid, not something round
  _m4.compose(_v.set(p[0], p[1], p[2]), _q.setFromEuler(_e.set(r[0], r[1], r[2])), _s3.set(s[0], s[1], s[2])); g.applyMatrix4(_m4);
  Object.keys(g.attributes).forEach(k => { if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); });
  const n = g.attributes.position.count, col = new Float32Array(n * 3); _c.set(color).convertSRGBToLinear();
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  // a shape turned inside out (the hollow of a dish) is lit from its inside
  const a = g.attributes.position.array, m = g.attributes.normal.array;
  for (let i = 0; i < a.length; i += 9) {
    const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2], vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = a[i + 8] - a[i + 2];
    if ((uy * vz - uz * vy) * (m[i] + m[i + 3] + m[i + 6]) + (uz * vx - ux * vz) * (m[i + 1] + m[i + 4] + m[i + 7]) + (ux * vy - uy * vx) * (m[i + 2] + m[i + 5] + m[i + 8]) < 0) for (let k = i; k < i + 9; k++) m[k] = -m[k];
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
function merge(parts) {
  const total = parts.reduce((t, g) => t + g.attributes.position.count, 0), out = new THREE.BufferGeometry(), to = ['position', 'normal', 'color'].map(k => { const a = new Float32Array(total * 3); out.setAttribute(k, new THREE.BufferAttribute(a, 3)); return [k, a]; });
  let o = 0; parts.forEach(g => { if (!g.attributes.normal) crease(g); to.forEach(([k, a]) => a.set(g.attributes[k].array, o * 3)); o += g.attributes.position.count; g.dispose(); });
  out.computeBoundingSphere(); return out;
}
// how round a detailed cylinder or cone of this radius is
const hdSeg = r => LITE ? (r < .03 ? 6 : r < .12 ? 10 : r < .5 ? 14 : 22) : r < .03 ? 8 : r < .045 ? 12 : r < .12 ? 20 : r < .5 ? 26 : 40;
// a cylinder (or a cut-off cone) with a softly rounded rim, normals and all
function drumGeo(rt, rb, h, seg) {
  const e = Math.min(.035, Math.max(rt, rb) * .16, h * .22), sl = (rb - rt) / h, L = Math.hypot(1, sl), s = [1 / L, sl / L], pos = [], nor = [], q = .29 * e;   // rings from the top down: [radius, height, normal out, normal up]
  const t = Math.max(0, rt - e), b = Math.max(0, rb - e), y = h / 2, R = [[0, y, 0, 1], [t, y, 0, 1], [Math.max(0, rt - q), y - q, .707, .707], [rt + sl * e, y - e, ...s], [rb - sl * e, e - y, ...s], [Math.max(0, rb - q), q - y, .707, -.707], [b, -y, 0, -1], [0, -y, 0, -1]];
  for (let k = 0; k < R.length - 1; k++) { const A = R[k], C = R[k + 1]; for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2, put = ([r, yy, o, u], a) => { const c = Math.cos(a), n = Math.sin(a); pos.push(c * r, yy, n * r); nor.push(c * o, u, n * o); };
    if (A[0] > 0) { put(A, a0); put(A, a1); put(C, a1); } if (C[0] > 0) { put(A, a0); put(C, a1); put(C, a0); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
// helpers: positions are part centres, sizes are full extents
const Bx = (w, h, d, x, y, z, c, ry = 0, rx = 0, rz = 0) => part(PRIM.box, c, [x, y, z], [rx, ry, rz], [w, h, d]);
const Co = (r, h, x, y, z, c, seg = 6, ry = 0) => part(coneGeo(HD && (seg > 4 || r < .1) ? hdSeg(r) : seg), c, [x, y, z], [0, ry, 0], [r, h, r]);
const Sp = (rx, ry, rz, x, y, z, c, low = false) => part(low ? rockGeo() : HD ? ico(LITE ? 4 : 7) : PRIM.sph, c, [x, y, z], [0, 0, 0], [rx, ry, rz]);
// a lumpy stone, near enough a unit ball
const ROCKG = {};
function rockGeo() {
  if (ROCKG[HD]) return ROCKG[HD]; const g = new THREE.IcosahedronGeometry(1, HD ? LITE ? 4 : 7 : 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const {x, y, z} = _v; _v.multiplyScalar(Math.min(1, .94 + .1 * Math.sin(3.1 * x + 1.3 * z + 1) + .07 * Math.sin(5.3 * y - 2.7 * x + 2) + .05 * Math.sin(7.1 * z + 4.3 * y)) * (1 - .05 * Math.abs(Math.sin(9 * x + 7 * y - 8 * z)))); p.setXYZ(i, _v.x, _v.y, _v.z); }
  g.deleteAttribute('normal'); return ROCKG[HD] = crease(g, HD ? .9 : .7);
}

/* rounded, bevelled boxes (the city look): soft corners that catch the light. Light graphics keep plain boxes for what is far away */
const RBG = {};
function rboxGeo(w, h, d, r) {
  const plain = LITE && !HD, bs = plain ? 0 : Math.min(.06, h / 5, r * .7, w * .4, d * .4), bv = bs / .8, big = Math.max(w, h, d), steps = !HD || big < .12 ? 1 : LITE || big < .6 ? 2 : 3;
  r = Math.max(.001, Math.min(r, w / 2 - bs - .002, d / 2 - bs - .002));
  const key = [w, h, d, r].map(v => v.toFixed(3)).join() + HD;
  if (RBG[key]) return RBG[key];
  if (plain) return RBG[key] = new THREE.BoxGeometry(w, h, d);
  const W0 = w - 2 * bs, D0 = d - 2 * bs, s = new THREE.Shape(), x = -W0 / 2 + r, y = -D0 / 2 + r, W = W0 - 2 * r, D = D0 - 2 * r;
  s.moveTo(x, y - r); s.lineTo(x + W, y - r); s.quadraticCurveTo(x + W + r, y - r, x + W + r, y); s.lineTo(x + W + r, y + D); s.quadraticCurveTo(x + W + r, y + D + r, x + W, y + D + r); s.lineTo(x, y + D + r); s.quadraticCurveTo(x - r, y + D + r, x - r, y + D); s.lineTo(x - r, y); s.quadraticCurveTo(x - r, y - r, x, y - r);
  const g = new THREE.ExtrudeGeometry(s, {depth: Math.max(.001, h - 2 * bv), bevelEnabled: bs > 0, bevelThickness: bv, bevelSize: bs, bevelSegments: steps, curveSegments: steps + 1});
  g.rotateX(-Math.PI / 2); g.center(); return RBG[key] = crease(g, .6);
}
// tiny parts are not worth the bevel: they stay plain boxes (keeps thousands of small things cheap to draw)
const Rb = (w, h, d, x, y, z, c, r = .06, ry = 0, rx = 0, rz = 0) => Math.max(w, h, d) < (HD ? .04 : .3) || HD && Math.min(w, h, d) < .015 ? part(PRIM.box, c, [x, y, z], [rx, ry, rz], [w, h, d]) : part(rboxGeo(w, h, d, r), c, [x, y, z], [rx, ry, rz], [1, 1, 1]);
// a gable roof: a bevelled triangular prism, ridge along x
const GBG = {};
function gableGeo(w, h, d) {
  const key = [w, h, d].join() + HD; if (GBG[key]) return GBG[key];
  const s = new THREE.Shape(); s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, h); s.lineTo(-d / 2, 0);
  const b = LITE && !HD ? 0 : .05, g = new THREE.ExtrudeGeometry(s, {depth: w - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: HD ? 3 : 1});
  g.translate(0, 0, -(w - 2 * b) / 2); g.rotateY(Math.PI / 2); return GBG[key] = crease(g);
}
const Gb = (w, h, d, x, y, z, c, ry = 0) => part(gableGeo(w, h, d), c, [x, y, z], [0, ry, 0], [1, 1, 1]);
const Cyl = (r, h, x, y, z, c, seg = 12, rx = 0, rz = 0, rb = r) => { const m = Math.max(r, rb), rim = HD && m >= .05 && h >= .02, g = rim ? drumGeo(r, rb, h, hdSeg(m)) : new THREE.CylinderGeometry(r, rb, 1, HD ? hdSeg(m) : LITE || m < .065 ? Math.min(seg, 6) : m < .12 ? Math.min(seg, 8) : seg), p = part(g, c, [x, y, z], [rx, 0, rz], [1, rim ? 1 : h, 1]); g.dispose(); return p; };
const SPH = ico(2);
const Ball = (rx, ry, rz, x, y, z, c) => { const m = Math.max(rx, ry, rz); return part(HD ? ico(LITE ? (m < .03 ? 1 : m < .3 ? 2 : 4) : m < .02 ? 1 : m < .06 ? 2 : m < .3 ? 4 : 6) : LITE || m < .3 ? PRIM.ico : m < .45 ? PRIM.sph : SPH, c, [x, y, z], [0, 0, 0], [rx, ry, rz]); };
// the detailed version of a kind (made once, on first use)
function hiOf(k) { if (!k.hi) { const was = HD; HD = true; try { k.hi = merge((k._parts || k.build)()); } finally { HD = was; } } return k.hi; }
const geoOf = k => HD ? hiOf(k) : k.geo;                 // a model used as a part of another one

/* ---------------- what the city is made of ----------------
   s: footprint radius (swallow test + collision), h: height, cat: group name for the results screen.
   Models face +z (doors, shop fronts) and vehicles drive towards +x */
const P = {pink: '#b8431a', deep: '#7a2f10', white: '#f8f1e2', cream: '#f4e5d7', ink: '#3b2316', grey: '#ae9780', dark: '#705c48', leaf: '#869f63', leaf2: '#95af71', leafD: '#6a804c', trunk: '#805a38', wood: '#c28653', glass: '#86a8a0', glassD: '#6b8a84', sand: '#ebdab2', orange: '#e88f41', yellow: '#e6b237', cyan: '#459e9b', blue: '#55aac6', red: '#e36338', skin: '#eebd93', skin2: '#c28957', hair: '#362c22', tire: '#312c2d', glow: '#f0d189', tail: '#eb815e', podium: '#e6d5c7', lot: '#e0cab7'};
const ROOFS = ['#9a4a22', '#b8431a', '#6b4a35', '#4f5d2a', '#8a3a1e', '#7a5a3a'];   // 70s: rust, brown and olive shingles
function kind(id, label, cat, s, h, build) { KINDS[id] = {id, label, cat, s, h, geo: merge(build()), _parts: build}; }

// small things
kind('cup', 'Bubble tea', 'snacks', .08, .26, () => [Cyl(.055, .16, 0, .08, 0, '#edcfb4', 10, 0, 0, .045), Cyl(.05, .035, 0, .025, 0, '#543d28', 10), Cyl(.064, .03, 0, .175, 0, P.white, 10), Cyl(.012, .14, .02, .24, 0, P.pink, 6, 0, .25)]);
kind('cone', 'Traffic cone', 'clutter', .1, .26, () => [Rb(.2, .035, .2, 0, .018, 0, P.orange, .03), Co(.085, .22, 0, .14, 0, P.orange, 10), Cyl(.058, .04, 0, .13, 0, P.white, 10, 0, 0, .066)]);
kind('coin', 'Coin', 'clutter', .1, .2, () => [Cyl(.095, .035, 0, .1, 0, P.pink, 16, Math.PI / 2), Cyl(.07, .04, 0, .1, 0, '#f4dbd7', 16, Math.PI / 2), Rb(.05, .05, .044, 0, .1, 0, P.white, .015)]);
kind('flowerP', 'Flower pot', 'plants', .1, .26, () => [Cyl(.075, .1, 0, .05, 0, '#d2843f', 8, 0, 0, .055), Ball(.075, .06, .075, 0, .14, 0, P.leaf), Ball(.035, .035, .035, .03, .2, .02, P.pink), Ball(.03, .03, .03, -.04, .19, -.02, P.yellow)]);
kind('flowerY', 'Flower patch', 'plants', .1, .22, () => [Ball(.09, .07, .09, 0, .06, 0, P.leaf2), Ball(.035, .035, .035, .03, .13, .02, P.yellow), Ball(.03, .03, .03, -.04, .12, -.03, P.white), Ball(.03, .03, .03, 0, .12, .05, '#ef8d7e'), Ball(.028, .028, .028, -.05, .11, .04, '#dba0af')]);
kind('banhmi', 'Banh mi', 'snacks', .12, .1, () => [Ball(.13, .05, .055, 0, .05, 0, '#e4a369'), Rb(.16, .02, .03, 0, .09, 0, '#bc7538', .01), Ball(.09, .015, .04, 0, .075, .035, '#95af71')]);
kind('can', 'Soda can', 'snacks', .07, .12, () => [Cyl(.035, .1, 0, .05, 0, P.red, 12), Cyl(.036, .02, 0, .06, 0, P.white, 12), Cyl(.032, .012, 0, .105, 0, '#dcd2c8', 12)]);
kind('duck', 'Rubber duck', 'clutter', .08, .14, () => [Ball(.07, .055, .055, 0, .055, 0, P.yellow), Ball(.042, .042, .042, .04, .12, 0, P.yellow), Rb(.045, .018, .035, .085, .115, 0, P.orange, .008), Ball(.008, .008, .008, .07, .135, .025, P.ink), Ball(.008, .008, .008, .07, .135, -.025, P.ink)]);
kind('hydrant', 'Fire hydrant', 'clutter', .1, .3, () => [Rb(.16, .035, .16, 0, .018, 0, '#bc5735', .03), Cyl(.06, .2, 0, .13, 0, P.red, 12, 0, 0, .068), Ball(.064, .05, .064, 0, .23, 0, P.red), Cyl(.025, .16, 0, .15, 0, '#bc5735', 8, 0, Math.PI / 2), Cyl(.02, .03, 0, .28, 0, '#bc5735', 8)]);
kind('bin', 'Trash can', 'clutter', .15, .34, () => [Rb(.24, .28, .24, 0, .14, 0, '#739346', .05), Rb(.27, .05, .27, 0, .3, 0, '#577132', .05), Rb(.08, .025, .04, 0, .34, 0, '#577132', .01), Rb(.12, .06, .01, 0, .18, .125, P.white, .02)]);
kind('mailbox', 'Mailbox', 'clutter', .12, .5, () => [Cyl(.025, .3, 0, .15, 0, P.dark, 8), Rb(.16, .14, .22, 0, .37, 0, P.blue, .04), Rb(.165, .02, .1, 0, .35, .06, P.white, .008), Rb(.17, .03, .23, 0, .45, 0, '#4992aa', .03)]);
kind('lamp', 'Lamp post', 'clutter', .12, 1.4, () => [Rb(.12, .06, .12, 0, .03, 0, P.grey, .02), Cyl(.03, 1.3, 0, .68, 0, P.grey, 8, 0, 0, .042), Rb(.34, .06, .12, .12, 1.32, 0, P.grey, .03), Rb(.2, .02, .08, .17, 1.285, 0, '#f6e1b2', .01)]);
kind('tlight', 'Traffic light', 'clutter', .12, 1.3, () => [Rb(.12, .06, .12, 0, .03, 0, P.grey, .02), Cyl(.03, 1.05, 0, .55, 0, P.grey, 8), Rb(.14, .38, .14, 0, 1.15, 0, P.tire, .04), Ball(.04, .04, .02, 0, 1.27, .07, '#ec8867'), Ball(.04, .04, .02, 0, 1.15, .07, '#e6b237'), Ball(.04, .04, .02, 0, 1.03, .07, '#8db751')]);
kind('cat', 'Cat', 'pets', .14, .26, () => [Ball(.12, .085, .08, 0, .1, 0, '#e68835'), Ball(.07, .065, .065, .11, .19, 0, '#e68835'), Co(.025, .05, .12, .26, .03, '#e68835', 4), Co(.025, .05, .12, .26, -.03, '#e68835', 4), Cyl(.016, .16, -.15, .16, 0, '#e68835', 6, 0, .55), Ball(.01, .01, .01, .17, .2, .025, P.ink), Ball(.01, .01, .01, .17, .2, -.025, P.ink)]);
kind('dog', 'Dog', 'pets', .18, .34, () => [Ball(.15, .1, .09, 0, .17, 0, P.white), Ball(.08, .075, .075, .15, .27, 0, P.white), Ball(.03, .05, .02, .15, .26, .07, '#c28957'), Ball(.03, .05, .02, .15, .26, -.07, '#c28957'), Cyl(.03, .1, .1, .05, .05, P.white, 6), Cyl(.03, .1, -.1, .05, .05, P.white, 6), Cyl(.03, .1, .1, .05, -.05, P.white, 6), Cyl(.03, .1, -.1, .05, -.05, P.white, 6), Ball(.025, .025, .025, .23, .27, 0, P.ink), Cyl(.015, .1, -.16, .22, 0, P.white, 6, 0, .7)]);
const personKit = (shirt, skin, hair, pants = P.dark) => () => [Cyl(.035, .2, 0, .1, .045, pants, 8), Cyl(.035, .2, 0, .1, -.045, pants, 8), Rb(.06, .03, .05, .02, .015, .045, P.tire, .012), Rb(.06, .03, .05, .02, .015, -.045, P.tire, .012), Rb(.13, .21, .17, 0, .3, 0, shirt, .05), Ball(.07, .075, .07, 0, .47, 0, skin), Ball(.075, .045, .075, -.01, .52, 0, hair), Cyl(.025, .17, 0, .31, .1, shirt, 6, .25), Cyl(.025, .17, 0, .31, -.1, shirt, 6, -.25), Ball(.022, .022, .022, 0, .22, .12, skin), Ball(.022, .022, .022, 0, .22, -.12, skin)];
kind('personP', 'Pink shirt', 'passengers', .16, .56, personKit(P.pink, P.skin, P.hair));
kind('personB', 'Blue shirt', 'passengers', .16, .56, personKit('#52cdc9', P.skin2, P.hair, '#425358'));
kind('personY', 'Yellow shirt', 'passengers', .16, .56, personKit(P.yellow, P.skin, '#714b29', '#756166'));
// more people: a few everyday ones, and some meme-ish characters (all made up, nobody in particular)
const VOICE = {
  memeMilkTea: ["Don't spill my boba!", "It's fully loaded!"], memeTiktok: ["I'm filming a trend!", 'Make me go viral!'], memeSleepy: ['Five more minutes…', 'Zzz…'],
  memeShopping: ['Sold! Sold!', 'Free shipping for you!'], grandma: ['Slow down, dear!', "I'm off to the market!"],
  catQ: ['Meow… or no meow?', 'Open the box to find out!', 'Alive and… meow!'], klein: ['I have no inside!', 'Pour water in… where does it go?'], theseus: ['All new planks. Still me?', 'Mmm, new-wood smell!'], mobius: ['I only have one side!', 'Round and round, back again!'],
  memeUncle: ['Iced tea, kid?', 'Easy, mind the belly!'], memeDino: ['Raaawr!', 'Dinosaurs get scared too!'], memeBanana: ["I'm not ripe yet!", "Don't peel me!"],
  memeSelfie: ['Wait, one more photo!', 'This is my good side!'], memeGym: ['These arms fear nothing!', 'Let me lift that!'], memeDeadline: ['The deadline is here!', "Boss, it's done!"], memeDab: ['Time to dab!', 'Smooth dodge, huh?'],
  dog: ['Woof woof!'], dogBlack: ['Woof woof!', 'Grr…'], dogSpot: ['Woof!'], dogCorgi: ['Woof woof!', "Short legs, can't run!"], cat: ['Meow~', 'Mrow!'], catBlack: ['Meow~'], catGrey: ['Mrow!'],
  chicken: ['Cock-a-doodle-doo!', 'Cluck cluck!'], chick: ['Cheep cheep!'], pigeon: ['Coo coo~'], rabbit: ['Bunny on the run!'], pig: ['Oink oink!'], goat: ['Beee~'], cow: ['Moo~'], buffalo: ['Mmmuh~', 'Buffaloes take it slow!']
};
const legs4 = (L, W, h, r, c, y0 = 0) => [[L, W], [L, -W], [-L, W], [-L, -W]].map(([x, z]) => Cyl(r, h, x, y0 + h / 2, z, c, 6));   // four legs for animals
const facing = (x, y, z, r, c) => Cyl(.002, r * 2.2, x, y, z, c, 6, 0, -Math.PI / 2, r);   // a little cone pointing forward (+x): snouts, beaks
kind('personG', 'Green shirt', 'passengers', .16, .56, personKit('#739346', P.skin, P.hair, '#425358'));
kind('personR', 'Red shirt', 'passengers', .16, .56, personKit(P.red, P.skin2, '#3b2316', '#705c48'));
kind('personNon', 'Lady in a leaf hat', 'passengers', .16, .62, () => [...personKit(P.white, P.skin, P.hair, '#edcfb4')(), Co(.14, .1, 0, .575, 0, '#ebdab2', 12), Cyl(.003, .1, .05, .5, 0, '#c28957', 4, 0, .5)]);
kind('personOld', 'Grandpa exercising', 'passengers', .16, .56, () => [...personKit('#f8f1e2', '#e3b68d', '#dcd2c8', '#805a38')(), Rb(.1, .008, .016, .07, .5, 0, P.ink, .004)]);
kind('memeUncle', 'Beer-belly uncle', 'memes', .18, .56, () => [
  Cyl(.034, .18, 0, .09, .05, P.skin, 8), Cyl(.034, .18, 0, .09, -.05, P.skin, 8), Rb(.075, .02, .06, .02, .01, .05, '#55aac6', .008), Rb(.075, .02, .06, .02, .01, -.05, '#55aac6', .008),
  Rb(.15, .09, .19, 0, .22, 0, '#5693a8', .03), Ball(.13, .13, .13, .03, .32, 0, P.white), Ball(.06, .05, .09, .12, .29, 0, P.skin),
  Cyl(.03, .17, 0, .33, .13, P.skin, 6, .3), Cyl(.03, .17, 0, .33, -.13, P.skin, 6, -.3), Cyl(.022, .07, .03, .23, .16, '#e6b237', 8),
  Ball(.072, .075, .072, 0, .5, 0, P.skin), Ball(.075, .03, .075, -.015, .495, 0, '#362b21'), Rb(.016, .012, .07, .07, .475, 0, '#362b21', .004)]);
kind('memeDino', 'Dinosaur costume', 'memes', .2, .66, () => [
  Cyl(.05, .14, 0, .07, .065, '#85a459', 8), Cyl(.05, .14, 0, .07, -.065, '#85a459', 8), Ball(.13, .17, .12, 0, .3, 0, '#85a459'), Ball(.07, .13, .09, .07, .29, 0, '#e4e7a0'),
  Cyl(.07, .26, -.18, .2, 0, '#85a459', 8, 0, 1.15, .015), Cyl(.016, .07, .12, .37, .07, '#85a459', 6, 0, -1.2), Cyl(.016, .07, .12, .37, -.07, '#85a459', 6, 0, -1.2),
  Ball(.13, .085, .09, .08, .54, 0, '#85a459'), Rb(.1, .014, .14, .15, .5, 0, P.white, .005), Ball(.024, .024, .024, .1, .6, .055, P.white), Ball(.024, .024, .024, .1, .6, -.055, P.white),
  Ball(.012, .012, .012, .12, .605, .058, P.ink), Ball(.012, .012, .012, .12, .605, -.058, P.ink), ...[-.06, 0, .06].map(x => Co(.025, .05, x - .03, .64, 0, '#637d40', 4))]);
kind('memeBanana', 'Banana costume', 'memes', .16, .66, () => [
  Cyl(.03, .14, 0, .07, .045, P.dark, 8), Cyl(.03, .14, 0, .07, -.045, P.dark, 8), Ball(.1, .15, .1, 0, .24, 0, '#eabd54'), Ball(.092, .14, .092, .025, .39, 0, '#eabd54'), Ball(.065, .09, .065, .055, .53, 0, '#eabd54'),
  Cyl(.016, .07, .08, .63, 0, '#714b29', 6, 0, -.5), Ball(.02, .06, .055, .105, .4, 0, P.skin), Ball(.008, .008, .008, .122, .415, .022, P.ink), Ball(.008, .008, .008, .122, .415, -.022, P.ink),
  Cyl(.022, .15, .01, .33, .1, '#eabd54', 6, .5), Cyl(.022, .15, .01, .33, -.1, '#eabd54', 6, -.5), Ball(.03, .06, .03, -.02, .16, 0, '#cf9b22')]);
kind('memeSelfie', 'Selfie addict', 'memes', .16, .7, () => [...personKit('#ef8d7e', P.skin, '#3b2316', P.white)(), Rb(.02, .026, .13, .068, .48, 0, P.ink, .006),
  Cyl(.008, .34, .06, .44, .2, P.grey, 6, -.45), Rb(.012, .08, .045, .09, .6, .27, P.ink, .005)]);
kind('memeGym', 'Gym bro', 'memes', .19, .58, () => [Cyl(.04, .2, 0, .1, .05, '#425358', 8), Cyl(.04, .2, 0, .1, -.05, '#425358', 8), Rb(.06, .03, .05, .02, .015, .05, P.white, .012), Rb(.06, .03, .05, .02, .015, -.05, P.white, .012),
  Rb(.15, .22, .26, 0, .32, 0, P.ink, .06), Ball(.06, .045, .08, .07, .38, 0, P.skin2), Ball(.055, .1, .055, 0, .33, .17, P.skin2), Ball(.055, .1, .055, 0, .33, -.17, P.skin2), Ball(.05, .05, .05, 0, .46, .15, P.skin2), Ball(.05, .05, .05, 0, .46, -.15, P.skin2),
  Cyl(.025, .08, .03, .22, .19, '#e88f41', 8), Ball(.068, .07, .068, 0, .52, 0, P.skin2), Ball(.07, .03, .07, -.01, .57, 0, P.ink)]);
kind('memeDeadline', 'Office worker on a deadline', 'memes', .17, .56, () => [...personKit(P.white, P.skin, P.hair, '#425358')(), Rb(.012, .13, .03, .068, .32, 0, P.red, .004),
  Rb(.16, .012, .12, .12, .28, 0, '#ae9780', .004), Rb(.012, .1, .12, .065, .33, 0, '#459e9b', .004), Ball(.012, .02, .012, .06, .52, .065, '#aed7e4')]);
kind('memeDab', 'Dabbing kid', 'memes', .17, .6, () => [Cyl(.035, .2, 0, .1, .045, P.dark, 8), Cyl(.035, .2, 0, .1, -.045, P.dark, 8), Rb(.06, .03, .05, .02, .015, .045, P.tire, .012), Rb(.06, .03, .05, .02, .015, -.045, P.tire, .012),
  Rb(.13, .21, .17, 0, .3, 0, '#dba0af', .05), Ball(.07, .075, .07, .02, .45, .03, P.skin), Ball(.075, .045, .075, .01, .5, .03, P.hair), Rb(.012, .04, .08, .09, .47, .03, '#ec8867', .006),
  Cyl(.025, .22, .02, .5, .19, '#dba0af', 6, -.95), Cyl(.025, .16, .06, .44, .05, '#dba0af', 6, -1.45), Ball(.022, .022, .022, .03, .58, .27, P.skin)]);

// women: a shared kit (skirt or trousers, long hair, ponytail or bun), then a few everyday looks and some meme-ish ones of our own
const girlKit = ({top, skirt = null, pants = '#425358', skin = P.skin, hair = P.hair, style = 'long', shoes = P.tire}) => [
  ...(skirt ? [Cyl(.028, .19, 0, .095, .04, skin, 8), Cyl(.028, .19, 0, .095, -.04, skin, 8), Cyl(.07, .13, 0, .245, 0, skirt, 10, 0, 0, .11)]
            : [Cyl(.032, .24, 0, .12, .042, pants, 8), Cyl(.032, .24, 0, .12, -.042, pants, 8)]),
  Rb(.055, .025, .045, .02, .012, .04, shoes, .01), Rb(.055, .025, .045, .02, .012, -.04, shoes, .01),
  Rb(.12, .17, .16, 0, .37, 0, top, .05), Cyl(.022, .16, 0, .34, .095, top, 6, .22), Cyl(.022, .16, 0, .34, -.095, top, 6, -.22), Ball(.02, .02, .02, 0, .255, .115, skin), Ball(.02, .02, .02, 0, .255, -.115, skin),
  Ball(.066, .07, .066, 0, .51, 0, skin), Ball(.07, .045, .07, -.012, .553, 0, hair), Rb(.02, .028, .12, .052, .556, 0, hair, .01),
  ...(style === 'long' ? [Rb(.05, .2, .13, -.05, .45, 0, hair, .04)] : style === 'pony' ? [Ball(.035, .035, .035, -.075, .54, 0, hair), Cyl(.025, .14, -.09, .46, 0, hair, 6, 0, .25)]
    : style === 'bun' ? [Ball(.042, .042, .042, -.02, .61, 0, hair)] : style === 'twin' ? [Ball(.036, .036, .036, -.01, .6, .055, hair), Ball(.036, .036, .036, -.01, .6, -.055, hair)] : [])];
kind('girlY', 'Yellow dress', 'passengers', .16, .6, () => girlKit({top: P.white, skirt: P.yellow, style: 'long', shoes: P.white}));
kind('girlB', 'Ponytail jogger', 'passengers', .16, .6, () => girlKit({top: '#52cdc9', pants: '#425358', hair: '#714b29', style: 'pony'}));
kind('girlAoDai', 'White ao dai', 'passengers', .16, .6, () => [...girlKit({top: P.white, pants: P.white, style: 'long', shoes: '#c28653'}), Rb(.13, .14, .16, 0, .25, 0, P.white, .04),
  Rb(.012, .2, .13, .062, .13, 0, P.white, .006), Rb(.012, .2, .13, -.062, .13, 0, P.white, .006)]);
kind('grandma', 'Grandma off to market', 'passengers', .17, .56, () => [...girlKit({top: '#9b757f', pants: '#3f3638', skin: '#e3b68d', hair: '#dcd2c8', style: 'bun'}),
  Cyl(.05, .07, .02, .23, .16, '#c28653', 8), Cyl(.004, .08, .02, .29, .16, '#805a38', 4, 0, 0), Ball(.025, .02, .02, .03, .27, .16, P.leaf)]);
kind('memeMilkTea', 'Bubble tea fan', 'memes', .17, .62, () => [...girlKit({top: '#e2b13e', pants: '#5a7882', hair: '#714b29', style: 'bun', shoes: P.white}), Ball(.06, .05, .05, -.07, .46, 0, '#d1a131'),
  Cyl(.055, .19, .05, .3, .17, '#edcfb4', 10, 0, 0, .043), ...[[.07, .23, .17], [.04, .24, .2], [.05, .23, .14]].map(([x, y, z]) => Ball(.015, .015, .015, x, y, z, '#45311f')), Cyl(.06, .025, .05, .4, .17, P.white, 10), Cyl(.01, .12, .06, .47, .17, P.pink, 6, 0, .2)]);
kind('memeTiktok', 'TikTok dancer', 'memes', .2, .66, () => [...girlKit({top: '#dba0af', skirt: P.white, hair: P.ink, style: 'twin', shoes: '#dba0af'}).filter((p, i) => i < 6 || i > 9),
  Cyl(.022, .17, .01, .5, .12, '#dba0af', 6, -.5), Cyl(.022, .17, .01, .5, -.12, '#dba0af', 6, .5), Ball(.02, .02, .02, .01, .58, .16, P.skin), Ball(.02, .02, .02, .01, .58, -.16, P.skin),
  Cyl(.008, .5, .32, .25, 0, P.grey, 6), ...Array.from({length: 10}, (_, k) => Ball(.012, .012, .012, .32, .56 + Math.sin(k * .628) * .08, Math.cos(k * .628) * .08, '#f6e3b5')), Rb(.008, .07, .04, .32, .56, 0, P.ink, .004)]);
kind('memeSleepy', 'Sleepyhead with a pillow', 'memes', .17, .6, () => [...girlKit({top: '#aed7e4', pants: '#aed7e4', hair: '#533d29', style: 'long', shoes: '#f4dbd7'}), Rb(.08, .13, .17, .09, .35, 0, P.white, .05),
  ...[[.03, .4, .08], [-.03, .33, -.06], [.02, .2, .06]].map(([x, y, z]) => Ball(.012, .012, .012, .062 + x * 0, y, z, P.white)), Rb(.012, .03, .14, .062, .54, 0, '#dba0af', .01), Rb(.004, .006, .03, .066, .505, .025, P.ink), Rb(.004, .006, .03, .066, .505, -.025, P.ink)]);
kind('memeShopping', 'Live-stream seller', 'memes', .19, .6, () => [...girlKit({top: P.red, skirt: P.red, hair: '#3b2316', style: 'long', shoes: P.ink}), Rb(.03, .018, .13, .03, .585, 0, P.ink, .006),
  ...[[.02, .19, .17, P.pink], [-.04, .17, .19, P.yellow], [.03, .18, -.17, '#52cdc9']].map(([x, y, z, c]) => Rb(.09, .1, .03, x, y, z, c, .01)), Rb(.012, .06, .035, .09, .36, -.12, P.ink, .004)]);
// Schrödinger's cat: a sealed box with a hazard label, and a cat peeking out that is half alive (orange, open eyes) and half not (pale, X eyes)
kind('catQ', "Schrödinger's cat", 'memes', .16, .34, () => [Rb(.26, .2, .24, 0, .1, 0, '#c28653', .012), Rb(.28, .03, .26, 0, .215, 0, '#9c6c43', .01), Rb(.006, .2, .03, .131, .1, 0, '#9c6c43', .003),
  Rb(.006, .12, .12, .133, .1, .05, '#e6b237', .006), Ball(.013, .013, .004, .137, .1, .05, P.ink), ...[0, 2.09, 4.19].map(a => Ball(.019, .019, .004, .137, .1 + Math.sin(a) * .031, .05 + Math.cos(a) * .031, P.ink)),
  Rb(.006, .06, .02, .133, .115, -.07, P.ink, .003), Ball(.013, .013, .004, .137, .066, -.07, P.ink),
  Ball(.075, .075, .045, .03, .29, .037, '#e68835'), Ball(.075, .075, .045, .03, .29, -.037, '#c6dbe2'), Co(.03, .06, .03, .375, .05, '#e68835', 4), Co(.03, .06, .03, .375, -.05, '#c6dbe2', 4),
  Ball(.014, .016, .01, .095, .3, .034, P.ink), Rb(.005, .038, .008, .1, .3, -.034, '#705c48', .002, 0, .8), Rb(.005, .038, .008, .1, .3, -.034, '#705c48', .002, 0, -.8),
  Ball(.024, .016, .03, .1, .232, .06, '#e68835'), Ball(.024, .016, .03, .1, .232, -.06, '#c6dbe2')]);
// pets and animals (they face +x and wander round their patch)
const dogKit = (c, ear, extra = () => []) => () => [Ball(.15, .1, .09, 0, .17, 0, c), Ball(.08, .075, .075, .15, .27, 0, c), Ball(.03, .05, .02, .15, .26, .07, ear), Ball(.03, .05, .02, .15, .26, -.07, ear),
  ...legs4(.1, .05, .1, .03, c), Ball(.025, .025, .025, .23, .27, 0, P.ink), Cyl(.015, .1, -.16, .22, 0, c, 6, 0, .7), ...extra()];
kind('dogBlack', 'Black dog', 'pets', .18, .34, dogKit('#3b2316', '#3b2316', () => [Ball(.012, .008, .012, .2, .31, .03, '#ce701d'), Ball(.012, .008, .012, .2, .31, -.03, '#ce701d')]));
kind('dogSpot', 'Spotted dog', 'pets', .18, .34, dogKit(P.white, P.ink, () => [[.04, .25, .05], [-.06, .24, -.04], [-.02, .2, .085], [.08, .14, -.08]].map(([x, y, z]) => Ball(.03, .025, .025, x, y, z, P.ink))));
kind('dogCorgi', 'Corgi', 'pets', .17, .3, () => [Ball(.17, .085, .09, 0, .13, 0, '#d67724'), Ball(.08, .06, .075, .06, .1, 0, P.white), Ball(.075, .07, .07, .17, .21, 0, '#d67724'), Ball(.045, .035, .04, .22, .18, 0, P.white),
  Co(.035, .08, .15, .3, .045, '#d67724', 4), Co(.035, .08, .15, .3, -.045, '#d67724', 4), ...legs4(.1, .05, .06, .028, P.white), Ball(.02, .02, .02, .26, .2, 0, P.ink), Ball(.035, .035, .035, -.17, .16, 0, '#d67724')]);
const catKit = (c, eye = P.ink, extra = () => []) => () => [Ball(.12, .085, .08, 0, .1, 0, c), Ball(.07, .065, .065, .11, .19, 0, c), Co(.025, .05, .12, .26, .03, c, 4), Co(.025, .05, .12, .26, -.03, c, 4),
  Cyl(.016, .16, -.15, .16, 0, c, 6, 0, .55), Ball(.012, .012, .01, .17, .2, .025, eye), Ball(.012, .012, .01, .17, .2, -.025, eye), ...extra()];
kind('catBlack', 'Black cat', 'pets', .14, .26, catKit('#3b2316', '#e6b237'));
kind('catGrey', 'Tabby cat', 'pets', .14, .26, catKit('#b5a08b', P.ink, () => [-.06, 0, .06].map(x => Rb(.026, .012, .13, x, .178, 0, '#846c54', .004))));
kind('catLoaf', 'Loaf cat', 'pets', .13, .2, () => [Ball(.13, .08, .1, 0, .08, 0, '#e68835'), Cyl(.017, .15, -.01, .045, .075, '#e68835', 6, 0, Math.PI / 2), Ball(.065, .06, .065, .1, .13, 0, '#e68835'), Co(.022, .045, .11, .2, .03, '#e68835', 4), Co(.022, .045, .11, .2, -.03, '#e68835', 4),
  Rb(.004, .004, .025, .16, .13, .025, P.ink), Rb(.004, .004, .025, .16, .13, -.025, P.ink)]);
kind('catBox', 'Cat in a box', 'pets', .15, .28, () => [Rb(.26, .16, .22, 0, .08, 0, '#c28653', .01), Rb(.26, .01, .22, 0, .161, 0, '#805a38', .004), Rb(.02, .07, .22, .13, .19, 0, '#d69f6e', .004, 0, 0, -.6), Rb(.02, .07, .22, -.13, .19, 0, '#d69f6e', .004, 0, 0, .6),
  Ball(.065, .06, .065, .02, .2, 0, '#b5a08b'), Co(.022, .045, .03, .27, .03, '#b5a08b', 4), Co(.022, .045, .03, .27, -.03, '#b5a08b', 4), Ball(.012, .012, .01, .08, .21, .025, P.ink), Ball(.012, .012, .01, .08, .21, -.025, P.ink)]);
kind('chick', 'Chick', 'animals', .045, .08, () => [Ball(.035, .032, .032, 0, .04, 0, '#eabd54'), Ball(.022, .022, .022, .025, .07, 0, '#eabd54'), facing(.05, .07, 0, .008, P.orange), Ball(.005, .005, .005, .04, .078, .012, P.ink), Ball(.005, .005, .005, .04, .078, -.012, P.ink)]);
kind('chicken', 'Rooster', 'animals', .08, .22, () => [Ball(.075, .06, .055, 0, .09, 0, '#b97030'), Ball(.04, .05, .04, .06, .15, 0, '#e2883a'), Rb(.04, .03, .008, .065, .2, 0, P.red, .004), Ball(.012, .018, .008, .085, .13, 0, P.red), facing(.1, .155, 0, .012, P.yellow),
  Co(.04, .1, -.07, .15, 0, '#44562b', 4), Co(.03, .08, -.08, .13, .02, '#3b2316', 4), Cyl(.008, .05, .01, .025, .025, P.yellow, 4), Cyl(.008, .05, .01, .025, -.025, P.yellow, 4)]);
kind('pigeon', 'Pigeon', 'animals', .06, .1, () => [Ball(.06, .04, .035, 0, .055, 0, '#b5a08b'), Ball(.028, .028, .028, .045, .09, 0, '#94795e'), Ball(.02, .012, .03, .04, .07, 0, '#88a066'), facing(.075, .09, 0, .007, P.ink), Co(.03, .05, -.06, .06, 0, '#94795e', 4)]);
kind('rabbit', 'Rabbit', 'animals', .08, .2, () => [Ball(.07, .055, .055, 0, .06, 0, P.white), Ball(.04, .04, .04, .06, .1, 0, P.white), Ball(.012, .055, .02, .05, .18, .02, P.white), Ball(.012, .055, .02, .05, .18, -.02, P.white), Ball(.008, .04, .012, .055, .18, .02, '#f4b1a6'),
  Ball(.008, .04, .012, .055, .18, -.02, '#f4b1a6'), Ball(.008, .008, .008, .095, .11, .018, P.ink), Ball(.008, .008, .008, .095, .11, -.018, P.ink), Ball(.02, .02, .02, -.07, .07, 0, P.white)]);
kind('pig', 'Piglet', 'animals', .16, .24, () => [Ball(.15, .1, .1, 0, .14, 0, '#f4b1a6'), Ball(.075, .07, .07, .14, .17, 0, '#f4b1a6'), Cyl(.035, .03, .22, .16, 0, '#f19a8d', 8, 0, -Math.PI / 2), Ball(.008, .012, .006, .236, .16, .014, '#bf6557'), Ball(.008, .012, .006, .236, .16, -.014, '#bf6557'),
  Co(.03, .05, .14, .25, .05, '#f19a8d', 4), Co(.03, .05, .14, .25, -.05, '#f19a8d', 4), Ball(.01, .01, .01, .19, .2, .035, P.ink), Ball(.01, .01, .01, .19, .2, -.035, P.ink), ...legs4(.08, .05, .07, .03, '#f19a8d'), Ball(.02, .02, .02, -.15, .17, 0, '#f19a8d')]);
kind('goat', 'Goat', 'animals', .2, .42, () => [Ball(.16, .1, .09, 0, .25, 0, P.white), Ball(.07, .065, .055, .17, .36, 0, P.white), Ball(.04, .03, .035, .23, .33, 0, '#ded1c6'), Ball(.015, .04, .015, .2, .28, 0, '#d1c4b9'),
  Cyl(.012, .09, .14, .44, .03, '#817456', 4, .5, .6), Cyl(.012, .09, .14, .44, -.03, '#817456', 4, -.5, .6), Ball(.035, .015, .03, .16, .37, .06, P.white), Ball(.035, .015, .03, .16, .37, -.06, P.white), Ball(.01, .01, .01, .215, .38, .03, P.ink), Ball(.01, .01, .01, .215, .38, -.03, P.ink),
  ...legs4(.1, .05, .17, .025, '#ded1c6'), Co(.025, .05, -.17, .3, 0, P.white, 4)]);
kind('cow', 'Dairy cow', 'animals', .36, .62, () => [Rb(.46, .22, .24, 0, .36, 0, P.white, .09), ...[[.08, .43, .12], [-.12, .35, .12], [-.05, .42, -.12], [.13, .32, -.12], [-.16, .45, 0]].map(([x, y, z]) => Rb(.12, .1, .01, x, y, z, P.ink, .02)),
  Rb(.15, .15, .15, .29, .48, 0, P.white, .05), Rb(.06, .08, .14, .37, .43, 0, '#f4b1a6', .03), Rb(.06, .04, .02, .28, .55, .09, P.ink, .01), Rb(.06, .04, .02, .28, .55, -.09, P.ink, .01), Cyl(.012, .06, .27, .58, .05, '#ebdab2', 4, .6), Cyl(.012, .06, .27, .58, -.05, '#ebdab2', 4, -.6),
  Ball(.012, .012, .012, .36, .52, .05, P.ink), Ball(.012, .012, .012, .36, .52, -.05, P.ink), ...legs4(.17, .085, .25, .035, P.white), Ball(.05, .03, .05, -.02, .23, 0, '#f4b1a6'), Cyl(.01, .22, -.24, .34, 0, P.white, 4)]);
kind('buffalo', 'Water buffalo', 'animals', .4, .62, () => [Rb(.5, .25, .27, 0, .37, 0, '#705c48', .1), Rb(.16, .16, .17, .31, .46, 0, '#705c48', .06), Rb(.06, .08, .13, .39, .41, 0, '#684d32', .03),
  Cyl(.022, .2, .29, .58, .14, '#ded1c6', 6, 1, 0, .036), Cyl(.022, .2, .29, .58, -.14, '#ded1c6', 6, -1, 0, .036), Cyl(.008, .12, .29, .692, .239, '#ded1c6', 6, .25, 0, .022), Cyl(.008, .12, .29, .692, -.239, '#ded1c6', 6, -.25, 0, .022),
  Ball(.014, .014, .014, .38, .5, .06, P.ink), Ball(.014, .014, .014, .38, .5, -.06, P.ink), ...legs4(.18, .09, .25, .04, '#684d32'), Cyl(.01, .22, -.27, .34, 0, '#684d32', 4)]);
kind('bench', 'Bench', 'clutter', .32, .4, () => [Rb(.62, .05, .2, 0, .2, 0, P.wood, .03), Rb(.62, .14, .04, 0, .33, -.08, P.wood, .02), Rb(.05, .2, .18, -.25, .1, 0, P.grey, .015), Rb(.05, .2, .18, .25, .1, 0, P.grey, .015)]);
const wheelP = (r, x, y, z, w = .05, hub = P.white) => [Cyl(r, w, x, y, z, P.tire, 12, Math.PI / 2), Cyl(r * .5, w + .01, x, y, z, hub, 10, Math.PI / 2)];
kind('bike', 'Bicycle', 'bikes', .26, .42, () => [...wheelP(.11, -.17, .11, 0, .025, '#dcd2c8'), ...wheelP(.11, .17, .11, 0, .025, '#dcd2c8'), Rb(.34, .03, .03, 0, .2, 0, '#459e9b', .01, 0, 0, .3), Rb(.26, .03, .03, -.02, .24, 0, '#459e9b', .01, 0, 0, -.5), Rb(.1, .03, .06, -.08, .33, 0, P.ink, .012), Rb(.03, .03, .16, .14, .34, 0, P.ink, .01)]);
const scooterKit = c => () => [...wheelP(.1, -.2, .1, 0, .06), ...wheelP(.1, .2, .1, 0, .06), Rb(.42, .13, .15, -.02, .2, 0, c, .05), Rb(.18, .06, .14, -.07, .3, 0, P.ink, .025), Rb(.06, .24, .08, .19, .3, 0, c, .025, 0, 0, -.25), Rb(.03, .03, .26, .22, .43, 0, P.ink, .01), Rb(.03, .04, .06, .235, .37, 0, '#f6e1b2', .01)];
kind('scooter', 'Scooter', 'bikes', .3, .45, scooterKit('#e36338'));
kind('scooterM', 'Delivery scooter', 'bikes', .3, .55, () => [...scooterKit(P.pink)(), Rb(.2, .17, .22, -.17, .43, 0, P.pink, .04), Rb(.21, .04, .23, -.17, .53, 0, P.white, .02)]);
// greenery: the city's three-tier pines, round trees with a couple of lumps
kind('bush', 'Bush', 'plants', .25, .36, () => [Ball(.25, .18, .22, 0, .16, 0, '#738856'), Ball(.15, .13, .15, .12, .22, .06, '#869f63'), Ball(.13, .11, .13, -.1, .2, -.06, '#738856')]);
const pineKit = c => () => [Cyl(.06, .3, 0, .15, 0, P.trunk, 7, 0, 0, .085), Co(.34, .5, 0, .48, 0, c, 7), Co(.27, .42, 0, .74, 0, c, 7, .45), Co(.18, .34, 0, .97, 0, c, 7, .9)];
kind('pine', 'Pine tree', 'plants', .3, 1.15, pineKit('#5d6b4b'));
kind('pine2', 'Pine tree', 'plants', .3, 1.15, pineKit('#738060'));
kind('tree', 'Tree', 'plants', .4, 1.15, () => [Cyl(.07, .45, 0, .22, 0, P.trunk, 8, 0, 0, .1), Ball(.4, .34, .4, 0, .72, 0, '#738559'), Ball(.26, .22, .26, .2, .9, .1, '#869f63'), Ball(.22, .2, .22, -.18, .86, -.12, '#788d5b')]);
// street food and shops
kind('cart', 'Street cart', 'shops', .42, .95, () => [...wheelP(.12, -.22, .12, .22, .04), ...wheelP(.12, -.22, .12, -.22, .04), Rb(.66, .36, .42, 0, .36, 0, P.white, .05), Rb(.68, .06, .44, 0, .57, 0, P.pink, .03), Rb(.4, .14, .03, 0, .4, .22, '#f4dbd7', .02), Cyl(.015, .32, .0, .74, 0, P.grey, 6), Co(.42, .16, 0, .95, 0, P.pink, 10), Ball(.04, .04, .04, 0, 1.04, 0, P.white)]);
kind('kiosk', 'Snack kiosk', 'shops', .55, 1.2, () => [Rb(1.1, .1, .95, 0, .05, 0, P.podium, .06), Rb(.95, .74, .82, 0, .46, -.02, P.white, .1), Rb(1.05, .1, .95, 0, .87, -.02, P.pink, .06), Rb(1.1, .1, .45, 0, .78, .4, P.pink, .04, 0, .35), Rb(.6, .3, .05, 0, .5, .4, P.glass, .03), Rb(.26, .22, .05, 0, .5, .42, P.yellow, .03), Rb(.5, .26, .06, 0, 1.06, -.1, P.white, .05), Rb(.38, .12, .065, 0, 1.06, -.1, P.pink, .03)]);
// vehicles: the city's car models, scaled up (body, glass cabin with a coloured roof slab, lights, wheels with hubs)
const K = 3.4;
const cabin = (m, x, y, L, Ht, Wd) => [Rb(L * K, Ht * K, Wd * K, x * K, y * K, 0, P.glass, .035 * K), Rb((L - .02) * K, .025 * K, (Wd - .012) * K, x * K, (y + Ht / 2 + .008) * K, 0, m, .012 * K)];
const lights = (front, back, y, wd = .06) => [wd, -wd].flatMap(z => [Rb(.012 * K, .025 * K, .035 * K, front * K, y * K, z * K, P.glow, .004 * K), Rb(.012 * K, .022 * K, .03 * K, back * K, y * K, z * K, P.tail, .004 * K)]);
const wheels4 = (xs, r = .05) => xs.flatMap(a => [.09, -.09].flatMap(b => wheelP(r * K, a * K, r * K, b * K, .03 * K)));
const CAR = {
  hatch: m => [Rb(.28 * K, .09 * K, .19 * K, 0, .085 * K, 0, m, .04 * K), ...cabin(m, -.03, .165, .16, .075, .17), ...lights(.141, -.141, .095), ...wheels4([-.085, .085])],
  sedan: m => [Rb(.36 * K, .08 * K, .19 * K, 0, .08 * K, 0, m, .035 * K), ...cabin(m, -.02, .155, .18, .07, .17), ...lights(.181, -.181, .09), ...wheels4([-.115, .115])],
  suv: m => [Rb(.33 * K, .13 * K, .2 * K, 0, .105 * K, 0, m, .045 * K), ...cabin(m, -.025, .2, .24, .065, .19), Rb(.2 * K, .012 * K, .012 * K, -.025 * K, .247 * K, .07 * K, P.tire, .004 * K), Rb(.2 * K, .012 * K, .012 * K, -.025 * K, .247 * K, -.07 * K, P.tire, .004 * K), ...lights(.166, -.166, .12), ...wheels4([-.1, .1], .055)],
  van: m => [Rb(.37 * K, .2 * K, .2 * K, -.005 * K, .13 * K, 0, m, .05 * K), Rb(.1 * K, .07 * K, .205 * K, .12 * K, .185 * K, 0, P.glass, .02 * K), Rb(.17 * K, .05 * K, .206 * K, -.06 * K, .19 * K, 0, P.glass, .01 * K), Rb(.3 * K, .02 * K, .17 * K, -.03 * K, .24 * K, 0, P.white, .01 * K), ...lights(.186, -.191, .1, .07), ...wheels4([-.12, .12], .055)],
  truck: m => [Rb(.13 * K, .1 * K, .2 * K, .15 * K, .08 * K, 0, m, .03 * K), ...cabin(m, .15, .16, .12, .065, .19), Rb(.28 * K, .2 * K, .21 * K, -.065 * K, .15 * K, 0, '#f3c59d', .025 * K), Rb(.27 * K, .025 * K, .2 * K, -.065 * K, .257 * K, 0, m, .01 * K), Rb(.2 * K, .05 * K, .005 * K, -.065 * K, .16 * K, .107 * K, P.pink, .01 * K), ...lights(.216, -.206, .09, .07), ...wheels4([-.16, -.05, .15], .055)],
  pickup: m => [Rb(.36 * K, .08 * K, .2 * K, 0, .075 * K, 0, m, .03 * K), ...cabin(m, .06, .155, .13, .075, .19), Rb(.16 * K, .01 * K, .17 * K, -.09 * K, .118 * K, 0, '#735537', .004 * K), ...[.093, -.093].map(z => Rb(.17 * K, .05 * K, .014 * K, -.09 * K, .14 * K, z * K, m, .005 * K)), Rb(.014 * K, .05 * K, .2 * K, -.172 * K, .14 * K, 0, m, .005 * K), Rb(.07 * K, .07 * K, .07 * K, -.07 * K, .158 * K, .03 * K, '#af7949', .01 * K), ...lights(.181, -.181, .085), ...wheels4([-.11, .11], .055)]
};
const CHROME = '#d9d4c4', STRIPE = '#f1e3c0';
const trim70 = (len, y, wd) => [[.5, 1], [-.5, -1]].map(([h]) => Rb(.014 * K, .02 * K, (wd + .02) * K, (h * len + Math.sign(h) * .006) * K, (y - .035) * K, 0, CHROME, .005 * K)).concat([Rb(len * .86 * K, .016 * K, (wd + .008) * K, 0, y * K, 0, STRIPE, .004 * K)]);
['hatch', 'sedan', 'suv'].forEach(k => { const f = CAR[k], d = {hatch: [.28, .085, .19], sedan: [.36, .08, .19], suv: [.33, .105, .2]}[k]; CAR[k] = m => [...f(m), ...trim70(d[0], d[1] + .01, d[2])]; });
kind('carR', 'Car', 'cars', .6, .7, () => CAR.hatch('#e36338'));
kind('carB', 'Car', 'cars', .65, .65, () => CAR.sedan('#2f8a86'));
kind('carW', 'Car', 'cars', .62, .85, () => CAR.suv('#e8d9b0'));
kind('carG', 'Car', 'cars', .6, .7, () => CAR.hatch('#739346'));
kind('taxi', 'Taxi', 'cars', .65, .85, () => [...CAR.sedan(P.pink), Rb(.22, .1, .14, -.07, .72, 0, P.white, .04), Rb(.16, .04, .145, -.07, .72, 0, P.pink, .015)]);
kind('van', 'Light truck', 'cars', .78, .95, () => CAR.truck('#e68835'));
kind('pickup', 'Pickup truck', 'cars', .65, .65, () => CAR.pickup('#e47e24'));
kind('minivan', 'Van', 'cars', .66, .85, () => CAR.van('#e8a317'));
kind('bus', 'Bus', 'buses', 1.35, 1.15, () => [Rb(2.5, .7, .8, 0, .5, 0, '#e6b237', .14), Rb(2.46, .3, .82, -.02, .7, 0, P.glass, .1), Rb(2.4, .08, .74, 0, .9, 0, P.white, .06), Rb(.06, .34, .6, 1.24, .66, 0, P.glass, .03), Rb(1.6, .06, .83, -.2, .42, 0, P.pink, .02), Rb(.5, .14, .4, -.5, .99, 0, P.white, .05), ...[.3, -.3].flatMap(z => [Rb(.04, .08, .1, 1.26, .3, z, P.glow, .02), Rb(.04, .08, .1, -1.26, .3, z, P.tail, .02)]), ...[.8, -.8].flatMap(x => [.4, -.4].flatMap(z => wheelP(.18, x, .18, z, .08)))]);
// homes: the city's chapter 2/3 house styles at street scale
const SCL = 2.9, sc = v => v * SCL;
const yard = () => Rb(sc(.86), .08, sc(.82), 0, .04, 0, P.lot, .12);
const winF = (w, h, x, y, z, ry = 0) => [Rb(w + .06, h + .06, .04, x, y, z, P.white, .02, ry), Rb(w, h, .05, x + (ry ? .012 : 0), y, z + (ry ? 0 : .012), P.glass, .02, ry)];
const gableHouse = (wall, roof, tall) => () => { const bh = sc(tall ? .58 : .42), W = sc(.58), D = sc(.52); return [yard(), Rb(W, bh, D, 0, bh / 2 + .08, -.1, wall, .1), Gb(W + .2, .75, D + .28, 0, bh + .08, -.1, roof), Rb(.24, .6, .24, .4, bh + .55, -.45, roof, .05), Rb(.03, .9, .03, -.3, bh + .75, -.1, '#cfc7b8', .01), Rb(.5, .03, .03, -.3, bh + 1.05, -.1, '#cfc7b8', .01), Rb(.4, .03, .03, -.3, bh + .88, -.1, '#cfc7b8', .01), Rb(.34, .58, .05, -.35, .37, D / 2 - .08, '#805a38', .04), ...winF(.36, .32, .35, bh * .55, D / 2 - .09), ...(tall ? winF(.36, .28, -.35, bh * .8, D / 2 - .09) : []), Rb(.5, .05, .3, -.35, .1, D / 2 + .08, P.podium, .03)]; };
kind('houseA', 'House', 'houses', 1.15, 2.1, gableHouse('#f8f1e2', ROOFS[0], false));
kind('houseB', 'Two-storey house', 'houses', 1.15, 2.6, gableHouse('#f4e5d7', ROOFS[3], true));
kind('houseC', 'House', 'houses', 1.15, 2.1, gableHouse('#f4dbd7', ROOFS[4], false));
kind('houseF', 'Garden house', 'houses', 1.2, 2.3, () => [yard(), Rb(sc(.52), sc(.36), sc(.46), sc(-.08), sc(.18) + .08, sc(-.06), P.white, .1), part(new THREE.ConeGeometry(1, 1, 4), '#688342', [sc(-.08), sc(.36) + .08 + .45, sc(-.06)], [0, Math.PI / 4, 0], [sc(.44) * 1.05, .9, sc(.44)]), Rb(.18, .5, .18, sc(.06), sc(.6), sc(-.14), '#e36338', .04), Rb(.3, .52, .05, sc(-.08), .34, sc(.17), '#805a38', .04), ...winF(.26, .24, sc(-.26), .72, sc(.17)), ...winF(.26, .24, sc(.1), .72, sc(.17)), Cyl(.08, .5, sc(.3), .3, sc(.26), P.trunk, 7), Ball(.38, .34, .38, sc(.3), .82, sc(.26), '#667a4b'), ...[0, 1, 2, 3, 4, 5, 6].map(k => Rb(.07, .28, .07, sc(-.39 + k * .13), .18, sc(.41), P.white, .02)), Rb(sc(.8), .05, .05, 0, .26, sc(.41), P.white, .02)]);
kind('shop', 'Shophouse', 'shops', 1.2, 2.3, () => [yard(), Rb(sc(.72), sc(.5), sc(.5), 0, sc(.25) + .08, sc(-.06), '#f4e5d7', .1), Rb(sc(.74), .16, sc(.52), 0, sc(.5) + .1, sc(-.06), '#e36338', .06), Rb(sc(.5), sc(.24), .05, 0, sc(.18) + .08, sc(.19), '#425358', .05), ...[0, 1, 2, 3, 4, 5].map(k => Rb(sc(.12), .06, sc(.2), sc(-.3 + k * .12), sc(.42), sc(.3), k % 2 ? P.white : '#e36338', .02, 0, .45)), Rb(sc(.46), sc(.16), .14, 0, sc(.7), sc(-.06), '#e36338', .06), Rb(sc(.36), sc(.06), .16, 0, sc(.7), sc(-.06), P.white, .03), Rb(.28, .22, .28, sc(-.26), .19, sc(.36), '#af7949', .03), Rb(.28, .22, .28, sc(.3), .19, sc(.36), '#af7949', .03)]);
kind('dorm', 'Student hostel', 'houses', 1.2, 2.9, () => { const o = [yard(), Rb(sc(.66), sc(.74), sc(.5), 0, sc(.37) + .08, sc(-.04), '#93bcca', .1)]; [.3, .54].forEach(y => o.push(Rb(sc(.68), .09, sc(.52), 0, sc(y), sc(-.04), P.white, .03))); o.push(Rb(sc(.7), .15, sc(.54), 0, sc(.76), sc(-.04), P.white, .05)); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(Rb(.32, .26, .05, sc(-.22 + c * .22), sc(.16 + r * .24), sc(.21), P.glow, .03)); o.push(Cyl(.24, .4, sc(-.18), sc(.86), sc(-.1), P.white, 12), Rb(.4, .18, .3, sc(.15), sc(.83), sc(.05), P.white, .05)); return o; });
kind('cafe', 'Coffee shop', 'shops', 1.25, 1.7, () => [Rb(2.4, .08, 2.2, 0, .04, 0, '#edcfb4', .14), Rb(2, 1.1, 1.3, 0, .63, -.35, '#f4e5d7', .12), Rb(2.1, .14, 1.4, 0, 1.24, -.35, P.wood, .06), ...[0, 1, 2, 3, 4].map(k => Rb(.4, .06, .5, -.8 + k * .4, 1.02, .42, k % 2 ? P.white : '#459e9b', .02, 0, .45)), Rb(1.4, .55, .05, 0, .5, .31, P.glass, .04), Rb(1, .32, .12, 0, 1.48, -.1, '#459e9b', .06), ...[-.6, .6].flatMap(x => [Cyl(.2, .04, x, .5, .8, P.white, 12), Cyl(.02, .7, x, .45, .8, P.grey, 6), Co(.38, .2, x, .9, .8, '#459e9b', 10), Cyl(.07, .22, x - .3, .15, .8, P.wood, 8), Cyl(.07, .22, x + .3, .15, .8, P.wood, 8)])]);
// towers: the city's glass towers, Profile tower and Replica, at city scale
const towerKit = (W, Ht, body, band, crown) => () => { const o = [Rb(W + .5, .2, W + .5, 0, .1, 0, P.podium, .12), Rb(W, Ht, W, 0, .2 + Ht / 2, 0, body, .14)]; for (let y = .9; y < Ht - .3; y += .62) o.push(Rb(W + .06, .2, W + .06, 0, .2 + y, 0, band, .1)); o.push(Rb(W * .62, .35, W * .62, 0, .2 + Ht + .17, 0, crown, .1), Cyl(.04, .7, W * .2, .2 + Ht + .65, W * .2, P.white, 6), Ball(.09, .09, .09, W * .2, .2 + Ht + 1.02, W * .2, P.glow)); return o; };
kind('office', 'Office tower', 'office blocks', 1.8, 4.9, towerKit(2.4, 3.9, '#ddeaee', '#93bcca', P.white));
kind('office2', 'High-rise', 'office blocks', 1.85, 3.9, () => [...towerKit(2.5, 3, '#f4e5d7', '#a8ceda', '#f3c69f')(), Rb(1.2, .5, .06, 0, 1.3, 1.26, '#e88f41', .05)]);
const faceKit = (W, y, col) => { const g = new THREE.CircleGeometry(1, hq(20)), out = [part(g, P.white, [0, y, W / 2 + .07], [0, 0, 0], [.42, .42, 1]), part(g, col, [0, y + .08, W / 2 + .085], [0, 0, 0], [.15, .15, 1])]; g.dispose(); return out; };
kind('replica', 'Replica Tower', 'towers', 1.1, 3.9, () => [...towerKit(1.7, 3, '#9dcede', P.glass, P.white)(), ...faceKit(1.7, 2.6, '#9dcede')]);
kind('water', 'Water tower', 'towers', 1.3, 3.3, () => [...[[.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]].map(([x, z]) => Cyl(.06, 2, x, 1, z, P.grey, 8)), Rb(1.5, .08, .08, 0, 1, .7, P.grey, .03), Rb(.08, .08, 1.5, .7, 1, 0, P.grey, .03), Cyl(1, 1, 0, 2.5, 0, '#459e9b', 18), Cyl(1.02, .12, 0, 2.2, 0, P.white, 18), Co(1.08, .5, 0, 3.25, 0, '#3a8a87', 18), Ball(.1, .1, .1, 0, 3.55, 0, P.white)]);
kind('primary', 'Primary Tower', 'towers', 2.4, 7.2, () => { const W = 2.6, Ht = 5.6, o = [Rb(W + 1.2, .35, W + 1.2, 0, .18, 0, P.podium, .2), Rb(W, Ht, W, 0, .35 + Ht / 2, 0, '#e86b57', .22)]; for (let y = 1.5; y < Ht - .2; y += .9) o.push(Rb(W + .08, .24, W + .08, 0, .35 + y, 0, P.glass, .14)); o.push(Rb(W * .6, .55, W * .6, 0, .35 + Ht + .28, 0, P.white, .14), ...faceKit(W, Ht * .84, '#e86b57')); const dish = new THREE.SphereGeometry(1, hq(12), hq(6), 0, Math.PI * 2, 0, Math.PI / 2); o.push(part(dish, P.white, [-.45, .35 + Ht + .6, .3], [-.6, 0, 0], [.6, .6, .6])); dish.dispose(); o.push(Cyl(.06, 1, .5, .35 + Ht + 1, -.4, P.white, 6), Ball(.18, .18, .18, .5, .35 + Ht + 1.55, -.4, P.glow)); return o; });
kind('central', 'Central Tower', 'central tower', 3.2, 9.4, () => { const W = 4, o = [Rb(5.6, .4, 5.6, 0, .2, 0, P.podium, .3), Rb(W, 6.8, W, 0, 3.8, 0, P.pink, .3)]; for (let y = 1.3; y < 6.6; y += .9) o.push(Rb(W + .1, .28, W + .1, 0, y, 0, '#f4dbd7', .2)); o.push(Rb(3, 1.6, 3, 0, 8, 0, P.pink, .25), Rb(3.1, .2, 3.1, 0, 7.15, 0, P.white, .1), Rb(1.7, 1.5, .12, 0, 6.1, 2.1, P.white, .3)); [[-.32, 6.4], [.32, 6.4], [-.32, 5.8], [.32, 5.8]].forEach(([x, y]) => o.push(Rb(.5, .5, .14, x, y, 2.16, P.deep, .1))); o.push(Rb(1.6, 1.1, .1, 0, .95, 2.09, P.glass, .1), Rb(2.2, .14, .5, 0, 1.6, 2.2, P.white, .05), Cyl(.06, 1.4, 1, 9.5, 1, P.white, 6), Ball(.2, .2, .2, 1, 10.25, 1, P.glow)); return o; });
/* ---- more variety: Vietnamese street life, more homes, towers, cars and bikes ---- */
// small things
kind('coffee', 'Iced milk coffee', 'snacks', .07, .22, () => [Cyl(.05, .15, 0, .075, 0, '#dceaef', 10, 0, 0, .04), Cyl(.046, .09, 0, .05, 0, '#8f6642', 10, 0, 0, .038), Rb(.04, .03, .04, .01, .13, .01, '#f8f1e2', .01), Cyl(.01, .12, .02, .19, 0, P.ink, 6, 0, .2)]);
kind('cupT', 'Peach tea', 'snacks', .08, .26, () => [Cyl(.055, .16, 0, .08, 0, '#eeac73', 10, 0, 0, .045), Cyl(.064, .03, 0, .175, 0, P.white, 10), Ball(.025, .02, .025, .02, .13, .045, '#e88f41'), Cyl(.012, .14, -.02, .24, 0, '#739346', 6, 0, -.25)]);
kind('phone', 'Phone', 'clutter', .09, .05, () => [Rb(.11, .02, .2, 0, .012, 0, P.pink, .02), Rb(.09, .005, .16, 0, .024, 0, '#3b2316', .01), Rb(.03, .004, .03, 0, .028, -.02, P.white, .005)]);
kind('gift', 'Gift box', 'clutter', .1, .2, () => [Rb(.16, .13, .16, 0, .065, 0, P.pink, .02), Rb(.17, .02, .035, 0, .135, 0, P.white, .005), Rb(.035, .02, .17, 0, .135, 0, P.white, .005), Ball(.035, .03, .02, -.03, .16, 0, P.white), Ball(.035, .03, .02, .03, .16, 0, P.white)]);
kind('stool', 'Red plastic stool', 'clutter', .1, .24, () => [Rb(.17, .03, .17, 0, .22, 0, '#e36338', .02), ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => Bx(.025, .21, .025, a * .065, .105, b * .065, '#d15830', 0, b * .12, -a * .12))]);
kind('lantern', 'Lantern', 'clutter', .09, .28, () => [Ball(.08, .09, .08, 0, .14, 0, '#e36338'), Cyl(.04, .03, 0, .235, 0, '#e6b237', 8), Cyl(.04, .03, 0, .05, 0, '#e6b237', 8), Cyl(.008, .05, 0, .015, 0, '#e6b237', 4)]);
kind('ball', 'Football', 'clutter', .08, .16, () => [Ball(.075, .075, .075, 0, .075, 0, '#e88f41'), Rb(.155, .006, .006, 0, .075, 0, P.ink, .002), Rb(.006, .155, .006, 0, .075, 0, P.ink, .002)]);
kind('kumquat', 'Kumquat tree', 'plants', .22, .55, () => [Cyl(.11, .14, 0, .07, 0, '#d2843f', 8, 0, 0, .085), Cyl(.02, .12, 0, .2, 0, P.trunk, 5), Ball(.2, .17, .2, 0, .36, 0, '#667a4b'), ...[[.12, .4, .1], [-.1, .44, .08], [.05, .3, -.15], [-.14, .33, -.06], [.02, .5, .02], [.15, .3, -.04]].map(([x, y, z]) => Ball(.03, .03, .03, x, y, z, '#e47e24'))]);
// street furniture and market stalls
kind('vending', 'Drinks machine', 'shops', .42, 1.1, () => [Rb(.62, 1, .48, 0, .5, 0, '#55aac6', .06), Rb(.42, .58, .05, -.06, .62, .24, P.glass, .03), ...[0, 1, 2].flatMap(r => [-.18, -.06, .06].map(x => Cyl(.025, .12, x, .45 + r * .18, .22, ['#e36338', '#e6b237', '#739346'][r], 6))), Rb(.1, .2, .05, .23, .6, .24, P.ink, .02), Rb(.5, .08, .05, -.04, .14, .24, P.ink, .02), Rb(.64, .1, .5, 0, 1.03, 0, P.white, .04)]);
kind('tent', 'Market tent', 'shops', .55, 1.15, () => [...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => Cyl(.025, .8, a * .45, .4, b * .45, P.grey, 6)), Rb(.9, .35, .55, 0, .3, -.1, P.wood, .03), ...['#e36338', '#e88f41', '#e6b237', '#739346'].map((c, k) => Ball(.07, .06, .07, -.3 + k * .2, .52, -.1, c)), part(new THREE.ConeGeometry(1, 1, 4), '#f8f1e2', [0, .95, 0], [0, Math.PI / 4, 0], [.78, .32, .78]), part(new THREE.ConeGeometry(1, 1, 4, 1, true), '#e36338', [0, .96, 0], [0, Math.PI / 4, 0], [.8, .3, .8])]);
kind('fruit', 'Fruit stall', 'shops', .5, 1.2, () => [Rb(.85, .45, .5, 0, .225, 0, P.wood, .04), ...[...Array(10)].map((_, k) => Ball(.07, .065, .07, -.32 + (k % 5) * .16, .5, k < 5 ? -.1 : .1, ['#e6b237', '#e36338', '#739346', '#e88f41', '#93c3d4'][k % 5])), Cyl(.02, .9, .3, .65, -.2, P.grey, 6), Co(.55, .2, .3, 1.12, -.2, '#739346', 10), Co(.4, .14, .3, 1.15, -.2, '#f8f1e2', 10)]);
kind('busStop', 'Bus stop', 'clutter', .75, 1.25, () => [Rb(1.4, .06, .5, 0, 1.18, 0, '#55aac6', .04), Rb(.06, 1.15, .06, -.65, .58, -.18, P.grey, .02), Rb(.06, 1.15, .06, .65, .58, -.18, P.grey, .02), Rb(1.3, .9, .03, 0, .68, -.22, P.glass, .02), Rb(1.1, .05, .26, 0, .32, -.08, P.wood, .02), Rb(.05, .3, .2, -.45, .16, -.08, P.grey, .01), Rb(.05, .3, .2, .45, .16, -.08, P.grey, .01), Rb(.3, .3, .04, .8, 1.05, .1, '#e6b237', .05), Cyl(.03, 1, .8, .5, .1, P.grey, 6)]);
kind('fountain', 'Fountain', 'clutter', .95, 1.1, () => [Cyl(.95, .28, 0, .14, 0, '#d7d0c0', 20), Cyl(.82, .05, 0, .27, 0, '#92bcca', 20), Cyl(.12, .55, 0, .5, 0, '#d7d0c0', 10), Cyl(.42, .12, 0, .78, 0, '#d7d0c0', 14, 0, 0, .3), Cyl(.36, .03, 0, .845, 0, '#92bcca', 14), Cyl(.04, .3, 0, .98, 0, '#bcdde9', 6), Ball(.09, .07, .09, 0, 1.12, 0, '#d9ecf2')]);
kind('slide', 'Slide', 'clutter', .7, 1.05, () => [Rb(.36, .05, .36, -.35, .7, 0, '#e6b237', .04), ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => Cyl(.025, .95, -.35 + a * .15, .47, b * .15, '#55aac6', 6)), Rb(.06, .03, .3, -.55, .35, 0, '#55aac6', .01, 0, 0, 1.2), Rb(.06, .03, .3, -.6, .55, 0, '#55aac6', .01, 0, 0, 1.2), Rb(.85, .04, .3, .15, .38, 0, '#e36338', .02, 0, 0, -.72), Rb(.85, .1, .03, .15, .42, .15, '#e36338', .01, 0, 0, -.72), Rb(.85, .1, .03, .15, .42, -.15, '#e36338', .01, 0, 0, -.72), part(new THREE.ConeGeometry(1, 1, 4), '#739346', [-.35, 1.0, 0], [0, Math.PI / 4, 0], [.3, .3, .3])]);
// vehicles
kind('carSport', 'Sports car', 'cars', .62, .55, () => [Rb(1.25, .22, .62, 0, .24, 0, '#e36338', .1), Rb(.62, .17, .54, -.1, .42, 0, P.glass, .08), Rb(.5, .03, .5, -.12, .51, 0, '#e36338', .02), Rb(.06, .14, .06, -.55, .41, .2, P.ink, .02), Rb(.06, .14, .06, -.55, .41, -.2, P.ink, .02), Rb(.18, .03, .62, -.56, .49, 0, '#e36338', .01), ...[.2, -.2].flatMap(z => [Rb(.04, .05, .14, .62, .27, z, P.glow, .01), Rb(.04, .05, .12, -.62, .29, z, P.tail, .01)]), ...[.4, -.4].flatMap(x => [.3, -.3].flatMap(z => wheelP(.15, x, .15, z, .1, '#dcd2c8')))]);
kind('carK', 'Car', 'cars', .65, .65, () => CAR.sedan('#846d55'));
kind('carY', 'Car', 'cars', .6, .7, () => CAR.hatch('#e6b237'));
kind('suvB', 'Car', 'cars', .62, .85, () => CAR.suv('#3f616c'));
kind('ambulance', 'Ambulance', 'cars', .66, 1.0, () => [...CAR.van('#f8f1e2'), Rb(1.24, .06, .69, -.02, .36, 0, '#e36338', .02), Rb(.06, .2, .69, -.25, .6, 0, '#e36338', .02), Rb(.2, .06, .69, -.25, .6, 0, '#e36338', .02), Rb(.36, .08, .2, .2, .87, 0, '#e36338', .04), Rb(.16, .085, .2, .2, .87, 0, '#55aac6', .02)]);
kind('icecream', 'Ice cream truck', 'cars', .7, 1.3, () => [...CAR.van('#f4dbd7'), Rb(1.26, .1, .7, -.02, .4, 0, P.pink, .03), Co(.16, .36, -.2, 1.0, 0, '#e4a369', 8), Ball(.17, .15, .17, -.2, 1.25, 0, P.pink), Ball(.06, .05, .06, -.2, 1.38, 0, '#e36338')].map(g => g));
kind('pkl', 'Big motorbike', 'bikes', .34, .58, () => [...wheelP(.15, -.27, .15, 0, .09), ...wheelP(.15, .3, .15, 0, .08), Rb(.5, .2, .2, .05, .33, 0, '#e36338', .06, 0, 0, -.12), Rb(.24, .13, .19, -.02, .46, 0, '#3b2416', .05), Rb(.24, .05, .16, -.22, .45, 0, P.ink, .02), Rb(.2, .08, .14, -.34, .48, 0, '#e36338', .03, 0, 0, .3), Rb(.1, .14, .16, .27, .5, 0, P.glass, .03, 0, 0, .6), Rb(.05, .05, .08, .32, .38, 0, P.glow, .01), Rb(.03, .03, .32, .17, .56, 0, P.ink, .01), Cyl(.025, .3, .27, .27, 0, '#dcd2c8', 6, 0, -.35)]);
kind('cyclo', 'Cyclo', 'bikes', .45, .95, () => [...wheelP(.17, .25, .17, .3, .04), ...wheelP(.17, .25, .17, -.3, .04), ...wheelP(.17, -.4, .17, 0, .04), Rb(.42, .1, .58, .2, .38, 0, '#55aac6', .04), Rb(.08, .3, .58, .02, .55, 0, '#55aac6', .04), Rb(.3, .06, .5, .2, .46, 0, '#e36338', .02), part(new THREE.CylinderGeometry(1, 1, 1, hq(10), 1, true, Math.PI / 2, Math.PI), '#e6b237', [.18, .6, 0], [Math.PI / 2, 0, 0], [.3, .6, .32]), Rb(.55, .04, .04, -.2, .4, 0, P.ink, .01), Rb(.03, .3, .03, -.38, .55, 0, P.ink, .01), Rb(.14, .04, .1, -.38, .7, 0, P.ink, .02)]);
// homes
const tubeHouse = (front, trim) => () => { const W = 1.35, D = 1.6, o = [Rb(W + .3, .08, D + .4, 0, .04, .1, P.lot, .08), Rb(W, 2.55, D, 0, 1.35, -.05, front, .06)];
  o.push(Rb(W * .8, .7, .05, 0, .45, D / 2 - .02, '#9ea7ab', .03)); for (let k = 0; k < 6; k++) o.push(Rb(W * .78, .02, .06, 0, .15 + k * .11, D / 2 + .01, '#bfc7c9', .005));
  [1.25, 2.05].forEach(y => { o.push(Rb(W + .04, .07, .4, 0, y - .3, D / 2 + .15, trim, .02), Rb(W * .7, .45, .05, 0, y, D / 2 - .02, P.glass, .03), Rb(W + .04, .2, .03, 0, y - .17, D / 2 + .34, trim, .01), Cyl(.07, .1, -W / 2 + .2, y - .2, D / 2 + .2, '#d2843f', 6), Ball(.09, .07, .09, -W / 2 + .2, y - .1, D / 2 + .2, P.leaf)); });
  o.push(Rb(W + .04, .12, D + .04, 0, 2.66, -.05, trim, .03), Cyl(.16, .4, .3, 2.92, -.4, '#ced3d5', 10), Rb(.5, .3, .05, -.25, 2.85, D / 2 - .05, '#e36338', .03)); return o; };
kind('houseD', 'Tube house', 'houses', 1.05, 3.1, tubeHouse('#eec973', P.white));
kind('houseD2', 'Tube house', 'houses', 1.05, 3.1, tubeHouse('#bcd0a1', '#f4e5d7'));
kind('houseD3', 'Tube house', 'houses', 1.05, 3.1, tubeHouse('#f4b1a6', P.white));
kind('houseE', 'Villa', 'houses', 1.25, 2.0, () => [Rb(2.4, .08, 2.2, 0, .04, 0, P.lot, .12), Rb(1.9, .8, 1.4, -.15, .48, -.2, P.white, .06), Rb(1.3, .7, 1.25, .2, 1.23, -.25, '#684d32', .06), Rb(1.36, .08, 1.31, .2, 1.62, -.25, P.white, .03), Rb(1.95, .08, 1.45, -.15, .9, -.2, P.white, .03), Rb(1.1, .5, .05, .2, 1.22, .39, P.glass, .03), ...[0, 1, 2, 3, 4, 5].map(k => Rb(.04, .6, .03, -.35 - k * .08, 1.22, .4, P.wood, .01)), Rb(1.1, .55, .05, -.25, .45, .51, P.glass, .03), Rb(.6, .04, .5, .65, .1, .65, '#64c0bd', .05), Rb(.7, .05, .6, .65, .085, .65, P.white, .05)]);
kind('houseH', 'Tiled-roof house', 'houses', 1.2, 1.9, () => [Rb(2.3, .08, 2.1, 0, .04, 0, P.lot, .12), Rb(1.8, .85, 1.35, 0, .5, -.15, '#f1cfb2', .08), part(new THREE.ConeGeometry(1, 1, 4), '#db8132', [0, 1.3, -.15], [0, Math.PI / 4, 0], [1.5, .62, 1.12]), Rb(1.9, .1, .5, 0, .9, .72, '#db8132', .03), ...[-.8, -.27, .27, .8].map(x => Rb(.08, .8, .08, x, .45, .9, P.white, .02)), Rb(.32, .55, .05, 0, .36, .53, '#805a38', .04), ...winF(.34, .3, -.55, .55, .53), ...winF(.34, .3, .55, .55, .53)]);
kind('houseG', 'House', 'houses', 1.15, 2.6, gableHouse('#f5e1b1', '#688342', true));
kind('houseI', 'House', 'houses', 1.15, 2.1, gableHouse('#d9ecf2', '#ad6b7c', false));
kind('condo', 'Small apartment block', 'houses', 1.4, 3.7, () => { const W = 2.3, D = 1.9, o = [Rb(W + .4, .1, D + .4, 0, .05, 0, P.podium, .12), Rb(W, 3.3, D, 0, 1.75, 0, '#eeceb1', .1)];
  for (let f = 0; f < 4; f++) { const y = .55 + f * .78; o.push(Rb(W + .08, .08, .35, 0, y - .2, D / 2 + .12, P.white, .02), Rb(W + .08, .18, .03, 0, y - .07, D / 2 + .28, P.glass, .01)); for (const x of [-.6, .6]) o.push(Rb(.55, .42, .05, x, y + .1, D / 2 + .01, P.glass, .03)); }
  o.push(Rb(W + .1, .14, D + .1, 0, 3.45, 0, P.white, .04), Rb(.8, .4, .6, .4, 3.7, -.3, '#ced3d5', .05)); return o; });
// towers
kind('office3', 'Round glass tower', 'office blocks', 1.6, 5.4, () => { const o = [Rb(3, .2, 3, 0, .1, 0, P.podium, .2), Cyl(1.15, 4.5, 0, 2.45, 0, '#bcd7e0', 18)]; for (let y = .9; y < 4.5; y += .55) o.push(Cyl(1.19, .12, 0, .2 + y, 0, P.white, 18)); o.push(Cyl(.75, .4, 0, 4.9, 0, P.white, 16), Cyl(.04, .7, 0, 5.4, 0, P.white, 6), Ball(.09, .09, .09, 0, 5.78, 0, '#e36338')); return o; });
kind('office4', 'Stepped high-rise', 'office blocks', 1.85, 5.2, () => { const o = [Rb(3.1, .2, 3.1, 0, .1, 0, P.podium, .15)]; [[2.5, 2.2, 0], [1.9, 1.4, 2.2], [1.3, 1, 3.6]].forEach(([w, h, y0]) => { o.push(Rb(w, h, w, 0, .2 + y0 + h / 2, 0, '#e0e8eb', .1)); for (let y = .45; y < h - .1; y += .5) o.push(Rb(w + .05, .18, w + .05, 0, .2 + y0 + y, 0, '#92b3be', .08)); o.push(Rb(w + .12, .1, w + .12, 0, .2 + y0 + h, 0, P.white, .04)); }); o.push(Cyl(.04, .6, 0, 5.1, 0, P.white, 6)); return o; });
kind('office5', 'Twin towers', 'office blocks', 1.8, 4.9, () => { const o = [Rb(3, .2, 3, 0, .1, 0, P.podium, .15)]; for (const x of [-.65, .65]) { o.push(Rb(1.05, 4.3, 2.2, x, 2.35, 0, '#516267', .12), Rb(1.09, .08, 2.24, x, 4.52, 0, P.white, .03)); for (let y = .8; y < 4.4; y += .45) o.push(Rb(1.08, .05, 2.23, x, y, 0, '#9dbdc8', .02)); o.push(Rb(.06, 3.6, .06, x + (x < 0 ? -.53 : .53), 2.4, 1.11, P.pink, .02)); } o.push(Rb(.3, .4, 1.2, 0, 2.8, 0, P.glass, .05), Cyl(.4, .05, .65, 4.6, 0, '#e6b237', 14), Cyl(.25, .055, .65, 4.61, 0, '#516267', 12)); return o; });
kind('hotel', 'Hotel', 'office blocks', 1.75, 4.6, () => { const o = [Rb(3, .2, 2.4, 0, .1, 0, P.podium, .15), Rb(2.6, 3.7, 1.6, 0, 2.05, -.1, '#f4e5d7', .12)]; for (let y = .9; y < 3.8; y += .5) o.push(Rb(2.66, .06, .3, 0, y, .82, P.white, .02), Rb(2.4, .3, .04, 0, y + .2, .72, P.glass, .02)); o.push(Rb(2.7, .14, 1.7, 0, 3.95, -.1, '#e36338', .05), Rb(1.6, .45, .12, 0, 4.25, -.1, P.white, .06), Rb(1.3, .28, .13, 0, 4.25, -.1, '#e36338', .04), Rb(1.4, .6, .4, 0, .5, .85, P.glass, .05), Rb(1.6, .08, .7, 0, .85, 1.0, '#e36338', .03)); return o; });
// more cars: supercars, muscle, convertible, retro, off-road, limo, city EV, police
const wheelsXZ = (xs, z, r, w = .1, hub = '#dcd2c8') => xs.flatMap(x => [z, -z].flatMap(zz => wheelP(r, x, r, zz, w, hub)));
const superKit = (c, wing) => () => [Rb(1.36, .2, .7, 0, .21, 0, c, .08), Rb(.5, .1, .66, .42, .3, 0, c, .05, 0, 0, -.2), Rb(.6, .16, .54, -.08, .37, 0, '#2c3133', .07), Rb(.38, .03, .48, -.12, .455, 0, c, .02), Rb(.44, .12, .68, -.46, .32, 0, c, .05), ...[.355, -.355].map(z => Rb(.22, .08, .02, -.2, .27, z, P.ink, .01)), ...[.2, -.2].map(z => Rb(.03, .03, .16, .68, .3, z, P.glow, .01)), Rb(.02, .04, .5, -.69, .32, 0, P.tail, .01), ...(wing ? [Rb(.04, .12, .04, -.6, .44, .22, P.ink, .01), Rb(.04, .12, .04, -.6, .44, -.22, P.ink, .01), Rb(.16, .025, .7, -.62, .51, 0, P.ink, .01)] : []), ...wheelsXZ([.44, -.44], .31, .16, .12, '#684d32')];
kind('superY', 'Supercar', 'cars', .66, .55, superKit('#e6b237', true));
kind('superO', 'Supercar', 'cars', .66, .5, superKit('#e47e24', false));
kind('superG', 'Supercar', 'cars', .66, .55, superKit('#b1b630', true));
kind('muscle', 'Muscle car', 'cars', .7, .62, () => [Rb(1.42, .25, .7, 0, .27, 0, '#55aac6', .08), Rb(.34, .05, .3, .38, .41, 0, '#55aac6', .03), Rb(.56, .18, .62, -.12, .48, 0, P.glass, .06), Rb(.5, .03, .6, -.14, .575, 0, '#55aac6', .02), ...[.07, -.07].map(z => Rb(1.43, .006, .07, 0, .396, z, P.white, .002)), Rb(.14, .03, .7, -.68, .43, 0, '#55aac6', .01), ...[.22, -.22].flatMap(z => [Rb(.03, .06, .14, .71, .3, z, P.glow, .01), Rb(.03, .05, .16, -.71, .32, z, P.tail, .01)]), ...wheelsXZ([.46, -.46], .32, .17, .12)]);
// a big deep-blue grand-tourer convertible with the top down: long hood, cabin set well back, raked screen, cognac seats.
// Real proportions (4.85 x 1.90 x 1.35 m, 2.82 m wheelbase, short front and longer rear overhang) drawn in the supercars' toy scale
kind('gtConv', 'Dark green GT convertible', 'cars', .7, .56, () => {
  const C = '#2c464e', C2 = '#22363d', SEAT = '#a87548', IN = '#2c3133', L = 1.42, F = L / 2;
  return [Rb(L, .19, .7, 0, .215, 0, C, .08), Rb(.6, .07, .66, .38, .335, 0, C, .05, 0, 0, -.1),                        // body, and a long hood sloping to the nose
    Rb(.46, .09, .68, -.47, .35, 0, C, .05), Rb(.4, .025, .6, -.47, .4, 0, C2, .02),                                        // rear deck where the soft top folds away
    ...[.335, -.335].map(z => Rb(.5, .07, .03, -.05, .345, z, C, .02)),                                                     // door tops
    Rb(.5, .02, .6, -.05, .315, 0, IN, .01), ...[.14, -.14].flatMap(z => [Rb(.13, .15, .2, -.06, .39, z, SEAT, .04), Rb(.05, .07, .14, -.12, .49, z, SEAT, .02)]),
    Rb(.1, .1, .5, -.25, .37, 0, SEAT, .03), Rb(.03, .04, .14, .1, .4, .14, IN, .01),                                       // little back bench, steering wheel
    Rb(.03, .17, .64, .2, .43, 0, P.glass, .02, 0, 0, .65), Rb(.035, .02, .64, .148, .505, 0, IN, .008),                 // raked windscreen and its header
    ...[.22, -.22].flatMap(z => [Rb(.03, .028, .17, F, .29, z, P.glow, .01), Rb(.03, .024, .2, -F, .33, z, P.tail, .01)]),  // slim lamps
    Rb(.02, .05, .4, F + .005, .2, 0, '#362114', .01), ...[.355, -.355].map(z => Rb(.2, .03, .012, .27, .27, z, '#362114', .006)),   // low intake, side vents
    ...wheelsXZ([.43, -.4], .31, .17, .12, '#c0ae9c')];
});
kind('convert', 'Convertible', 'cars', .66, .6, () => [Rb(1.3, .25, .68, 0, .27, 0, '#e36338', .1), Rb(.55, .02, .58, -.1, .405, 0, '#362c22', .01), Rb(.04, .16, .62, .2, .48, 0, P.glass, .02, 0, 0, .4), ...[.14, -.14].map(z => Rb(.14, .2, .2, -.12, .48, z, '#714b29', .04)), Rb(.03, .03, .2, .08, .5, .14, P.ink, .01), ...[.22, -.22].flatMap(z => [Rb(.03, .06, .14, .66, .3, z, P.glow, .01), Rb(.03, .05, .14, -.66, .32, z, P.tail, .01)]), ...wheelsXZ([.42, -.42], .32, .16, .1)]);
kind('retro', 'Vintage car', 'cars', .6, .75, () => { const c = '#85bcba', cD = '#65a29f'; return [
  Rb(1.12, .2, .56, 0, .3, 0, c, .09),                                                   // body
  Rb(.36, .14, .5, .34, .44, 0, c, .07), Rb(.3, .12, .5, -.38, .42, 0, c, .06),          // bonnet and boot, rounded
  Rb(.5, .24, .52, -.06, .55, 0, P.glass, .1), Rb(.46, .05, .5, -.06, .69, 0, c, .04),   // cabin and roof
  ...[.29, -.29].flatMap(z => [.36, -.36].map(x => Rb(.32, .12, .1, x, .36, z, cD, .05))), // fenders over the wheels
  Rb(.6, .04, .08, 0, .2, .29, cD, .02), Rb(.6, .04, .08, 0, .2, -.29, cD, .02),          // running boards
  ...[.16, -.16].map(z => Cyl(.055, .04, .56, .42, z, '#f6e3b5', 10, 0, Math.PI / 2)),    // round headlights
  Rb(.04, .08, .2, .57, .32, 0, '#dcd2c8', .02),                                          // grille
  Rb(.05, .04, .58, .59, .2, 0, '#dcd2c8', .02), Rb(.05, .04, .58, -.59, .2, 0, '#dcd2c8', .02), // chrome bumpers
  ...[.14, -.14].map(z => Rb(.03, .05, .06, -.58, .34, z, P.tail, .01)),
  ...wheelsXZ([.36, -.36], .26, .14, .1, P.white)]; });
kind('jeep', 'Off-roader', 'cars', .66, .9, () => [Rb(1.15, .34, .68, 0, .44, 0, '#6b6d3d', .06), Rb(.5, .04, .68, -.15, .86, 0, '#48492b', .02), ...[.3, -.3].flatMap(z => [Rb(.04, .26, .04, .08, .73, z, P.ink, .01), Rb(.04, .26, .04, -.38, .73, z, P.ink, .01)]), Rb(.04, .22, .6, .14, .72, 0, P.glass, .02, 0, 0, .15), Rb(.34, .1, .5, -.18, .93, 0, '#805a38', .02), Cyl(.17, .1, -.63, .48, 0, P.tire, 10, 0, Math.PI / 2), Rb(.05, .16, .6, .6, .3, 0, P.ink, .02), ...[.22, -.22].map(z => Ball(.05, .05, .03, .58, .5, z, '#f6e3b5')), ...wheelsXZ([.36, -.36], .33, .21, .14, '#806952')]);
kind('limo', 'Limousine', 'cars', 1.05, .65, () => [Rb(2.1, .23, .68, 0, .26, 0, '#3b2416', .08), Rb(1.35, .18, .62, -.08, .46, 0, '#2c3133', .06), Rb(1.3, .03, .6, -.1, .555, 0, '#3b2416', .02), Rb(2.11, .02, .69, 0, .3, 0, '#dcd2c8', .005), ...[.22, -.22].flatMap(z => [Rb(.03, .05, .14, 1.05, .3, z, P.glow, .01), Rb(.03, .05, .14, -1.05, .32, z, P.tail, .01)]), ...wheelsXZ([.7, -.7], .32, .16, .1)]);
// easter egg: the author's family car, a boxy olive-green mini SUV on a black roof rack (stock apart from the rack)
kind('vf3', 'Moss-green warhorse', 'cars', .5, .74, () => {
  // drawn in the same chunky toy scale as the other cars (about as tall as the hatchback, big wheels), with the real car's
  // proportions: short and boxy (3.19 m long, 1.62 m tall, 2.08 m wheelbase), short hood, long front door glass, small rear quarter window
  const L = .95, W = .62, F = L / 2, G = '#7a7b59', GL = '#959769', K = '#422819', DK = '#3b2416', GL2 = '#31393b';
  return [Rb(L, .18, W, 0, .19, 0, K, .05), Rb(L - .02, .22, W - .02, 0, .35, 0, G, .06),                                // black cladding below, green body up to the hood
    Rb(.012, .06, W - .1, F - .005, .29, 0, GL, .01), Rb(.014, .085, W - .04, F, .375, 0, DK, .015),                      // lighter band under a full-width black grille
    ...[.215, -.215].flatMap(z => [Rb(.014, .068, .14, F + .005, .375, z, '#e3e7e8', .016), Ball(.02, .02, .008, F + .012, .372, z + (z > 0 ? -.03 : .03), '#f6e3b5')]), Rb(.01, .009, .26, F + .009, .368, 0, '#dcd2c8', .003),
    Rb(.04, .11, W + .01, F - .015, .17, 0, K, .02), Rb(.008, .04, .14, F + .008, .175, 0, P.white, .005), ...[.24, -.24].map(z => Ball(.014, .014, .008, F + .006, .2, z, '#5a7882')),
    Rb(.64, .25, W - .05, -.1, .57, 0, G, .05), Rb(.02, .18, W - .12, .222, .575, 0, GL2, .012, 0, 0, .12),             // cabin with an upright windscreen
    ...[(W - .05) / 2 + .002, -(W - .05) / 2 - .002].flatMap(z => [Rb(.37, .16, .005, -.005, .585, z, GL2, .01), Rb(.14, .14, .005, -.29, .59, z, GL2, .01)]), // long door glass, a thin B-pillar, short rear quarter
    Rb(.005, .15, W - .16, -.422, .59, 0, GL2, .01),
    ...[.24, -.24].map(z => Rb(.58, .018, .018, -.1, .715, z, DK, .005)), ...[-.36, -.18, 0, .16].map(x => Rb(.018, .014, .48, x, .715, 0, DK, .005)),   // the roof rack: a low flat frame
    ...[[.17, .24], [.17, -.24], [-.37, .24], [-.37, -.24]].map(([x, z]) => Rb(.022, .026, .022, x, .705, z, DK, .005)), Rb(.022, .022, .36, .19, .728, 0, DK, .006),
    ...wheelsXZ([.3, -.3], W / 2 - .05, .16, .1, '#d2c6b9')];
});
kind('ev', 'Mini electric car', 'cars', .45, .72, () => [Rb(.82, .32, .58, 0, .3, 0, '#739346', .12), Rb(.5, .22, .54, -.04, .56, 0, P.glass, .08), Rb(.46, .04, .52, -.05, .69, 0, P.white, .03), ...[.18, -.18].map(z => Ball(.05, .04, .03, .41, .36, z, '#f6e3b5')), ...wheelsXZ([.27, -.27], .27, .12, .08, P.white)]);
kind('police', 'Police car', 'cars', .65, .85, () => [...CAR.sedan('#f8f1e2'), Rb(1.24, .08, .66, 0, .3, 0, '#3f616c', .02), Rb(.36, .08, .2, -.07, .72, 0, '#e36338', .04), Rb(.16, .085, .2, -.07, .72, 0, '#55aac6', .02)]);
// the chopper, rebuilt: one frame from the back wheel to a raked front fork, so the wheels actually belong to it
kind('cruiser', 'Chopper', 'bikes', .4, .65, () => { const fx = .44, hx = .2, hy = .58, fy = .13, L2 = Math.hypot(fx - hx, hy - fy), a = Math.atan2(fx - hx, hy - fy);
  return [...wheelP(.16, -.34, .16, 0, .1), ...wheelP(.13, fx, .13, 0, .06), Rb(.3, .06, .14, -.34, .33, 0, '#3b2416', .03), Rb(.28, .13, .17, .03, .47, 0, '#3b2416', .05), Rb(.26, .06, .2, -.17, .4, 0, '#714b29', .03), Rb(.2, .16, .14, -.02, .27, 0, '#9ea7ab', .03),
    Cyl(.022, L2, (fx + hx) / 2, (fy + hy) / 2, .055, '#dcd2c8', 6, 0, a), Cyl(.022, L2, (fx + hx) / 2, (fy + hy) / 2, -.055, '#dcd2c8', 6, 0, a), Cyl(.025, .32, .1, .42, 0, '#3b2416', 6, 0, .9), Cyl(.025, .4, -.15, .24, 0, '#3b2416', 6, 0, Math.PI / 2),
    Rb(.03, .03, .46, hx - .02, hy + .05, 0, '#dcd2c8', .01), Ball(.05, .05, .05, hx + .07, hy - .06, 0, '#f6e3b5'), Cyl(.03, .5, -.2, .17, .12, '#dcd2c8', 6, 0, Math.PI / 2)]; });
// riders: anything with two (or three) wheels that is moving on the street has someone on it, helmet on
const riderKit = (sx, sy, hx, hy, shirt, helmet, lean = 0, skin = P.skin, pants = '#425358') => {
  const o = [], sh = [sx + .03 + lean * .1, sy + .28];
  for (const z of [.075, -.075]) o.push(Rb(.2, .07, .075, sx + .09, sy + .04, z, pants, .02), Rb(.07, .2, .07, sx + .19, sy - .06, z * 1.1, pants, .02), Rb(.1, .04, .07, sx + .22, sy - .17, z * 1.1, P.tire, .01));
  o.push(Rb(.13, .24, .19, sx + .02 + lean * .06, sy + .17, 0, shirt, .05, 0, 0, -lean), Ball(.065, .07, .065, sh[0] + .02 + lean * .06, sy + .38, 0, skin), Ball(.078, .062, .078, sh[0] + .01 + lean * .06, sy + .415, 0, helmet), Rb(.03, .04, .1, sh[0] + .08 + lean * .06, sy + .39, 0, '#3b2316', .01));
  for (const z of [.1, -.1]) { const dx = hx - sh[0], dy = hy - sh[1], L = Math.hypot(dx, dy); o.push(Rb(L, .05, .05, sh[0] + dx / 2, sh[1] + dy / 2, z, shirt, .02, 0, 0, Math.atan2(dy, dx))); }
  return o;
};
kind('scooterR', 'Scooter', 'bikes', .3, .85, () => [...scooterKit('#e36338')(), ...riderKit(-.08, .33, .21, .43, '#55aac6', P.white)]);
kind('scooterR2', 'Scooter', 'bikes', .3, .85, () => [...scooterKit('#739346')(), ...riderKit(-.08, .33, .21, .43, '#e6b237', '#e36338', 0, P.skin2)]);
kind('scooterMR', 'Delivery scooter', 'bikes', .3, .85, () => [...KINDS.scooterM._parts(), ...riderKit(-.04, .33, .21, .43, P.pink, P.pink)]);
kind('pklR', 'Big motorbike', 'bikes', .34, .85, () => [...KINDS.pkl._parts(), ...riderKit(-.2, .48, .17, .56, '#3b2416', '#e36338', .45, P.skin, '#3b2416')]);
kind('cruiserR', 'Chopper', 'bikes', .4, .9, () => [...KINDS.cruiser._parts(), ...riderKit(-.2, .43, .16, .64, '#714b29', '#3b2416', -.1, P.skin2, '#425358')]);
// the cyclo driver pedals: sits on the saddle behind the passenger, feet on the pedals by the back wheel, hands on the bar
const seg = (x1, y1, x2, y2, z, w, c) => { const dx = x2 - x1, dy = y2 - y1; return Rb(Math.hypot(dx, dy) + w * .6, w, w, (x1 + x2) / 2, (y1 + y2) / 2, z, c, w * .3, 0, 0, Math.atan2(dy, dx)); };
kind('cycloR', 'Cyclo', 'bikes', .45, 1.25, () => { const sx = -.38, sy = .74, pants = '#425358', shirt = '#ede9de';
  const o = [...KINDS.cyclo._parts(), seg(-.38, .7, -.4, .17, 0, .04, P.ink), seg(-.4, .17, -.1, .38, 0, .035, P.ink), Rb(.04, .04, .52, -.04, .76, 0, P.ink, .01), Cyl(.05, .05, -.4, .17, .1, P.ink, 8, Math.PI / 2), Cyl(.05, .05, -.4, .17, -.1, P.ink, 8, Math.PI / 2)];
  [[.08, -.3, .27, -.42, .1], [-.08, -.22, .4, -.48, .24]].forEach(([z, kx, ky, fx, fy]) => o.push(seg(sx, sy, kx, ky + .2, z, .075, pants), seg(kx, ky + .2, fx, fy, z, .07, pants), Rb(.1, .04, .07, fx + .03, fy - .02, z, P.tire, .01)));
  o.push(Rb(.14, .26, .2, sx + .05, sy + .17, 0, shirt, .05, 0, 0, -.35), Ball(.065, .07, .065, sx + .14, sy + .39, 0, P.skin2), part(coneGeo(HD ? 20 : 8), '#c28550', [sx + .14, sy + .45, 0], [0, 0, 0], [.13, .08, .13]));
  for (const z of [.1, -.1]) o.push(seg(sx + .1, sy + .27, -.06, .76, z, .05, shirt));
  return o; });
// giant things: as big as the Primary tower, set in the middle ring
kind('walletM', 'Giant wallet', 'giants', 2.3, 5.2, () => { const o = [Rb(5, .3, 3.2, 0, .15, 0, P.podium, .3)];
  o.push(Rb(4.2, 3.6, 1.1, 0, 2.1, -.2, P.pink, .45), Rb(4.24, .12, 1.14, 0, 2.1, -.2, '#7e2c0f', .05));            // the wallet, standing up, with its seam
  o.push(Rb(2.8, 1.6, .12, -.3, 4.15, -.3, P.white, .12), Rb(2.8, .3, .13, -.3, 4.5, -.3, P.pink, .04), Rb(.6, .4, .14, -1.2, 3.95, -.3, '#e6b237', .08)); // a card sticking out
  o.push(Rb(1.5, 1.2, .2, 1.1, 2.6, .45, '#f4dbd7', .3), Cyl(.18, .14, 1.7, 2.6, .55, '#e6b237', 14, Math.PI / 2));     // the clasp
  o.push(Rb(1.5, 1.5, .1, -.85, 1.8, .38, P.white, .3));                                                               // the badge: a white tile
  [[-1.15, 2.05], [-.55, 2.05], [-1.15, 1.5], [-.55, 1.5]].forEach(([x, y]) => o.push(Rb(.42, .42, .1, x, y, .42, P.deep, .12)));
  [[1.9, .9], [-1.9, 1.1], [1.3, -1.2], [-1.4, -1.1], [2.1, -.3]].forEach(([x, z], k) => o.push(Cyl(.42, .14, x, .37 + (k % 2) * .14, z, '#e6b237', 14), Cyl(.3, .15, x, .38 + (k % 2) * .14, z, '#d59d1a', 14)));
  return o; });
// the piggy bank, kept simple like a real one: a round body, big soft ears, dot eyes, a flat snout, four stubby legs
const PIGSPH = new THREE.SphereGeometry(1, LITE ? 28 : 44, LITE ? 20 : 32), PIGEAR = new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2);
kind('pigM', 'Giant piggy bank', 'giants', 2.5, 5.3, () => { const pk = '#f2a497', pkD = '#ee9284', o = [Rb(5.4, .3, 4.6, 0, .15, 0, P.podium, .3)];
  o.push(part(PIGSPH, pk, [0, 2.6, 0], [0, 0, 0], [2.5, 2.25, 2.3]));                                                        // body
  [[-1.1, -1.05], [-1.1, 1.05], [1.1, -1.05], [1.1, 1.05]].forEach(([x, z]) => o.push(Cyl(.46, .75, x, .66, z, pkD, 16, 0, 0, .5)));  // stubby legs
  [1, -1].forEach(sd => o.push(part(PIGEAR, pk, [.85, 4.25, sd * 1.2], [sd * -.4, 0, -.45], [.62, 1.0, .38]), part(PIGEAR, '#f4b4aa', [.95, 4.2, sd * 1.2], [sd * -.4, 0, -.45], [.48, .8, .3])));  // big soft ears, tipped forward                    // big soft ears
  o.push(Cyl(.85, .32, 2.42, 2.3, 0, pkD, 22, 0, Math.PI / 2), Cyl(.78, .34, 2.44, 2.3, 0, pk, 22, 0, Math.PI / 2));                   // flat round snout
  [.3, -.3].forEach(z => o.push(Cyl(.15, .14, 2.64, 2.32, z, pkD, 12, 0, Math.PI / 2)));                                              // nostrils, little bumps
  [.95, -.95].forEach(z => o.push(part(PIGSPH, '#3b2416', [2.02, 3.25, z], [0, 0, 0], [.15, .17, .15])));                             // dot eyes
  // coin slot set into the top of the body: a soft rim, a dark slit, and a coin half-way in
  o.push(part(PIGSPH, pkD, [-.3, 4.78, 0], [0, 0, 0], [.72, .1, .26]), Rb(1.0, .1, .13, -.3, 4.8, 0, '#52231b', .04),
    Cyl(.56, .12, -.3, 4.98, 0, '#e6b237', 20, Math.PI / 2), Cyl(.42, .13, -.3, 4.98, 0, '#d59d1a', 20, Math.PI / 2));
  { const tor = new THREE.TorusGeometry(.26, .085, hq(8), hq(16), Math.PI * 1.6); o.push(part(tor, pkD, [-2.62, 2.95, 0], [0, 0, 1.2], [1, 1, 1])); tor.dispose(); } // a little curly tail on its back
  return o; });
// Klein's bottle: a glass bottle whose neck bends over and goes back in through its own side. It has no inside, so you can't
// keep one: swallowed, it comes out the other side of the ball (twice; the third time it stays). Last in the list, so the
// numbers the multiplayer server gives the other kinds stay the same
{ const Tor = (R, t, arc, x, y, z, c, rz = 0) => { const g = new THREE.TorusGeometry(R, t, hq(6), hq(LITE ? 8 : 12), arc); const p = part(g, c, [x, y, z], [0, 0, rz], [1, 1, 1]); g.dispose(); return p; };
  const glass = '#9bcfcd', deep = '#569d9b';
  kind('klein', 'Klein bottle', 'memes', .15, .5, () => [Sp(.12, .13, .12, 0, .13, 0, glass), Cyl(.055, .025, 0, .014, 0, deep, 10),
    Cyl(.03, .09, 0, .275, 0, glass, 10, 0, 0, .08), Cyl(.03, .1, 0, .37, 0, glass, 8), Tor(.07, .027, Math.PI, -.07, .42, 0, glass), Cyl(.027, .22, -.14, .31, 0, glass, 8),
    Tor(.045, .027, Math.PI / 2, -.095, .2, 0, glass, Math.PI), Ball(.03, .03, .03, -.098, .158, 0, deep),
    Ball(.022, .05, .014, .085, .15, .07, '#f8f1e2'), Ball(.01, .03, .008, .022, .37, .02, '#f8f1e2'), Rb(.006, .05, .07, .122, .11, 0, '#ef8d7e', .004)]); }
// the Ship of Theseus: a little wooden ship afloat on a pond, its planks old and new (is it still the same ship?). Swallowed, it is
// built again where it stood, out of new planks
{ const old = '#714f31', mid = '#9b693e', nu = '#dca778', sail = '#f4e5d7';
  kind('theseus', 'Ship of Theseus', 'memes', .42, .78, () => [Rb(.8, .07, .26, 0, .115, 0, old, .02), Rb(.86, .07, .3, 0, .185, 0, nu, .02), Rb(.9, .07, .33, 0, .255, 0, mid, .02),
    Rb(.32, .072, .333, -.2, .255, 0, nu, .02), Rb(.24, .072, .303, .24, .185, 0, old, .02),
    Cyl(.03, .26, .47, .36, 0, mid, 6, 0, -.5), Ball(.045, .045, .045, .53, .48, 0, nu), Cyl(.03, .2, -.47, .34, 0, old, 6, 0, .6),
    Cyl(.022, .55, 0, .55, 0, old, 6), Rb(.03, .3, .42, .02, .6, 0, sail, .02), Rb(.032, .06, .42, .02, .62, 0, P.pink, .01), Rb(.03, .05, .2, .02, .36, 0, nu, .01),
    ...[-.24, -.08, .08, .24].flatMap(x => [Rb(.025, .025, .22, x, .21, .22, old, .006, 0, .5), Rb(.025, .025, .22, x, .21, -.22, nu, .006, 0, -.5)])].map(p => p.translate(0, -.08, 0))); }   // (down into the water, oars dipping in)
// a Möbius strip: a ribbon sculpture with one side only (half pink, half yellow, so you can follow the twist)
{ const strip = (u0, u1) => { const R = .2, W = .1, N = 18, pos = [], idx = [];
    for (let i = 0; i <= N; i++) { const u = u0 + (u1 - u0) * i / N; for (const v of [-W / 2, W / 2]) { const r = R + v * Math.cos(u / 2); pos.push(r * Math.cos(u), .4 + r * Math.sin(u), v * Math.sin(u / 2)); } }
    for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3, a, a + 1, a + 2, a + 1, a + 3, a + 2); }   // (both faces, so it shows from any side)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g; };
  const S = (u0, u1, c) => { const g = strip(u0, u1), p = part(g, c, [0, 0, 0], [0, 0, 0], [1, 1, 1]); g.dispose(); return p; };
  kind('mobius', 'Möbius strip', 'memes', .24, .64, () => [Cyl(.16, .08, 0, .04, 0, '#c2c8ca', 10), Cyl(.11, .03, 0, .095, 0, '#b5a08b', 10), Cyl(.02, .12, 0, .16, 0, '#b5a08b', 6),
    S(0, Math.PI, P.pink), S(Math.PI, Math.PI * 2, P.yellow)]); }
KINDS.walletM.landmark = KINDS.pigM.landmark = true;
KINDS.primary.landmark = KINDS.central.landmark = true;
const KIND_LIST = Object.values(KINDS);
// the ground's own material: across the land the colour drifts very gently, a little warmer here, a little cooler there
// (computed per pixel from the world position, so it is never blurry and has no edges or shapes of its own)
const GROUND_MAT = MAT.clone();
GROUND_MAT.onBeforeCompile = sh => {
  sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = `varying vec3 vWPos;
    float gh2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float gvn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(gh2(i), gh2(i + vec2(1., 0.)), f.x), mix(gh2(i + vec2(0., 1.)), gh2(i + vec2(1., 1.)), f.x), f.y); }
    ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    {
      vec2 p = vWPos.xz;
      float grass = smoothstep(.02, .08, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
      float n = gvn(p * .045) * .6 + gvn(p * .12 + 7.3) * .4;
      vec3 warm = diffuseColor.rgb * vec3(1.08, 1.04, .84), cool = diffuseColor.rgb * vec3(.92, .99, 1.04);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(cool, warm, smoothstep(.2, .8, n)), grass);
      diffuseColor.rgb *= mix(.975 + .05 * n, 1., grass);
    }`);
};
// a tuft of grass: a few thin three-sided blades leaning out, two greens. Scenery only (never eaten), so it is cheap and everywhere


/* ---------------- the city layout ----------------
   Not a grid any more. The city is laid out on 4 m cells like the city's boards:
   a ring road round the central plaza, a few winding arterials, and neighbourhoods each with their own street pattern
   (a loop of houses, a market cross with a roundabout, a small downtown, a winding park lane, a campus cul-de-sac),
   joined to the rest with chapter-2 style street planning and a few short loops. Roads are drawn chapter-1 style:
   rounded corners, kerbs, sidewalks, dashed centre lines, zebra crossings and little roundabouts where 2x2 roads meet. */
let city = null;                                         // per game: {objs, movers, debris, hash, ...}
function hashAdd(o) { const k = hkey(Math.floor(o.x / CS), Math.floor(o.z / CS)); let a = city.hash.get(k); if (!a) city.hash.set(k, a = []); a.push(o); o.hk = k; }
function hashMove(o) { const k = hkey(Math.floor(o.x / CS), Math.floor(o.z / CS)); if (k === o.hk) return; const a = city.hash.get(o.hk); if (a) { const i = a.indexOf(o); if (i >= 0) a.splice(i, 1); } hashAdd(o); }
// things the frenzy magnet lifted: once they are no longer being pulled they drop back to the ground
const floaters = new Set();
function settleFloaters(dt) {
  for (const o of floaters) {
    if (!o.alive) { floaters.delete(o); continue; }
    if (o.pulledAt === G.frame) continue;
    o.y = Math.max(0, (o.y || 0) - dt * 4); setInst(o);
    if (o.y === 0) { floaters.delete(o); hashMove(o); }
  }
}
/* --- building the city for one game --- */
const ZONE_FILL = {start: '#b1b456', down: '#ccbcad', market: '#e1bb9a', houses: '#b4b764', park: '#aeb152', campus: '#cccd97', yard: '#b3b65d', edge: '#a2a454', plaza: '#decab9'};
// pre: a city planned elsewhere (the multiplayer server sends one); without it a new one is planned here
function buildCity(pre) {
  hdClear();   floaters.clear(); everReset();
  if (city) { city.meshes.forEach(m => { world.remove(m); m.dispose && m.dispose(); }); city.debris.forEach(d => world.remove(d.m)); if (city.ground) { world.remove(city.ground); city.ground.children.forEach(m => m.geometry.dispose()); } }
  city = {objs: [], movers: [], debris: [], hash: new Map(), meshes: [], ground: null, start: null};
  const pl = pre || cityPlan(LITE), {lay, kept} = pl; Object.assign(city, {lay, start: pl.start, startCell: pl.startCell, ponds: pl.ponds, plazas: pl.plazas, primaryCells: pl.primaryCells});
  // one instanced mesh per kind and per chunk of the city (3x3), so chunks out of view are not drawn at all;
  // things that move (people, traffic) get one mesh per kind for the whole city
  const NCH = 3, CW = L / NCH, chunkOf = p => p[5] ? 'm' : Math.min(NCH - 1, Math.floor((p[1] + H) / CW)) + ',' + Math.min(NCH - 1, Math.floor((p[2] + H) / CW));
  const per = new Map(); kept.forEach(p => { const key = p[0] + '|' + chunkOf(p); (per.get(key) || per.set(key, []).get(key)).push(p); });
  city.chunks = [];
  per.forEach((list, key) => {
    const [id, ch] = key.split('|'), k = KINDS[id], im = new THREE.InstancedMesh(k.geo, MAT, list.length);
    if (ch !== 'm') { const [cx, cz] = ch.split(',').map(Number), c = new THREE.Vector3(-H + (cx + .5) * CW, k.h / 2, -H + (cz + .5) * CW); city.chunks.push({im, h: k.h, sphere: new THREE.Sphere(c, CW * .75 + k.h / 2 + 2)}); }
    im.castShadow = !LITE; im.receiveShadow = !LITE; im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    list.forEach((p, n) => {
      const o = {k, im, n, id: p[6], x0: p[1], z0: p[2], x: p[1], z: p[2], ry: p[3], sc: p[4], s: k.s * p[4], alive: true, mov: p[5] ? {...p[5], wt: rnd(0, 3), vx: 0, vz: 0, stop: 0} : null};
      if (o.mov && o.mov.t === 'drive') { if (!pre) { o.mov.to = nextCell(o.mov.cell, o.mov.from, lay.road); placeCar(o); } }
      setInst(o); city.objs.push(o); if (o.mov) city.movers.push(o); else hashAdd(o);
    });
    world.add(im); city.meshes.push(im);
  });
  city.landmarks = city.objs.filter(o => o.k.landmark); city.gone = []; city.pops = [];
  city.cars = city.movers.filter(o => o.mov.t === 'drive'); city.cars.forEach((o, k) => { o.uid = k; });
  const grp = new Map(); city.movers.forEach(o => { if (o.mov.t !== 'walk') return; const k = o.mov.x0 + ',' + o.mov.z0; (grp.get(k) || grp.set(k, []).get(k)).push(o); o.mov.grp = grp.get(k); });
  if (!pl.bare) { city.ground = makeGround(lay); world.add(city.ground); }
}
// where a thing is drawn: in its kind's mesh, or, while it is big on screen, in the kind's detailed one
function setInst(o) { _m4.compose(_v.set(o.x, o.y || 0, o.z), _q.setFromEuler(_e.set(o.tilt || 0, o.ry, 0)), _s3.set(o.sc, o.sc, o.sc)); const im = o.hd ? o.hd.im : o.im; im.setMatrixAt(o.hd ? o.hi : o.n, _m4); im.instanceMatrix.needsUpdate = true; }
function hideInst(o) { if (o.hd) hdLeave(o); else noInst(o); }
function noInst(o) { _m4.makeScale(0, 0, 0); o.im.setMatrixAt(o.n, _m4); o.im.instanceMatrix.needsUpdate = true; }
const HDS = {pools: new Map(), turn: 0, k: 1, ease: 1, tris: 0, acc: 0, n: 0}, HD_TRIS = LITE ? 70000 : 260000, HD_PX = LITE ? 10 : 6;   // the most triangles they may add up to; how big (half its height, in pixels) a thing is drawn in detail
function hdClear() { HDS.pools.forEach(p => { if (p.im) { world.remove(p.im); p.im.dispose(); } }); HDS.pools.clear(); }
function hdJoin(o) {
  let p = HDS.pools.get(o.k); if (!p) HDS.pools.set(o.k, p = {im: null, cap: 0, list: [], tris: hiOf(o.k).attributes.position.count / 3});
  if (p.list.length === p.cap) {   // full (or new): one twice the size
    const old = p.im, im = p.im = new THREE.InstancedMesh(hiOf(o.k), MAT, p.cap = Math.max(8, p.cap * 2)); im.castShadow = im.receiveShadow = !LITE; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (old) { im.instanceMatrix.array.set(old.instanceMatrix.array); world.remove(old); old.dispose(); } world.add(im);
  }
  noInst(o); o.hd = p; o.hi = p.list.push(o) - 1; p.im.count = p.list.length; p.im.visible = true; setInst(o);
}
function hdLeave(o) {   // the last one takes its place
  const p = o.hd, z = p.list.pop(), a = p.im.instanceMatrix.array; if (z !== o) { p.list[o.hi] = z; a.copyWithin(o.hi * 16, z.hi * 16, z.hi * 16 + 16); z.hi = o.hi; }
  o.hd = null; p.im.count = p.list.length; p.im.visible = p.list.length > 0; p.im.instanceMatrix.needsUpdate = true;
}
// once a frame, for a third of the things: which of them are near enough to be drawn in detail. At most one model is built in a frame
function hdPass() {
  const cam = camera.position, px = innerHeight / 2 / Math.tan(camera.fov * Math.PI / 360), need = HD_PX * HDS.k * HDS.ease, objs = city.objs; let made = false;
  for (let i = HDS.turn = (HDS.turn + 1) % 3; i < objs.length; i += 3) {
    const o = objs[i]; if (!o.alive) continue; const h = Math.max(o.s, o.k.h * o.sc * .5), dx = o.x - cam.x, dy = (o.y || 0) + h - cam.y, dz = o.z - cam.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const on = h * px > d * need * (o.hd ? .85 : 1) && (d < h * 3 || _fr.intersectsSphere(_rs.set(_v.set(o.x, (o.y || 0) + h, o.z), h * 2)));
    if (on === !!o.hd) continue; if (!on) { hdLeave(o); setInst(o); continue; }
    if (!o.k.hi) { if (made) continue; made = true; } hdJoin(o);
  }
  if (HDS.turn) return; let t = 0; HDS.pools.forEach(p => { t += p.list.length * p.tris; }); HDS.tris = t;   // too many: only the bigger ones; room to spare: smaller ones too
  if (t > HD_TRIS) HDS.k *= Math.min(1.5, Math.sqrt(t / HD_TRIS) + .03); else if (HDS.k > 1 && t < HD_TRIS * .7) HDS.k = Math.max(1, HDS.k * .97);
}
const UP = new THREE.Vector3(0, 1, 0);

/* ground: real flat geometry (crisp at any size). Kerb, sidewalk and asphalt are drawn per street cell as a rounded
   square plus an arm towards each joining street, city chapter 1 style, so corners come out rounded */
const PLANE = new THREE.PlaneGeometry(1, 1), DISC = new THREE.CircleGeometry(1, LITE ? 40 : 64);
const RSQ = {};
function rsqGeo(w, r) { const k = w + '|' + r; if (RSQ[k]) return RSQ[k]; const s = new THREE.Shape(), h = w / 2; s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r); s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h); s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r); s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h); return RSQ[k] = new THREE.ShapeGeometry(s, LITE ? 5 : 10); }
const flat = (x, z, w, d, y, c, a = 0) => part(PLANE, c, [x, y, z], [-Math.PI / 2, 0, a], [w, d, 1]);
const disc = (x, z, rx, rz, y, c, a = 0) => part(DISC, c, [x, y, z], [-Math.PI / 2, 0, a], [rx, rz, 1]);
const rsq = (x, z, w, r, y, c) => part(rsqGeo(w, r), c, [x, y, z], [-Math.PI / 2, 0, 0], [1, 1, 1]);
function makeGround(lay) {
  const {road, zone, blocks} = lay, parts = [], Y0 = .01, Y1 = .03, Y2 = .05, Y3 = .07, Y4 = .09, Y5 = .11;
  const isR = (r, c) => inG(r, c) && road[cid(r, c)] === 1;
  for (let i = 0; i < NC * NC; i++) if (!road[i]) parts.push(flat(cellX(i % NC), cellX(i / NC | 0), S + .02, S + .02, Y0, ZONE_FILL[zone[i]] || ZONE_FILL.yard));
  const shape = (r, c, w, rad, y, col) => {
    const x = cellX(c), z = cellX(r); parts.push(rsq(x, z, w, rad, y, col));
    D4.forEach(([a, b]) => { if (!isR(r + a, c + b)) return; parts.push(flat(x + b * S / 4, z + a * S / 4, b ? S / 2 : w, a ? S / 2 : w, y, col)); });
  };
  for (let i = 0; i < NC * NC; i++) if (road[i]) { const r = i / NC | 0, c = i % NC; shape(r, c, KBW, .7, Y1, '#b9b2a2'); shape(r, c, SWW, .62, Y2, '#d7d0c0'); shape(r, c, ASW, .06, Y3, '#997d62'); }
  // kerb stones: a low raised strip all along the edge of the tarmac (each arm's two sides, and each side with no arm)
  const KH = .14, KW = .16, kerb = (x, z, w, d) => parts.push(part(PRIM.box, '#d1cab9', [x, KH / 2, z], [0, 0, 0], [w, KH, d]));
  for (let i = 0; i < NC * NC; i++) {
    if (!road[i]) continue;
    const r = i / NC | 0, c = i % NC, x = cellX(c), z = cellX(r), A = ASW / 2, E = S / 2, inBlockCorner = (a, b) => isR(r + a, c) && isR(r, c + b) && isR(r + a, c + b);
    D4.forEach(([a, b]) => {
      if (isR(r + a, c + b)) { // the arm's two sides, from the centre square out to the cell edge
        for (const s2 of [-1, 1]) { if (inBlockCorner(a || s2, b || s2)) continue; const m = (A + E) / 2, L2 = E - A; kerb(x + (b ? b * m : s2 * (A + KW / 2)), z + (a ? a * m : s2 * (A + KW / 2)), b ? L2 : KW, a ? L2 : KW); }
      } else kerb(x + b * (A + KW / 2), z + a * (A + KW / 2), b ? KW : 2 * A + 2 * KW, a ? KW : 2 * A + 2 * KW);
    });
  }
  // roundabout islands where a 2x2 of street meets
  blocks.forEach(([r, c]) => { const x = cellX(c) + S / 2, z = cellX(r) + S / 2; parts.push(rsq(x, z, 1.7, .5, Y4, '#b9b2a2'), rsq(x, z, 1.55, .45, Y4 + .01, '#d7d0c0'), rsq(x, z, 1.2, .35, Y5, '#9da044')); });
  // markings, city style: dashed centre lines on plain streets; one zebra crossing on each arm leaving a junction
  // (two junctions side by side share a single crossing on the edge between them); round a 2x2 roundabout, a dashed
  // lane ring about its island, and crossings on the roads leading out of it
  const blockOf = new Int32Array(NC * NC).fill(-1);
  blocks.forEach(([br, bc], k) => { for (const [dr, dc] of [[0, 0], [0, 1], [1, 0], [1, 1]]) blockOf[cid(br + dr, bc + dc)] = k; });
  const deg = i => { const r = i / NC | 0, c = i % NC; return D4.filter(([a, b]) => isR(r + a, c + b)).length; };
  const isJ = i => blockOf[i] >= 0 || deg(i) >= 3;
  const zebra = (x, z, a, b, at) => { for (let q = 0; q < 5; q++) { const o = -1 + q * .5; parts.push(flat(x + (b ? b * at : o), z + (a ? a * at : o), b ? .5 : .24, a ? .5 : .24, Y4, '#f8f1e2')); } };
  for (let i = 0; i < NC * NC; i++) {
    if (!road[i]) continue;
    const r = i / NC | 0, c = i % NC, x = cellX(c), z = cellX(r);
    D4.forEach(([a, b]) => {
      if (!isR(r + a, c + b)) return; const j = cid(r + a, c + b);
      if (!isJ(i)) { for (const t of [.55, 1.55]) parts.push(flat(x + b * t, z + a * t, b ? .6 : .12, a ? .6 : .12, Y4, '#f8f1e2')); return; }   // a plain street: centre dashes
      if (!isJ(j)) zebra(x, z, a, b, 1.65);                                                    // leaving the junction onto a plain street
      else if (blockOf[i] >= 0 && blockOf[i] === blockOf[j]) return;                           // inside a roundabout: the ring below
      else if (i < j) zebra(x, z, a, b, 2);                                                    // junction next to junction: one crossing, on the shared edge
    });
  }
  // round each roundabout island (city chapter 1): a crossing from the island out to the pavement in the middle of
  // each side, and the lane line round the island as L-shaped corners. Measured so nothing touches:
  // island kerb to 0.85, lane line on the street centres at 2, tarmac edge at 3.3
  blocks.forEach(([r, c]) => {
    const cx = cellX(c) + S / 2, cz = cellX(r) + S / 2, h = S / 2, W = '#f8f1e2';
    for (const s2 of [-1, 1]) {
      for (let k = 0; k < 8; k++) { const t = s2 * (1.08 + k * .3);                                     // the four crossings: island -> pavement
        parts.push(flat(cx, cz + t, .44, .13, Y4, W), flat(cx + t, cz, .13, .44, Y4, W)); }
    }
    // the lane L only where a corner just bends round (its street links to nothing but its two neighbours in the roundabout);
    // a corner that is also a junction with streets leading away gets no lane line, as on a real crossroads
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      if (deg(cid(r + (sz > 0 ? 1 : 0), c + (sx > 0 ? 1 : 0))) !== 2) continue;
      for (const m of [1.55, .9]) parts.push(flat(cx + sx * m, cz + sz * h, .4, .12, Y4, W), flat(cx + sx * h, cz + sz * m, .12, .4, Y4, W));
    }
  });
  // ponds, and the plazas round the central tower and Primary
  (city.ponds || []).forEach(([x, z]) => parts.push(disc(x, z, 1.55, 1.25, Y1, '#c2bcad', .3), disc(x, z, 1.4, 1.1, Y2, '#709ead', .3), disc(x, z, 1.2, .9, Y3, '#92bcca', .3)));
  const mc = cellX(lay.M0) + S / 2; parts.push(disc(mc, mc, 3.9, 3.9, Y1, '#f8f1e2'), disc(mc, mc, 3.7, 3.7, Y2, '#f4dbd7'));
  (city.plazas || []).forEach(cells => { const i = cells[0], x = cellX(i % NC) + S / 2, z = cellX(i / NC | 0) + S / 2; parts.push(rsq(x, z, 7.4, 1.2, Y1, '#f2e5d9'), rsq(x, z, 6, 1, Y2, '#f4dbd7')); });
  const ground = new THREE.Mesh(merge(parts), LITE ? MAT : GROUND_MAT); ground.receiveShadow = !LITE;
  // the city stands on a thick slab of earth, like a diorama on a table
  const slab = new THREE.Mesh(rboxGeo(L + .8, 2.4, L + .8, 1.2).clone(), MAT);
  { const g = slab.geometry, pos = g.attributes.position, nor = (g.computeVertexNormals(), g.attributes.normal), col = new Float32Array(pos.count * 3), cT = lin('#a1a356'), cS = lin('#957153'), cG = lin('#8e904b');
    for (let k = 0; k < pos.count; k++) { const y = pos.getY(k), cc = nor.getY(k) > .55 ? cT : y > .9 ? cG : cS; col[k * 3] = cc.r; col[k * 3 + 1] = cc.g; col[k * 3 + 2] = cc.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
  slab.position.y = -1.2; slab.receiveShadow = !LITE;
  const grp = new THREE.Group(); grp.add(ground, slab); return grp;
}

/* ---------------- scenery outside the city: built once, never edible ----------------
   North: wooded hills under the city's pointed grey peaks with snow caps. West: rice terraces. South: flower meadows.
   East: a lake with sandy shores, peaks behind it. The land sits a little below the city slab, so the city reads as a diorama. */
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const noise2 = (x, z) => (Math.sin(x * .11) + Math.sin(z * .13 + 1.7) + Math.sin((x + z) * .07 + .5) + Math.sin((x - z) * .19) * .6) / 3.6;
const IN = H + 2, LAKE = {x: H + 2 + 26, a: 22, b: H * .8}, LAND_Y = -1.4;                                       // where the land starts to rise
function landAt(x, z) {
  const dd = Math.max(Math.abs(x), Math.abs(z)) - IN, len = Math.hypot(x, z) || 1, ux = x / len, uz = z / len;
  if (dd <= 0) return {h: -.04, w: [0, 0, 0, 0], dd};
  const n = noise2(x, z), n2 = noise2(z * 1.7 + 40, x * 1.7 - 20);
  const wN = Math.max(0, -uz) ** 2, wS = Math.max(0, uz) ** 2, wE = Math.max(0, ux) ** 2, wW = Math.max(0, -ux) ** 2, tot = wN + wS + wE + wW;
  const hN = smooth(dd, 1, 30) * (7 + 4 * n) + smooth(dd, 0, 6) * 1;
  const hW = Math.floor((smooth(dd, 1, 35) * (12 + 5 * n)) / 1.6) * 1.6;          // terraces: the height comes in steps
  const hS = smooth(dd, 1, 30) * (4 + 4 * n) + smooth(dd, 45, 100) * 16;
  const lk = ((x - LAKE.x) / LAKE.a) ** 2 + (z / LAKE.b) ** 2 + n2 * .25;          // an egg-shaped lake with a wobbly shore
  const hE = lk < 1 ? -.2 - 1.4 * smooth(1 - lk, 0, .12) : .35 * smooth(dd, 0, 4) + smooth(lk, 1.3, 3) * (smooth(dd, 45, 85) * (18 + 10 * n) + Math.max(0, n2) * 2);
  return {h: (hN * wN + hS * wS + hE * wE + hW * wW) / tot, w: [wN / tot, wS / tot, wE / tot, wW / tot], dd, n, n2, lk};
}
const sceneryParts = []; let TERR = null;   // the countryside mesh (its self-shadowing is switched off for the far end shot)
function makeScenery() {
  const grp = new THREE.Group(), R = IN + (LITE ? 95 : 150), cell = LITE ? 4.5 : 2.4, seg = Math.ceil(R * 2 / cell), c0 = -R;
  // the hills: a grid of heights, each point with its own colour, so the slopes and the colours run into each other smoothly
  const M = seg + 1, pos = new Float32Array(M * M * 3), nor = new Float32Array(M * M * 3), col = new Float32Array(M * M * 3), idx = [], lands = [], c = new THREE.Color(), c2 = new THREE.Color();
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) lands.push(landAt(c0 + i * cell, c0 + j * cell));
  const hAt = (i, j) => lands[Math.min(seg, Math.max(0, j)) * M + Math.min(seg, Math.max(0, i))].h, PAL = Object.fromEntries(Object.entries({water: '#709ead', sand: '#ebdab2', sand2: '#e4d2aa', snow: '#f8f1e2', bank: '#9ea154', rice: '#d5d881', rice2: '#bcc05c', rock: '#af9982', rock2: '#a58c72', grass: '#a1a356', grass2: '#b2b562'}).map(([k, v]) => [k, lin(v)]));
  for (let j = 0, a = 0; j < M; j++) for (let i = 0; i < M; i++, a++) {
    const L0 = lands[a], h = L0.h, x = c0 + i * cell, z = c0 + j * cell, gx = hAt(i + 1, j) - hAt(i - 1, j), gz = hAt(i, j + 1) - hAt(i, j - 1), steep = Math.hypot(gx, gz) / 2 * 3.6 / cell, l = Math.hypot(gx, 2 * cell, gz), t = .5 + .3 * Math.sin(x * .21 + z * .08) + .2 * Math.sin(z * .33 - x * .12 + 2), [, , wE, wW] = L0.w;
    if (h < -.6) c.copy(PAL.water);
    else if (wE > .4 && L0.lk < 1.3 && h < 1) c.copy(PAL.sand).lerp(PAL.sand2, t);                 // sandy shore
    else if (h > 22 + (L0.n || 0) * 4) c.copy(PAL.snow);
    else if (wW > .55 && h > .5 && h < 15) c.copy(steep > 1.2 ? PAL.bank : Math.round(h / 1.6) % 2 ? PAL.rice : PAL.rice2);   // rice terraces: ripe and young rice in steps
    else c.copy(PAL.grass).lerp(PAL.grass2, t).lerp(c2.copy(PAL.rock).lerp(PAL.rock2, t), Math.max(smooth(h, 10, 14), smooth(steep, 3, 5)));
    pos.set([x, h, z], a * 3); nor.set([-gx / l, 2 * cell / l, -gz / l], a * 3); col.set([c.r, c.g, c.b], a * 3);
    if (i === seg || j === seg || (Math.max(Math.abs(x), Math.abs(x + cell)) < H - 1 && Math.max(Math.abs(z), Math.abs(z + cell)) < H - 1)) continue;   // under the city
    idx.push(a, a + M, a + 1, a + 1, a + M, a + M + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
  { const terr = new THREE.Mesh(g, LITE ? MAT : GROUND_MAT); terr.receiveShadow = !LITE; grp.add(terr); TERR = terr; }
  // the lake's surface and a far ground plane under everything
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshLambertMaterial({color: lin('#92bcca')}));
  water.rotation.x = -Math.PI / 2; water.scale.set(LAKE.a * 1.5, LAKE.b * 1.5, 1); water.position.set(LAKE.x, -.35, 0); grp.add(water);
  const far = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshLambertMaterial({color: lin('#a1a356')}));
  far.rotation.x = -Math.PI / 2; far.position.y = -2; grp.add(far);
  // trees, bushes and rocks on the land, merged into one mesh
  const parts = [], place = (geo, x, y, z, sc, ry) => { const p = geo.clone(); _m4.compose(_v.set(x, y, z), _q.setFromAxisAngle(UP, ry), _s3.set(sc, sc, sc)); p.applyMatrix4(_m4); Object.keys(p.attributes).forEach(k => { if (k !== 'position' && k !== 'normal' && k !== 'color') p.deleteAttribute(k); }); parts.push(p); };
  const rock = merge([Sp(1, .7, 1.1, 0, .3, 0, '#af9982', true), Sp(.6, .5, .6, .8, .2, .3, '#a58c72', true)]);
  const boat = merge([Bx(1.6, .3, .6, 0, .15, 0, '#c28550'), Bx(.08, 1.2, .08, 0, .8, 0, '#8f6642'), Bx(.05, .9, .7, .1, .85, 0, '#f8f1e2', 0, 0, .1)]);
  let placed = 0, tries = 0; const want = LITE ? 110 : 520;
  while (placed < want && tries++ < want * 8) {
    // most trees close to town, where you actually see them
    const a = rnd(0, Math.PI * 2), ca = Math.cos(a), sa = Math.sin(a), m = Math.max(Math.abs(ca), Math.abs(sa)), rr = IN + 1 + Math.pow(Math.random(), 1.7) * (R - IN - 10);
    const x = ca / m * rr + rnd(-3, 3), z = sa / m * rr + rnd(-3, 3), L0 = landAt(x, z);
    if (L0.dd < 1.5 || L0.h < .05) continue;
    const [wN, wS, wE, wW] = L0.w, h = L0.h;
    if (wW > .6 && Math.random() < .85) continue;            // keep the terraces open
    if (h > 14) { if (Math.random() < .15) { place(rock, x, h - .2, z, rnd(1.5, 3.5), rnd(0, 6)); placed++; } continue; }
    const sc = rnd(1.4, 2.6) + Math.min(2.5, L0.dd / 40);
    if (h > 6 || wN > .5) place(Math.random() < .5 ? KINDS.pine.geo : KINDS.pine2.geo, x, h - .1, z, sc, rnd(0, 6));
    else if (Math.random() < .22) place(KINDS.bush.geo, x, h - .05, z, sc * .9, rnd(0, 6));
    else if (Math.random() < .1) place(rock, x, h - .1, z, rnd(.6, 1.4), rnd(0, 6));
    else place(KINDS.tree.geo, x, h - .1, z, sc, rnd(0, 6));
    placed++;
  }
  // a thick belt of woods right outside town, the part players actually roll past
  for (let k = 0; k < (LITE ? 90 : 320); k++) {
    const a = rnd(0, Math.PI * 2), ca = Math.cos(a), sa = Math.sin(a), m = Math.max(Math.abs(ca), Math.abs(sa)), rr = IN + .8 + Math.pow(Math.random(), 1.4) * 16;
    const x = ca / m * rr, z = sa / m * rr, L0 = landAt(x, z);
    if (L0.h < .05 || (L0.w[3] > .6 && Math.random() < .7) || (L0.w[2] > .5 && L0.lk < 1.6)) continue;
    const sc = rnd(1.3, 2.4), r = Math.random();
    place(r < .45 ? KINDS.pine.geo : r < .85 ? KINDS.tree.geo : KINDS.bush.geo, x, L0.h - .1, z, sc, rnd(0, 6));
  }
  // flower patches and little bush clumps in the meadows near town
  for (let k = 0; k < (LITE ? 10 : 44); k++) {
    const a = rnd(0, Math.PI * 2), ca = Math.cos(a), sa = Math.sin(a), m = Math.max(Math.abs(ca), Math.abs(sa)), rr = IN + rnd(1.5, 26), cx = ca / m * rr, cz = sa / m * rr, L0 = landAt(cx, cz);
    if (L0.h < .05 || L0.h > 6 || L0.w[3] > .6) continue;
    const kd = KINDS[pick(['flowerY', 'flowerY', 'bush'])];
    for (let q = 0; q < 16; q++) { const x = cx + rnd(-3, 3), z = cz + rnd(-3, 3), h = landAt(x, z).h; if (h > .05) place(kd.geo, x, h - .05, z, kd.id === 'bush' ? rnd(1, 1.6) : rnd(3, 4.5), rnd(0, 6)); }
  }
  for (let k = 0; k < 6; k++) { const z = rnd(-LAKE.b * .7, LAKE.b * .7), x = LAKE.x + rnd(-LAKE.a * .6, LAKE.a * .6); if (landAt(x, z).h < -1) place(boat, x, -.35, z, 1.4, rnd(0, 6)); }

  // the city's mountains: a base ring, a ridge ring, a shoulder ring and a blunt apex; the snowy ones get a zig-zag snow line
  const seeded = n => { let v = n * 9301 + 49297; return () => { v = (v * 9301 + 49297) % 233280; return v / 233280; }; };
  const peak = (seed, seg, snow, x, y, z, Rr, Hh, rot, rockC) => {
    const Rn = seeded(seed), V = (a, b, c2) => new THREE.Vector3(a, b, c2), Pp = [], Q = [], T = [], off = Rn() * 6, pos2 = [], cols = [];
    for (let k = 0; k < seg; k++) {
      const a = off + (k + (Rn() - .5) * .25) / seg * Math.PI * 2, r = .92 + Rn() * .14; Pp.push(V(Math.cos(a) * r, 0, Math.sin(a) * r));
      const a2 = a + (Rn() - .5) * .18, r2 = r * (.6 + Rn() * .07); Q.push(V(Math.cos(a2) * r2, .44 + Rn() * .06, Math.sin(a2) * r2));
      const a3 = a2 + (Rn() - .5) * .15, r3 = r * (.27 + Rn() * .05); T.push(V(Math.cos(a3) * r3, .8 + Rn() * .05, Math.sin(a3) * r3));
    }
    const A = V((Rn() - .5) * .06, 1, (Rn() - .5) * .06), cR = lin(rockC), cS = lin('#f8f1e2');
    const tri = (cc, a, b, c3) => { const nn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c3, a)), m = V((a.x + b.x + c3.x) / 3, 0, (a.z + b.z + c3.z) / 3); (nn.dot(m) < 0 ? [a, c3, b] : [a, b, c3]).forEach(v => { pos2.push(v.x, v.y, v.z); cols.push(cc.r, cc.g, cc.b); }); };
    for (let k = 0; k < seg; k++) {
      const k2 = (k + 1) % seg; tri(cR, Pp[k], Pp[k2], Q[k2]); tri(cR, Pp[k], Q[k2], Q[k]);
      if (snow) { const S1 = Q[k].clone().lerp(T[k], .45), S2 = Q[k2].clone().lerp(T[k2], .45), Mm = Q[k].clone().lerp(Q[k2], .5).lerp(T[k].clone().lerp(T[k2], .5), .12); tri(cR, Q[k], Q[k2], Mm); tri(cR, Q[k], Mm, S1); tri(cR, Q[k2], S2, Mm); tri(cS, S1, Mm, T[k]); tri(cS, Mm, S2, T[k2]); tri(cS, Mm, T[k2], T[k]); }
      else { tri(cR, Q[k], Q[k2], T[k2]); tri(cR, Q[k], T[k2], T[k]); }
      tri(snow ? cS : cR, T[k], T[k2], A);
    }
    // every face is cut into smaller ones and the rock roughened, the same way at every shared point, so no gaps open
    const N = LITE ? 2 : 4, fine = [], fcol = [], rough = v => { const q = Math.sin(9 * v.x + 4 * v.y + seed) * Math.sin(8 * v.z - 7 * v.y) * .5 + Math.sin(19 * v.x - 11 * v.z) * Math.sin(17 * v.y + 13 * v.z + seed) * .3, k = 1 + q * .1; return [v.x * k, v.y + q * .03 * Math.min(1, v.y * 3), v.z * k]; };
    for (let i = 0; i < pos2.length; i += 9) { const [a, b, d] = [0, 3, 6].map(k => V(pos2[i + k], pos2[i + k + 1], pos2[i + k + 2])), at = (u, v) => rough(V(0, 0, 0).addScaledVector(a, 1 - (u + v) / N).addScaledVector(b, u / N).addScaledVector(d, v / N)), put = (...q) => q.forEach(([u, v]) => { fine.push(...at(u, v)); fcol.push(cols[i], cols[i + 1], cols[i + 2]); });
      for (let u = 0; u < N; u++) for (let v = 0; v < N - u; v++) { put([u, v], [u + 1, v], [u, v + 1]); if (u + v < N - 1) put([u + 1, v], [u + 1, v + 1], [u, v + 1]); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(fine, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(fcol, 3));
    _m4.compose(_v.set(x, y, z), _q.setFromAxisAngle(UP, rot), _s3.set(Rr, Hh, Rr)); g.applyMatrix4(_m4); parts.push(crease(g, .75));
  };
  const ROCK = ['#889498', '#9aa5a9', '#7f8b8f', '#8d989b'];
  // [x, z, radius, height, rock colour, snow]: a staggered range in the north, peaks behind the lake, a few on the far sides
  const MOUNTS = [[-70, -IN - 30, 17, 26, 0, 0], [-34, -IN - 52, 26, 44, 2, 1], [-4, -IN - 26, 15, 22, 1, 0], [30, -IN - 46, 24, 40, 3, 1], [64, -IN - 28, 16, 25, 0, 0], [100, -IN - 50, 22, 34, 2, 1], [-104, -IN - 44, 20, 30, 1, 1],
    [IN + 66, -36, 17, 26, 0, 0], [IN + 78, 14, 22, 36, 2, 1], [IN + 60, 56, 14, 20, 3, 0], [-IN - 46, 72, 15, 22, 3, 0], [-IN - 64, -24, 18, 28, 0, 1], [40, IN + 70, 16, 22, 1, 0]];
  MOUNTS.forEach(([x, z, Rr, Hh, v, snow], k) => {
    const y = landAt(x, z).h - .6, Rn = seeded(k + 40);
    peak(v * 7 + 3 + k, 7, !!snow, x, y, z, Rr, Hh, k * 1.3, ROCK[v]);
    for (let j = 0; j < 1 + (Rn() < .5); j++) { const a = Rn() * 6.28, d = Rr * (.5 + Rn() * .15); peak(k * 5 + j + 11, 6, false, x + Math.cos(a) * d, y, z + Math.sin(a) * d, Rr * (.45 + Rn() * .12), Hh * (.42 + Rn() * .12), Rn() * 6, ROCK[(v + 1 + j) % 4]); }
    for (let q = 0; q < (LITE ? 5 : 22); q++) { const a = Rn() * 6.28, d = Rr * (1 + Rn() * .45), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, L0 = landAt(px, pz); if (L0.h > -.1) place(Rn() < .5 ? KINDS.pine.geo : KINDS.pine2.geo, px, L0.h - .1, pz, rnd(2.2, 3.4), Rn() * 6); }
  });
  // split the trees and rocks into 8 slices round the city, so slices out of view are skipped
  const slices = Array.from({length: 8}, () => []);
  parts.forEach(p => { p.computeBoundingBox(); const c = p.boundingBox.getCenter(new THREE.Vector3()); slices[Math.floor(((Math.atan2(c.z, c.x) + Math.PI) / (Math.PI * 2)) * 8) % 8].push(p); });
  slices.forEach(list => { if (!list.length) return; const m = new THREE.Mesh(merge(list), MAT); m.geometry.computeBoundingSphere(); m.userData.sphere = m.geometry.boundingSphere.clone(); m.userData.sphere.center.y += LAND_Y; m.frustumCulled = false; sceneryParts.push(m); grp.add(m); });
  rock.dispose(); boat.dispose();
  grp.position.y = LAND_Y; return grp;
}
const SCENERY = makeScenery(); scene.add(SCENERY);

/* ---------------- rolling balls: the player and the rivals ---------------- */
const UPV = new THREE.Vector3(0, 1, 0), BALLGEO = new THREE.SphereGeometry(1, LITE ? 40 : 72, LITE ? 28 : 48);
const RIVALS = [['Teal Ball', '#52cdc9', '#429d9a'], ['Gold Ball', '#e68835', '#ce701d'], ['Sky Ball', '#93c3d4', '#6c9fb0'], ['Green Ball', '#739346', '#577132']];
// each rival keeps to a size band relative to you, all game long: two are usually prey, one is about your size,
// one is the bully. They still grow by eating, but no faster than their band, and when food runs out they are
// topped up slowly towards it, so late in the game there is always something to hunt and something to dodge
const RIVAL_BAND = [.6, .75, 1.55, 1.85];   // two to hunt; Cache Tím bites, Cache Lá is big enough to swallow you
// Tím and Lá stay above you early, but their ceiling sinks as you grow: from ~24 m a good player can eat every cache
const LA_MAX = 28 / 5;   // Lá tops out at 28 m: you need 35 m (rank S) to eat it
const bandOf = k => k >= 4 ? BOTS[k - 4][4] : k < 2 || k === 3 ? RIVAL_BAND[k] : RIVAL_BAND[k] + (.7 - RIVAL_BAND[k]) * Math.min(1, Math.max(0, k === 2 ? (B.rT * 5 - 14) / 12 : 0));   // Tím keeps up till ~14 m, then fades: eatable from ~20 m
const canSwallow = rv => !EVER && rv.r / B.r >= SWALLOW_Q && !(MP.on && B.shield);   // big enough to swallow you whole (Tím too, though it mostly just teases)
const relOf = rv => { const q = rv.r / B.r; if (MP.on) return q <= 1 / SWALLOW_Q && !rv.shield ? 'prey' : q < BITE_Q ? 'even' : q < SWALLOW_Q || B.shield ? 'bite' : 'eat'; return q <= EAT ? 'prey' : q < BITE_Q ? 'even' : q < SWALLOW_Q || rv.pers === 'tease' || EVER ? 'bite' : 'eat'; };   // Tím only teases: bites, never swallows
function makeBall(color, dark, skin) {
  const ballG = new THREE.Group(), rollG = new THREE.Group(); ballG.add(rollG); world.add(ballG);
  const {geo, mat} = ballLook(skin || 'bowling', color, dark), core = new THREE.Mesh(geo, mat); core.castShadow = !LITE; rollG.add(core);
  const blob = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({color: lin('#3b2316'), transparent: true, opacity: .2, depthWrite: false}));
  blob.rotation.x = -Math.PI / 2; blob.visible = LITE; world.add(blob); // only without real shadows
  return {ballG, rollG, core, mat, blob, color, dark, x: 0, z: 0, vx: 0, vz: 0, r: R0, rT: R0, items: [], tweens: [], eaten: 0, cats: {}, biggest: null, tier: 0, inv: 0, dash: 0, alive: true};
}
function removeBall(e) { if (e.tag) e.tag.remove(); world.remove(e.ballG); world.remove(e.blob); e.mat.dispose(); }
let B = null, rivals = [];
function resetBalls() {
  if (B) removeBall(B); rivals.forEach(removeBall); rivals = [];
  B = makeBall(P.pink, P.deep, ballPick()); B.isPlayer = true;
  B.x = city.start[0]; B.z = city.start[1]; B.lastDrop = 0; B.bumpTip = false; B.combo = 0; B.comboT = 0; B.fever = 0; B.dashCd = 0;
  // four rivals start in other parts of town, some smaller and some bigger than you
  const sizes = [.22, .26, .42, .58], taken = [city.start];   // two you can soon eat, one biter, one that could swallow you
  RIVALS.forEach((rv, k) => {
    // Cache Tím starts a short way from you and comes looking after a few seconds, so there is a chase early on
    const [x, z] = k === 2 ? roadNear(city.start, 9, 15) : roadSpot(taken, k ? 22 : 14); taken.push([x, z]);
    const e = spawnRival(k, x, z, sizes[k]); if (k === 2) e.tired = 4;   // Tím comes out to play early
  });
  G.camD = camDist(); G.moved = 0; G.respawn = [];
}
function spawnRival(k, x, z, r) {
  const [name, col, dark, pers] = k < 4 ? [...RIVALS[k], ['chill', 'chill', 'tease', 'glutton'][k]] : BOTS[k - 4], e = makeBall(col, dark);   // (k 4 and up: the bots of Cache Invalidation)
  e.name = name; e.k = k; e.x = x; e.z = z; e.r = e.rT = e.r0 = r; e.think = 0; e.goal = null; e.tired = 0; e.stuck = 0;
  e.pers = pers; e.hunter = e.pers === 'tease'; e.bitesLeft = bitesFor(e); e.chaseT = 0; e.seekT = 0;
  // a little load already stuck on, sized to the ball, so it looks like it has been busy
  const load = (EVER && EV.n ? evAt(EV.n).what.map(w => ek(w[0])) : KIND_LIST).filter(kd => kd.s <= r * .55 && kd.s >= r * .12 && !['primary', 'central'].includes(kd.id));
  for (let n = 0; n < 9 && load.length; n++) { const kd = pick(load), m = new THREE.Mesh(kd.hi || kd.geo, MAT); _d.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(r * .8); m.position.copy(_d); m.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); e.rollG.add(m); e.items.push({m, s: kd.s, label: kd.label, cat: kd.cat, h: kd.h}); }
  e.tag = document.createElement('div'); e.tag.className = 'rtag'; e.tag.style.setProperty('--c', col); $('#tags').appendChild(e.tag);
  rivals.push(e); return e;
}
const PORTRAIT = () => camera.aspect < .8, camDist = () => (4.2 + B.r * (PH ? 9.8 : 7.4)) * (PORTRAIT() ? 1.22 : 1);   // phones held upright see less to the sides: pull back a little, and more as the ball grows
// a street cell at least minD from every point given (as far as can be found)
function roadNear([x0, z0], a, b) {
  if (everWild()) { const q = rnd(0, Math.PI * 2), d = rnd(a, b); return [x0 + Math.cos(q) * d, z0 + Math.sin(q) * d]; }
  const roads = [...city.lay.road.keys()].filter(i => city.lay.road[i]).map(i => [cellX(i % NC), cellX(i / NC | 0)]).filter(([x, z]) => { const d = Math.hypot(x - x0, z - z0); return d >= a && d <= b; });
  return roads.length ? pick(roads) : roadSpot([[x0, z0]], a);
}
function roadSpot(away, minD) {
  if (everWild()) return everSpot(away, minD);
  const roads = [...city.lay.road.keys()].filter(i => city.lay.road[i]); let best = null, bd = -1;
  for (let k = 0; k < 60; k++) { const i = pick(roads), x = cellX(i % NC), z = cellX(i / NC | 0), d = Math.min(...away.map(([a, b]) => Math.hypot(x - a, z - b))); if (d >= minD) return [x, z]; if (d > bd) { bd = d; best = [x, z]; } }
  return best;
}

/* ---------------- game state ---------------- */
const MP = {on: false};   // multiplayer (src/mp.js): on = this city and these balls belong to a match
const G = {mode: 'title', t: DUR, clock: 0, shake: 0, punch: 0, slow: 0, camYaw: Math.PI / 4, camD: 6, ended: 0, sound: store.get('sound', true), moved: 0, respawn: []};
const input = {x: 0, y: 0, active: false, keys: new Set()};

/* ---------------- sound: tiny synth, no files ---------------- */
let AC = null, lastBlip = 0;
function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } } if (AC.state === 'suspended') AC.resume(); return AC; }
function tone(f, dur = .09, type = 'sine', vol = .12, slide = 1.5, delay = 0) {
  if (!G.sound) return; const a = ac(); if (!a) return; const t0 = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(Math.max(40, f * slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.0008, t0 + dur); o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + dur + .03);
}
function noise(dur = .1, vol = .1, freq = 1200, type = 'bandpass', delay = 0) {
  if (!G.sound) return; const a = ac(); if (!a) return; const t0 = a.currentTime + delay, n = Math.ceil(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); src.buffer = buf; f.type = type; f.frequency.value = freq; f.Q.value = .8;
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.0008, t0 + dur); src.connect(f).connect(g).connect(a.destination); src.start(t0); src.stop(t0 + dur + .02);
}
const sfx = {
  eat(s, combo) { const now = performance.now(); if (now - lastBlip < 50) return; lastBlip = now; const f = (1000 / (1 + s * 2.2)) * Math.pow(1.03, Math.min(combo, 24)); tone(f, .08 + s * .05, 'triangle', .1 + Math.min(.08, s * .05), 1.9); },
  bump() { tone(140, .16, 'sine', .22, .55); },
  wall(k) { tone(95, .22, 'sine', .2 + k * .1, .5); tone(620, .12, 'triangle', .05, .7, .02); },
  level() { [523, 659, 784, 1046].forEach((f, k) => tone(f, .14, 'triangle', .12, 1.02, k * .07)); },
  fever() { [392, 523, 659, 784, 1046, 1318].forEach((f, k) => tone(f, .12, 'square', .05, 1.02, k * .05)); },
  splash(k = 1) { noise(.35, .1 + .12 * k, 900, 'lowpass'); noise(.22, .05 + .06 * k, 2400, 'bandpass', .05); tone(260, .3, 'sine', .1 * k, .45, .03); },
  dash() { tone(300, .22, 'sawtooth', .06, 3.2); },
  chomp() { tone(220, .3, 'square', .08, .4); [880, 1175].forEach((f, k) => tone(f, .15, 'triangle', .1, 1.02, .12 + k * .08)); },
  ouch() { tone(420, .25, 'sawtooth', .07, .35); },
  // a real bite: jaws snap, a crunch, a low thud
  whoosh() { noise(1.1, .1, 500, 'lowpass'); noise(.8, .05, 1400, 'bandpass', .15); tone(196, .9, 'sine', .05, .6, .1); },
  bite() { tone(760, .05, 'square', .07, .45); noise(.14, .32, 1800, 'bandpass', .02); tone(120, .22, 'sine', .3, .45, .02); tone(420, .22, 'sawtooth', .05, .4, .09); },
  // a nip (they only grab some of your stuff): a lighter snap and a rustle
  nip() { tone(900, .04, 'square', .05, .5); noise(.09, .18, 2600, 'bandpass', .02); tone(240, .12, 'sine', .14, .6, .02); },
  // two caches knock into each other
  thud(k = 1) { tone(130, .18, 'sine', .22 + .1 * k, .45); noise(.07, .14 * k, 500, 'lowpass'); },
  // swallowed whole: a snap, then a long gulp sliding down, then a boom
  gulp() { tone(700, .06, 'square', .08, .4); noise(.18, .3, 900, 'bandpass', .03); [0, .13, .26].forEach((d, k) => tone(520 - k * 110, .16, 'sine', .2, .45, .12 + d)); tone(80, .6, 'sine', .32, .5, .5); noise(.4, .12, 300, 'lowpass', .5); },
  tick(loud) { tone(loud ? 1250 : 990, .04, 'square', loud ? .035 : .02, 1); },
  end() { [784, 659, 523, 784].forEach((f, k) => tone(f, .2, 'triangle', .12, 1, k * .11)); }
};
const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

/* ---------------- input ----------------
   Touch anywhere (or press the mouse) and a joystick appears right there; drag to steer, let go and it is gone.
   A short push (about 14 px) already means full speed, with aim assist. Double-tap (or the ⚡ button) dashes; a second
   finger can do that while the first one steers. Keyboard: WASD / arrows + Space */
const joy = $('#joy'), joyK = $('#joyK'); let jid = null, jx0 = 0, jy0 = 0, lastTap = 0, lastTapX = 0, lastTapY = 0;   // jid: the pointer holding the joystick
const JOY_R = 38;   // how far the knob travels
G.touch = false;
const joyOff = () => { jid = null; input.active = false; input.x = input.y = 0; joyK.style.transform = ''; joy.hidden = true; };
canvas.addEventListener('pointerdown', e => {
  if (G.mode !== 'play' && G.mode !== 'count') return;
  const now = performance.now();
  const dbl = now - lastTap < 300 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 60 && G.mode === 'play';
  lastTap = now; lastTapX = e.clientX; lastTapY = e.clientY;
  if (jid === null) {
    G.touch = e.pointerType !== 'mouse' || !DESK; input.keys.clear();
    jid = e.pointerId; jx0 = e.clientX; jy0 = e.clientY; input.active = true;
    joy.style.left = jx0 + 'px'; joy.style.top = jy0 + 'px'; joy.hidden = false;
    try { canvas.setPointerCapture(jid); } catch (err) {}
  }
  if (dbl) dash();
  ac();
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerId !== jid) return;
  const dx = e.clientX - jx0, dy = e.clientY - jy0, d = Math.hypot(dx, dy), k = d > JOY_R ? JOY_R / d : 1, m = d < 5 ? 0 : Math.min(1, d / 14) / d;
  input.x = dx * m; input.y = dy * m; joyK.style.transform = `translate(${dx * k}px,${dy * k}px)`;   // the base stays put; the knob stops at the rim
});
['pointerup', 'pointercancel'].forEach(t => canvas.addEventListener(t, e => { if (e.pointerId === jid) joyOff(); }));
const _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2(), _gp = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _hit = new THREE.Vector3();
// aim assist (touch only): bend the heading a little towards the best edible thing just ahead
function assist(wx, wz) {
  if (!G.touch || (!wx && !wz)) return [wx, wz];
  const R = B.r * 3 + 2.2; let best = null, bs = 0;
  forNear(B.x, B.z, R, o => {
    if (!o.alive || o.s > B.r * EAT || o.s < B.r * .06) return; const dx = o.x - B.x, dz = o.z - B.z, d = Math.hypot(dx, dz); if (d < .01 || d > R) return;
    const c = (dx * wx + dz * wz) / d; if (c < .82) return;            // within about 35° of where you are heading
    const sc = c * (o.s + .05) / (d + .5); if (sc > bs) { bs = sc; best = [dx / d, dz / d]; }
  });
  if (!best) return [wx, wz];
  const x = wx * .7 + best[0] * .3, z = wz * .7 + best[1] * .3, m = Math.hypot(x, z) || 1; return [x / m, z / m];
}
const comboWin = () => (G.touch ? 1.35 : 1.05) * (1 + .35 * boost('combo'));
// physical key (e.code) so WASD works on any layout or IME; each key is tracked on its own, so holding W and adding D steers northeast
const MOVE_CODES = {KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright'};
const moveKey = e => MOVE_CODES[e.code] || (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(e.key.toLowerCase()) ? e.key.toLowerCase() : null);
addEventListener('keydown', e => { const m = moveKey(e); if (m) { input.keys.add(m); e.preventDefault(); } if (e.key === ' ' && G.mode === 'play') { dash(); e.preventDefault(); } });
addEventListener('keyup', e => { const m = moveKey(e); if (m) input.keys.delete(m); });
addEventListener('blur', () => input.keys.clear());   // no stuck keys after switching windows
// keyboard shortcuts for testing on a computer: Enter starts or replays, P or Esc pauses and resumes
addEventListener('keydown', e => {
  if (e.repeat) return; const k = e.key.toLowerCase();
  if (k === 'enter' && !veil.hidden) { const b = $('#start') || $('#again') || $('#resume'); if (b) { e.preventDefault(); b.click(); } }
  else if (k === 'p' || k === 'escape') { if (G.mode === 'play') pause(); else if (G.mode === 'pause' && $('#resume')) $('#resume').click(); }
});
const DESK = matchMedia('(hover: hover) and (pointer: fine)').matches;
$('#dashBtn').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); if (G.mode === 'play') dash(); });
function readInput() {
  let x = input.x, y = input.y; const K = input.keys;
  if (K.size) { x = (K.has('arrowright') || K.has('d') ? 1 : 0) - (K.has('arrowleft') || K.has('a') ? 1 : 0); y = (K.has('arrowdown') || K.has('s') ? 1 : 0) - (K.has('arrowup') || K.has('w') ? 1 : 0); }
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  return [x, y];
}
const screenToWorld = (ix, iy) => { const fx = -Math.sin(G.camYaw), fz = -Math.cos(G.camYaw), rx = Math.cos(G.camYaw), rz = -Math.sin(G.camYaw); return [rx * ix + fx * -iy, rz * ix + fz * -iy]; };
const dashWait = () => (B.fever > 0 ? 1 : 2.4) * Math.pow(.82, boost('charge'));   // seconds between two dashes
function dash() {
  if (B.dashCd > 0) return;
  let [ix, iy] = readInput(), [wx, wz] = screenToWorld(ix, iy);
  if (!wx && !wz) { const sp = Math.hypot(B.vx, B.vz); if (sp < .2) return; wx = B.vx / sp; wz = B.vz / sp; }
  const m = Math.hypot(wx, wz); wx /= m; wz /= m;
  const kick = 7 + B.r * 5; B.vx = wx * kick; B.vz = wz * kick; B.dash = .38 * (1 + .25 * boost('dash')); B.dashCd = dashWait();
  sfx.dash(); buzz(15); G.punch = .12;
  const [x, y] = screenOf(B.x, B.r, B.z); for (let k = 0; k < 6; k++) sparkle(x - wx * 30, y + wz * 20, true, 40, 10);
}

/* ---------------- swallowing ---------------- */
const _w = new THREE.Vector3(), _d = new THREE.Vector3(), _iq = new THREE.Quaternion(), _wq = new THREE.Quaternion();
function stick(e, m, s, label, cat, fromWorld, worldQuat, h, big) {
  // the object goes to the spot on the ball's surface facing it, sticking out, keeping its own orientation
  _d.set(fromWorld.x - e.x, Math.max(-.6, (fromWorld.y + h * .4) - e.r) / Math.max(1, e.r), fromWorld.z - e.z);
  if (_d.lengthSq() < 1e-4) _d.set(Math.random() - .5, .3, Math.random() - .5); _d.normalize();
  _w.set(e.x, e.r, e.z).addScaledVector(_d, e.r * .74 + s * .3); _w.y -= h * .3;
  e.rollG.updateMatrixWorld(true); e.rollG.getWorldQuaternion(_iq).invert();
  const to = e.rollG.worldToLocal(_w.clone()), from = e.rollG.worldToLocal(fromWorld.clone());
  m.quaternion.copy(_iq).multiply(worldQuat); m.position.copy(from); e.rollG.add(m);
  e.tweens.push({m, from, to, t: 0, sc: m.scale.x, big});
  e.items.push({m, s, label, cat, h});
  const cap = e.isPlayer ? CAP : 12;
  if (e.items.length > cap || e.items[0].s < e.r * .08) {
    e.items.sort((a, b) => a.s - b.s);
    while (e.items.length > cap || (e.items.length && e.items[0].s < e.r * .08)) { const it = e.items.shift(); e.rollG.remove(it.m); }
  }
}
// what things say when they get rolled up: people and pets are along for the ride, and love it
const SCREAM = {'passengers': ['Give me a ride!', 'Wheee!', "Let's roll!", 'This is fun!', 'Yeee!', 'Wait for me!', 'Purr-fect!', 'Where are we going?'], 'pets': ['Meow~', 'Woof woof!', 'Meow meow~', 'Woof!'], 'cars': ['Beep beep!', 'Hey!'], 'buses': ['Beep beep!'], 'bikes': ['Beep!', 'Screech!'], 'memes': ["We're trending!", 'Put me in the video!', 'So viral!', 'Wheee!'], 'animals': ['Cock-a-doodle-doo!', 'Oink oink!', 'Beee~', 'Coo coo~', 'Cheep cheep!']};
// growth slows down as you get big: quick and lively early on, still a race at the end
const VOICE_BY_LABEL = Object.fromEntries(Object.entries(VOICE).filter(([id]) => KINDS[id] && !id.startsWith('meme')).map(([id, v]) => [KINDS[id].label, v]));
function grow(e, s, label, cat) {
  e.eaten++; e.cats[cat] = (e.cats[cat] || 0) + 1;
  if (!e.biggest || s > e.biggest.s) e.biggest = {s, label};
  e.rT = Math.sqrt(e.rT * e.rT + growK(e) * (MP.on ? catchUp(e.rT, MP.top) : EVER && e.isPlayer ? EV_GAIN : 1) * (e.isPlayer ? 1 + .1 * boost('grow') : 1) * s * s);   // everyone grows by the same rule
  if (!e.isPlayer) { e.rT = Math.min(e.rT, Math.max(e.r0 || .4, B.rT * bandOf(e.k) * 1.08)); if (e.pers === 'glutton') e.rT = Math.min(e.rT, LA_MAX); return; } // a rival never outgrows its band
  // combo: keep eating within a second; 25 in a row starts the frenzy
  B.combo = B.comboT > 0 ? B.combo + 1 : 1; B.comboT = comboWin(); B.maxCombo = Math.max(B.maxCombo || 0, B.combo); showCombo();
  if (COMBO_WORDS[B.combo]) { callout(COMBO_WORDS[B.combo][0], COMBO_WORDS[B.combo][1]); sfx.level(); }
  collect(label); sizePop(); B.pulse = Math.min(.12, .03 + s * .08);
  if ((B.combo === FEVER_AT || (B.combo > FEVER_AT && B.combo % 50 === 0)) && B.fever <= 0) startFever();
  sfx.eat(s, B.combo);
  const scream = VOICE_BY_LABEL[label] || SCREAM[cat];
  if (label === KINDS.catQ.label) floatLabel(pick(["Box open: the cat's alive!", 'Box open: …empty?!', 'Both alive and rolling!']), true, true);   // you finally opened the box
  else if (scream && Math.random() < .55) floatLabel(pick(scream), false, true);
  else if (s >= .14) floatLabel(label, s >= .55);
  if (s >= .55) { sparkleAt3D(.6 + s * .4); buzz(12); G.punch = Math.min(.3, .08 + s * .08); }
  if (everWild() ? s >= 1.2 && everFirst(label) : s >= 2.2) bigMoment(T('SWALLOWED: {0}!', T(label).toUpperCase()), s >= 3 ? 'LEGENDARY!' : 'GIANT!');
  let tier = B.tier; while (tier + 1 < TIERS.length && B.rT >= TIERS[tier + 1][0]) tier++;
  if (tier > B.tier) { B.tier = tier; levelUp(); }
}
function eatObj(e, o) {
  if (o.k.id === 'klein' && e.isPlayer && !MP.on && (o.kn = (o.kn || 0) + 1) < 3) { kleinSlip(o); return; }
  o.alive = false; hideInst(o); if (!o.k.landmark) city.gone.push(o);   // remembered, so the city can grow it back later
  const k = o.k, m = new THREE.Mesh(k.hi || k.geo, MAT); m.castShadow = !LITE && e.isPlayer; m.scale.setScalar(o.sc);
  stick(e, m, o.s, k.label, k.cat, new THREE.Vector3(o.x, o.y || 0, o.z), _wq.setFromAxisAngle(UPV, o.ry).clone(), k.h * o.sc, o.s >= .5);
  grow(e, o.s, k.label, k.cat); if (MP.on) mpAte(o);
  if (k.id === 'klein') { o.kn = 0; if (e.isPlayer && !MP.on) kleinKept(); }   // (grown back later, it slips out again)
  if (e.isPlayer && !MP.on && !EVER && (k.id === 'theseus' || k.id === 'mobius')) memeAte(o);
}
// a Klein bottle has no inside: it goes through the ball and pops out on the far side (a match leaves it alone: the server decides what is eaten)
const KLEIN_SAY = ['There is no inside to hold it!', 'The Klein bottle slipped out!', 'Inside or outside? Both!', 'In it goes… and out it comes!'];
function kleinSlip(o) {
  const dx = o.x - B.x, dz = o.z - B.z, d = Math.hypot(dx, dz) || 1, far = B.r + o.s + .5, lim = EDGE - .5;
  o.x = Math.max(-lim, Math.min(lim, B.x - dx / d * far)); o.z = Math.max(-lim, Math.min(lim, B.z - dz / d * far)); hashMove(o);
  o.alive = false; comeBack(o);
  floatLabel(o.kn === 2 ? 'Out it slips again!' : pick(KLEIN_SAY), true, true); shoutAt(o.x, o.k.h * o.sc + .2, o.z, `${o.kn}/3`);
  tone(660, .07, 'triangle', .05, 1.6); tone(990, .09, 'triangle', .05, .7, .07);
}
function kleinKept() {   // the third time: it stays
  floatLabel('You kept the Klein bottle in!', true, true);
}
// the Ship of Theseus is built again where it stood, out of new planks, once you have rolled off its spot
const THESEUS = [];
function memeAte(o) {
  if (o.k.id === 'theseus') {
    floatLabel(o.rebuilt ? 'New planks… still the same ship?' : 'It will be rebuilt with new planks…', true, true);
    if (!o.rebuilt) { o.rebuildAt = G.clock + 3; THESEUS.push(o); const i = city.gone.indexOf(o); if (i >= 0) city.gone.splice(i, 1); }   // (rebuilt once, not grown back the usual way; after that it is like anything else)
  } else {
    floatLabel(pick(['Inside or outside? There is only one side!', 'The Möbius strip always leads back to the start', 'One side, one edge, one loop']), true, true);
  }
}
function theseusTick() {
  for (let i = THESEUS.length - 1; i >= 0; i--) { const o = THESEUS[i];
    if (o.alive) { THESEUS.splice(i, 1); continue; }
    if (G.clock < o.rebuildAt || Math.hypot(o.x - B.x, o.z - B.z) < B.r + o.s + .6) continue;
    THESEUS.splice(i, 1); o.rebuilt = (o.rebuilt || 0) + 1; comeBack(o); shoutAt(o.x, o.k.h * o.sc + .3, o.z, 'Rebuilt with new planks!'); tone(523, .06, 'triangle', .04); tone(784, .08, 'triangle', .04, 1, .07); }
}
function eatDebris(e, d) {
  d.m.updateMatrixWorld(); const p = new THREE.Vector3(), q = new THREE.Quaternion(); d.m.getWorldPosition(p); d.m.getWorldQuaternion(q);
  world.remove(d.m); d.dead = true;
  stick(e, d.m, d.s, d.label, d.cat, p, q, d.h, false); e.rT = Math.sqrt(e.rT * e.rT + GROW * d.s * d.s * .5);
  if (e.isPlayer) { B.combo = B.comboT > 0 ? B.combo + 1 : 1; B.comboT = comboWin(); showCombo(); sfx.eat(d.s, B.combo); }
}
// past 10 m, crashes hurt: a share of your size is lost (shown as a red "- x m"), on top of the things that fly off
const BIG_M = 10;
function shrink(frac, why) {
  const m0 = B.rT * M_PER_R; if (m0 < BIG_M) return 0;
  const k = Math.min(1, (m0 - BIG_M) / 20), f = frac[0] + (frac[1] - frac[0]) * k;
  B.rT = Math.max(BIG_M / M_PER_R * .9, B.rT * (1 - f * (EVER ? .5 : 1) * armor())); if (MP.on) mpLoss(f); const lost = m0 - B.rT * M_PER_R;
  if (lost > .05) { floatLabel('- ' + fmtLost(lost), true, false, 'loss'); G.shake = Math.max(G.shake, .25 + k * .15); G.punch = .2; }
  return lost;
}
function knockOff(e, n, toward) {
  // a hard bump shakes a few of the most recent pieces loose; they fly off and can be picked up again
  const loose = e.items.filter(it => it.s < e.r * .6).slice(-n);
  loose.forEach(it => {
    e.items.splice(e.items.indexOf(it), 1);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(); it.m.getWorldPosition(p); it.m.getWorldQuaternion(q);
    e.rollG.remove(it.m); it.m.position.copy(p); it.m.quaternion.copy(q); world.add(it.m);
    const a = Math.atan2(p.z - e.z, p.x - e.x) + rnd(-.6, .6), sp = 2 + e.r;
    city.debris.push({m: it.m, s: it.s, label: it.label, cat: it.cat, h: it.h, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 3 + e.r, spin: rnd(-6, 6), landed: false, age: 0});
    if (!MP.on) e.rT = Math.sqrt(Math.max(R0 * R0, e.rT * e.rT - GROW * it.s * it.s * .5));   // (in a match the server keeps the sizes; loose bits are for show)
  });
}
function eatRival(rv) {
  // the whole rival ball sticks to you, load and all
  rv.alive = false; rv.tag.remove();
  const p = new THREE.Vector3(rv.x, rv.r * .2, rv.z), q = new THREE.Quaternion(); rv.rollG.getWorldQuaternion(q);
  world.remove(rv.ballG); world.remove(rv.blob);
  const holder = new THREE.Group(); holder.add(rv.rollG); rv.rollG.position.set(0, rv.r * .8, 0); rv.rollG.quaternion.copy(q);
  stick(B, holder, rv.r, rv.name, 'rival ball', p, new THREE.Quaternion(), rv.r * 2, 'rival');
  B.rT = Math.sqrt(B.rT * B.rT + growK(B) * rv.r * rv.r * 1.6);
  grow(B, rv.r * .2, rv.name, 'rival ball'); B.eaten += rv.eaten;
  rivals = rivals.filter(x => x !== rv);
  G.respawn.push({k: rv.k, t: 7}); G.rivalsEaten = (G.rivalsEaten || 0) + 1;
  knockout(rv);
}
/* eating a rival gets its own moment: a comic K.O. burst in its colour, a flash, a shockwave and a long slow-mo */
const fx = [];
function shockwave(x, z, color, r) {
  const m = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 40), new THREE.MeshBasicMaterial({color: lin(color), transparent: true, depthWrite: false}));
  m.rotation.x = -Math.PI / 2; m.position.set(x, .12, z); world.add(m); fx.push({m, t: 0, r});
}
/* the edge of the city: rolling into it lights up a see-through pink wall with a ripple where you hit, a thud and a shake */
const WALL_GEO = new THREE.PlaneGeometry(1, 1), RIP_GEO = new THREE.RingGeometry(.86, 1, 40);
const wallFx = []; let wallT = 0, wallTip = false;
function hitWall(axis, sg, vn) {
  const now = performance.now(); if (now - wallT < 250) return; wallT = now;
  const r = B.r, w = 4 + r * 6, h = 1.4 + r * 2.6, g = new THREE.Group(), strong = Math.min(1, vn / (3 + r));
  const mat = c => new THREE.MeshBasicMaterial({color: lin(c), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide});
  const panel = new THREE.Mesh(WALL_GEO, mat('#b8431a')); panel.scale.set(w, h, 1); panel.position.y = h / 2; g.add(panel);
  const lines = [];
  for (let k = 1; k <= 3; k++) { const l = new THREE.Mesh(WALL_GEO, mat('#f8f1e2')); l.scale.set(w, .05 + r * .02, 1); l.position.set(0, h * k / 4, .01); g.add(l); lines.push(l); }
  for (let k = -2; k <= 2; k++) { const l = new THREE.Mesh(WALL_GEO, mat('#f8f1e2')); l.scale.set(.05 + r * .02, h, 1); l.position.set(k * w / 5, h / 2, .01); g.add(l); lines.push(l); }
  const rip = new THREE.Mesh(RIP_GEO, mat('#f8f1e2')); rip.position.set(0, r, .02); g.add(rip);
  if (axis === 0) { g.position.set(sg * EDGE, 0, B.z); g.rotation.y = Math.PI / 2; } else g.position.set(B.x, 0, sg * EDGE);
  world.add(g); wallFx.push({g, panel, lines, rip, t: 0, r, strong});
  sfx.wall(strong); buzz(Math.round(10 + strong * 20)); G.shake = Math.max(G.shake, .08 + strong * .14);
  const [x, y] = screenOf(axis === 0 ? sg * EDGE : B.x, r, axis === 0 ? B.z : sg * EDGE); for (let k = 0; k < 3 + strong * 5; k++) sparkle(x, y, true, 30 + r * 10, 20);
  if (!wallTip) { wallTip = true; toast('END OF THE ROAD', 'This is the edge of the city. Turn back in!'); }
}
function updateWalls(dt) {
  for (let i = wallFx.length - 1; i >= 0; i--) {
    const f = wallFx[i]; f.t += dt / .55; const t = Math.min(1, f.t), a = t < .15 ? t / .15 : 1 - (t - .15) / .85;
    f.panel.material.opacity = .32 * a * (.6 + f.strong * .4); f.lines.forEach(l => { l.material.opacity = .75 * a; });
    const rs = (.4 + t * 2.2) * (f.r + .6); f.rip.scale.set(rs, rs, 1); f.rip.material.opacity = .9 * (1 - t);
    if (t >= 1) { world.remove(f.g); f.g.children.forEach(m => m.material.dispose()); wallFx.splice(i, 1); }
  }
}
function updateFx(dt) {
  updateWalls(dt);
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.t += dt / .7; const k = 1 - Math.pow(1 - Math.min(1, f.t), 3);
    f.m.scale.setScalar(f.r * (1 + k * 5)); f.m.material.opacity = 1 - f.t;
    if (f.t >= 1) { world.remove(f.m); f.m.geometry.dispose(); f.m.material.dispose(); fx.splice(i, 1); }
  }
}
let koT = 0;
function knockout(rv) {
  sfx.chomp(); buzz([40, 30, 40, 30, 80]);
  G.slow = 1.2; G.punch = .5; G.shake = .25;
  shockwave(B.x, B.z, rv.color, B.r); setTimeout(() => shockwave(B.x, B.z, '#f8f1e2', B.r * .8), 120);
  floatLabel(pick(['Oh no!', 'Next time!', 'See you!', 'I lost~']), false, true);
  const ko = $('#ko'); clearTimeout(koT);
  ko.style.setProperty('--c', rv.color); ko.style.setProperty('--d', rv.dark);
  $('#koName').textContent = T(rv.name); $('#koName').style.fontSize = PH ? Math.min(18, 172 / (T(rv.name).length * (/[\u3040-\u9fff]/.test(T(rv.name)) ? 1.8 : 1))) + 'px' : ''; if (PH) { koTill = performance.now() + 1350; toastOff(); callEl.hidden = true; }
  $('#koSub').textContent = rv.eaten ? T('+ {0} things it had eaten', rv.eaten) : T('A tasty bite!');
  $('#koNum').textContent = G.rivalsEaten > 1 ? T('Rival no. {0}', G.rivalsEaten) : T('First rival');
  ko.hidden = true; void ko.offsetWidth; ko.hidden = false;
  koT = setTimeout(() => { ko.hidden = true; }, 1350);
  const [x, y] = screenOf(B.x, B.r, B.z);
  if (!CALM) for (let k = 0; k < 22; k++) sparkle(x, y, true, 160, 120);
}
const TIM_CALM = 15, TIM_CALM_Q = 1.5;   // the first 15 s: Tím stays under 1.5x you, so it can bite but never swallow (tag: NÉ, not CHẠY)
const TIM_EARLY = 30;   // the first 30 s: Tím knows roughly where you are and comes at full speed
const bitesFor = e => e.pers === 'tease' ? 1 + Math.floor(Math.random() * 3) : e.pers === 'thief' ? 1 : 1 + (Math.random() < .5);   // Tím: 1-3 bites before it gets bored; Lá: 1-2
function bitten(rv, kind) {
  const mNow = B.rT * M_PER_R; if (kind === 'bite' && mNow < 5) kind = 'light';
  // a same-size rival nips you: things fly off (you can pick them up again). A bigger one bites: you shrink as well
  if (B.inv > 0 || B.fever > 0 || B.dash > 0) return; B.inv = EVER ? EV_SAFE : kind === 'light' ? 1 : 1.5;
  G.bites = (G.bites || 0) + 1; rageGain(); rv.bitesLeft--; rv.tired = 3; fxBite(rv, kind !== 'light' || (rv.pers === 'tease' && mNow >= 5));
  if (rv.bitesLeft <= 0) { rv.tired = rv.pers === 'tease' ? rnd(14, 20) : rv.k >= 4 ? infRest() + rnd(0, 2) : 25; rv.bitesLeft = bitesFor(rv); rv.seekT = 0; if (rv.threat) rv.threatDone = true; // had its fun: off to eat for a while
    setTimeout(() => { if (rv.alive && G.mode === 'play') shoutAt(rv.x, rv.r * 2.2, rv.z, rv.pers === 'tease' ? pick(['Bored now, bye!', 'Bye bye~', 'More tomorrow!']) : pick(['Back to eating', 'So hungry!', 'Nom nom~'])); }, 900); }
  if (kind === 'light') {
    const n = Math.min(Math.round(6 + B.r * 2), B.items.length); knockOff(B, n);
    sfx.nip(); buzz([20, 20]); G.shake = .2;
    shoutAt(rv.x, rv.r * 2.2, rv.z, pick(['Let go!', 'Mine!', 'Hee hee!'])); rv.near = false;
    if (rv.pers === 'tease' && mNow >= 5) {   // the teaser's nip stings a little: you lose a bit of size too
      const m0 = B.rT * M_PER_R; B.rT = Math.max(R0, B.rT * (1 - rnd(.04, .06) * armor())); const lost = m0 - B.rT * M_PER_R;
      floatLabel('- ' + fmtLost(lost), true, false, 'loss'); rv.rT += lost / M_PER_R * .3;
      return;
    }
    return;
  }
  const n = Math.min(B.r * M_PER_R >= BIG_M ? 14 : 8, B.items.length); knockOff(B, n);
  const m0 = B.rT * M_PER_R; B.rT = Math.max(R0, B.rT * (1 - (m0 < BIG_M || EVER ? rnd(.08, .12) : rnd(.15, .2)) * armor())); const lost = m0 - B.rT * M_PER_R;
  floatLabel('- ' + fmtLost(lost), true, false, 'loss');
  rv.rT = Math.sqrt(rv.rT * rv.rT + GROW * .3 * n * .1) + lost / M_PER_R * .5;   // it gets fatter on what it took
  sfx.bite(); buzz([40, 30, 40]); G.shake = .35; G.punch = .2;
  shoutAt(rv.x, rv.r * 2.2, rv.z, pick(['Nyah nyah!', 'Ngon!', 'Hee hee!', 'Too slow!'])); rv.near = false;
}
// a rival 1.6x your size or more swallows you whole: the game ends there, rank D
function swallowed(rv) {
  if (G.mode !== 'play') return; G.dead = rv;
  B.ballG.visible = false; B.blob.visible = false; rv.rT = Math.sqrt(rv.rT * rv.rT + B.rT * B.rT * .5);
  sfx.gulp(); fxSwallow(rv); buzz([80, 40, 160]); G.slow = 1.2; G.punch = .5; G.shake = .5;
  callout('SWALLOWED!', '', true); shoutAt(rv.x, rv.r * 2.2, rv.z, pick(['Delicious!', 'Yum yum!', 'Thanks!']));
  const [x, y] = screenOf(B.x, B.r, B.z); if (!CALM) for (let k = 0; k < 18; k++) sparkle(x, y, true, 120, 90);
  endGame();
}

/* ---------------- hits: jaws on a bite, a comic BỐP on a knock, a screen-sized gulp when you are swallowed ---------------- */
const fxLayer = document.createElement('div'); fxLayer.id = 'fx'; document.body.appendChild(fxLayer);
const JAWS = c => `<i class="jt" style="--c:${c}"></i><i class="jb" style="--c:${c}"></i>`;   // two jaws in the rival's colour, with a row of teeth each
function fxSpawn(cls, html, x, y, w, life) {
  const el = document.createElement('div'); el.className = cls; el.innerHTML = html;
  if (x != null) { el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.width = el.style.height = w + 'px'; }
  fxLayer.appendChild(el); setTimeout(() => el.remove(), life); return el;
}
function hurtFlash(kind) { const f = fxSpawn('hurt ' + kind, '', null, null, 0, 450); }
function fxBite(rv, strong) {
  const [x, y] = screenOf(B.x, B.r, B.z), [, y2] = screenOf(B.x, B.r * 2, B.z), w = Math.max(84, Math.min(190, Math.abs(y - y2) * 2.2)) * (strong ? 1.1 : .85);
  hurtFlash(strong ? 'big' : 'small');
  if (!CALM) { const el = fxSpawn('bite' + (strong ? ' big' : ''), JAWS(rv.color), x, y, w, 520); el.style.setProperty('--th', Math.round(w * .16) + 'px'); }
  if (!CALM) for (let k = 0; k < (strong ? 9 : 5); k++) sparkle(x, y, false, strong ? 70 : 45, 30);
}
function fxBump(rv, nx, nz) {
  const now = G.clock; if (now - (rv.bumpAt || -9) < .45) return; rv.bumpAt = now;
  const px = B.x + nx * B.r, pz = B.z + nz * B.r, [x, y] = screenOf(px, B.r * .7, pz);
  sfx.thud(Math.min(1.5, rv.r / B.r)); buzz(15);
  if (!CALM) fxSpawn('bop', `<svg viewBox="0 0 100 100"><path d="M50 4L60 32 90 18 72 44 98 56 66 62 74 94 50 72 26 94 34 62 2 56 28 44 10 18 40 32Z" fill="#e68835" stroke="#f8f1e2" stroke-width="5" stroke-linejoin="round"/></svg><b>${T(pick(['BONK!', 'THUD!', 'BAM!']))}</b>`, x, y, 84, 520);
}
function fxSwallow(rv) {
  hurtFlash('big');
  fxSpawn('gulp' + (CALM ? ' calm' : ''), JAWS(rv.color), null, null, 0, 1900);
}

/* ---------------- juice: callouts, collection, little pops ---------------- */
const callEl = $('#callout'); let callT = 0, callAt = 0;
// a big word that pops in the upper middle of the screen for well under a second
function callout(text, tone = '', force = false) {
  const now = performance.now(); if (!force && now - callAt < 650) return; if (PH) { if (now < koTill) return; if (!force && now < toastTill) return; toastOff(); } callAt = now;   // (a phone shows one message at a time)
  clearTimeout(callT); callEl.className = 'callout ' + tone; callEl.textContent = T(text); callEl.hidden = true; void callEl.offsetWidth; callEl.hidden = false;
  callT = setTimeout(() => { callEl.hidden = true; }, 800);
}
const COMBO_WORDS = {10: ['Great!', ''], 50: ['Superb!', 'gold'], 100: ['Unstoppable!', 'gold'], 200: ['Legendary!', 'gold'], 300: ['Unbeatable!', 'gold']};
// the collection: every kind of thing you have ever swallowed, kept on this device. New ones get a little badge
const COLL_ALL = [...new Set(KIND_LIST.map(k => k.label))], COLL_SET = new Set(COLL_ALL);
const COLL_OLD = new Map([...L10N.map(r => [r[1], r[0]]), ['Ki-ốt Cache', 'Snack kiosk']]);   // collections saved before the game spoke English hold the Vietnamese names
const coll = new Set(store.get('coll', []).map(l => COLL_SET.has(l) ? l : COLL_OLD.get(l)).filter(l => COLL_SET.has(l))); let collNew = 0, collSaveT = 0, collShowAt = 0;
function collect(label) {
  if (coll.has(label) || !COLL_SET.has(label)) return;   // only things in the catalogue (a swallowed rival Cache is not one)
  coll.add(label); collNew++;
  clearTimeout(collSaveT); collSaveT = setTimeout(() => store.set('coll', [...coll]), 400);
  const now = performance.now(); if (now - collShowAt < 1100) return; collShowAt = now;
  if (PH) { tone(1568, .07, 'triangle', .05, 1.2, .05); return; }   // no room for the badge: just the chime
  const el = $('#newBadge'); el.querySelector('b').textContent = T(label); el.querySelector('i').textContent = `${coll.size}/${COLL_ALL.length}`;
  el.hidden = true; void el.offsetWidth; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(() => { el.hidden = true; }, 2000);
  tone(1568, .07, 'triangle', .05, 1.2, .05);
}
let szPopAt = 0;
function sizePop() { const now = performance.now(); if (now - szPopAt < 90) return; szPopAt = now; const el = $('#szTxt'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
// a speech bubble above something in the world
function shoutAt(x, y, z, text) { const [sx, sy] = screenOf(x, y, z); if (PH && (sy < room.top + 12 || sy > innerHeight - 30 || performance.now() < koTill)) return; const el = document.createElement('div'); el.className = 'pin shout'; el.textContent = T(text); el.style.top = sy + 'px'; if (PH) pinsEl.querySelectorAll('.shout').forEach(e => e.remove()); pinsEl.appendChild(el); pinX(el, sx, PH ? 54 : 12); setTimeout(() => el.remove(), 1150); }
const pinX = (el, x, m = 12) => { const hw = el.offsetWidth / 2 * 1.1 + m; el.style.left = Math.min(innerWidth - hw, Math.max(hw, x)) + 'px'; };   // never cut off by the screen edge

/* ---------------- combo and frenzy ---------------- */
const FEVER_AT = 25, feverT = () => 6 + 1.5 * boost('fever');
const comboEl = $('#combo');
function showCombo() {
  if (B.combo < 3) return; comboEl.hidden = false;
  comboEl.querySelector('b').textContent = 'x' + B.combo;
  // build-up to the frenzy: how far this streak is from the next one (25, then every 50)
  const next = B.combo < FEVER_AT ? FEVER_AT : (Math.floor(B.combo / 50) + 1) * 50, prev = next === FEVER_AT ? 0 : next - 50, k = (B.combo - prev) / (next - prev);
  comboEl.classList.toggle('fev', B.fever > 0); comboEl.classList.toggle('near', B.fever <= 0 && k >= .75);
  if (!(B.fever > 0 && PH)) $('#cmFill').style.width = (B.fever > 0 ? 100 : k * 100).toFixed(0) + '%';
  $('#cmTxt').textContent = B.fever > 0 ? T('FRENZY!') : k >= .75 ? T('Almost! {0}', next - B.combo) : T('Frenzy {0}/{1}', B.combo - prev, next - prev);
  comboEl.classList.remove('hit'); void comboEl.offsetWidth; comboEl.classList.add('hit');
}
function startFever() {
  B.fever = feverT(); G.fevers = (G.fevers || 0) + 1;

  sfx.fever(); buzz([20, 30, 20, 30, 40]); G.punch = .25;
  document.body.classList.add('fever'); if (!PH || G.fevers < 2) toast('FRENZY MODE!', PH ? 'Faster, and small things fly to you!' : 'Faster, and small things fly to you!', 'lvl');
  sparkleAt3D(2.2);
}
function endFever() { B.fever = 0; document.body.classList.remove('fever'); B.mat.emissive.setRGB(0, 0, 0); if (PH) { comboEl.classList.remove('fev'); if (B.combo < 3) comboEl.hidden = true; } }
function bigMoment(text, word = 'GIANT!') {
  G.slow = .9; G.punch = .35; sparkleAt3D(3); toast('WOW', text, 'lvl'); buzz([40, 40, 60]); if (!PH) callout(word, 'gold', true);
  if (word === 'LEGENDARY!' && !CALM) { const W = innerWidth; for (let k = 0; k < 40; k++) setTimeout(() => sparkle(rnd(0, W), rnd(80, innerHeight * .5), true, 120, 160), k * 12); }
}

/* ---------------- one ball's physics: steer, roll, eat, bounce ---------------- */
function physics(e, wx, wz, dt, playing) {
  const fever = e.isPlayer && e.fever > 0, dashing = e.dash > 0;
  const maxV = (2.4 + e.r * 1.55) * (fever ? 1.35 : 1) * (e.isPlayer ? 1 + .12 * boost('speed') : e.goal && e.goal.chase ? (e.pers === 'tease' ? (G.t > DUR - TIM_EARLY ? 1 : .94) : .97) : .88) * (dashing ? 2.3 : 1) * (INF && !e.isPlayer ? G.infSpd || 1 : 1), acc = (7 + e.r * 3.5) * (fever ? 1.3 : 1) * (e.isPlayer ? 1 + .12 * boost('speed') : 1);
  e.vx += wx * acc * dt; e.vz += wz * acc * dt;
  if (e.isPlayer && (G.touch || input.keys.size) && (wx || wz) && !dashing) { // on touch or keyboard, sideways drift dies quickly so turns (W then +D = northeast) keep their speed
    const along = e.vx * wx + e.vz * wz, px = e.vx - wx * along, pz = e.vz - wz * along, k = Math.min(1, dt * 5);
    e.vx -= px * k; e.vz -= pz * k; if (along < 0) { e.vx -= wx * along * k; e.vz -= wz * along * k; }
    e.vx += wx * acc * dt * .35; e.vz += wz * acc * dt * .35;
  }
  const fr = Math.min(1, dt * (dashing ? .4 : (wx || wz) ? 1.1 : 2.4)); e.vx -= e.vx * fr; e.vz -= e.vz * fr;
  const sp = Math.hypot(e.vx, e.vz); if (sp > maxV) { e.vx *= maxV / sp; e.vz *= maxV / sp; }
  const ox = e.x, oz = e.z; e.x += e.vx * dt; e.z += e.vz * dt;
  const lim = EDGE - e.r * .95; // the whole ball stays on the city
  if (Math.abs(e.x) > lim) { const sg = Math.sign(e.x), vn = e.vx * sg; e.x = sg * lim; e.vx *= -.45; if (e.isPlayer && playing && vn > .6) hitWall(0, sg, vn); }
  if (Math.abs(e.z) > lim) { const sg = Math.sign(e.z), vn = e.vz * sg; e.z = sg * lim; e.vz *= -.45; if (e.isPlayer && playing && vn > .6) hitWall(1, sg, vn); }
  if (EV.water) everSwim(e, dt, playing); else if (e.lift) e.lift = 0;
  // the magnet: small things nearby slide toward you. Strong in a frenzy; the magnet boost gives you a gentler one all the time
  const mg = e.isPlayer ? boost('magnet') : 0;
  if (fever || (mg && playing)) {
    const R = fever ? (e.r * 2.6 + 1.6) * (1 + .15 * mg) : e.r * (1.4 + .22 * mg) + .4 + .15 * mg, force = fever ? 4 + e.r * 2 : 1.2 + .5 * mg + e.r * (.8 + .2 * mg);
    forNear(e.x, e.z, R, o => { if (!o.alive || o.s > e.r * EAT || o.mov) return; const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz); if (d > R || d < .01) return; const pull = Math.min(d, force * dt); o.x += dx / d * pull; o.z += dz / d * pull; o.y = Math.sin(Math.min(1, (R - d) / R) * Math.PI) * .5; o.pulledAt = G.frame; floaters.add(o); setInst(o); });
  }
  const touch = o => {
    if (!o.alive) return; const dx = o.x - e.x, dz = o.z - e.z, rr = e.r + o.s * .85, d2 = dx * dx + dz * dz;
    if (d2 > rr * rr) return;
    // rivals bounce off the landmarks unless they are running from you (then it is an accident)
    if (o.s <= e.r * EAT && (e.isPlayer || !o.k.landmark || (e.goal && e.goal.flee))) { if (playing) eatObj(e, o); return; }
    const d = Math.sqrt(d2) || .001, nx = dx / d, nz = dz / d, over = rr - d;
    e.x -= nx * over; e.z -= nz * over;
    const vn = e.vx * nx + e.vz * nz;
    if (vn > 0) { e.vx -= 1.5 * vn * nx; e.vz -= 1.5 * vn * nz; if (playing && e.isPlayer) bump(vn, o, dashing); }
  };
  forNear(e.x, e.z, e.r + 3.4, touch);
  for (let q = 0; q < city.movers.length; q++) touch(city.movers[q]);
  if (playing && !MP.on) for (const d of city.debris) if (d.landed && !d.dead && Math.hypot(d.m.position.x - e.x, d.m.position.z - e.z) < e.r + d.s * .8 && d.s <= e.r * EAT) eatDebris(e, d);
  rollBall(e, ox, oz, dt); e.inv = Math.max(0, e.inv - dt); e.dash = Math.max(0, e.dash - dt);
}
// what you see of a ball that moved from (ox, oz): it turns, swells towards its size, and things fly on to it
function rollBall(e, ox, oz, dt) {
  const mx = e.x - ox, mz = e.z - oz, dist = Math.hypot(mx, mz);
  if (dist > 1e-5) { _d.set(mz, 0, -mx).normalize(); _q.setFromAxisAngle(_d, dist / e.r); e.rollG.quaternion.premultiply(_q); }
  e.r += (e.rT - e.r) * Math.min(1, dt * 5);
  e.ballG.position.set(e.x, e.r + (e.lift || 0), e.z); e.core.scale.setScalar(e.r * .76);
  if (e.pulse > 0) { e.pulse = Math.max(0, e.pulse - dt * .6); e.ballG.scale.setScalar(1 + e.pulse); } // a quick gulp
  e.blob.position.set(e.x, .1, e.z); e.blob.scale.setScalar(e.r * 1.05);
  e.tweens = e.tweens.filter(tw => {
    tw.t = Math.min(1, tw.t + dt / (tw.big === 'rival' ? .6 : tw.big ? .26 : .16)); const k = 1 - (1 - tw.t) * (1 - tw.t);
    tw.m.position.lerpVectors(tw.from, tw.to, k);
    if (tw.big === 'rival') tw.m.rotateY(dt * 16 * (1 - tw.t)); // the swallowed rival spins as it is pulled in
    if (tw.big) { const sq = Math.sin(tw.t * Math.PI) * .35; tw.m.scale.set(tw.sc * (1 + sq * .6), tw.sc * (1 - sq), tw.sc * (1 + sq * .6)); } // squash on the way in
    return tw.t < 1;
  });
}
function forNear(x, z, R, fn) {
  const x0 = Math.floor((x - R) / CS), x1 = Math.floor((x + R) / CS), z0 = Math.floor((z - R) / CS), z1 = Math.floor((z + R) / CS);
  for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) { const a = city.hash.get(hkey(ix, iz)); if (a) for (let q = 0; q < a.length; q++) fn(a[q]); }
}
function bump(vn, o, dashing) {
  G.shake = Math.min(.3, .08 + vn * .04); sfx.bump(); buzz(20);
  wobble(o, vn);
  const big = B.rT * M_PER_R >= BIG_M;
  if (!dashing && vn > 2.2 && B.lastDrop > (big ? .9 : .6) && B.items.length > 4) {
    B.lastDrop = 0; knockOff(B, big ? (vn > 5 ? 10 : 6) : (vn > 4 ? 3 : 2));
    if (big) { shrink([.045, .09]); sfx.ouch(); buzz([30, 20, 30]); if (!B.bigTip) { B.bigTip = true; toast('OUCH!', 'The bigger you are, the more a crash knocks off. Dash (⚡) and nothing falls.'); } }
  }
  if (!B.bumpTip) { B.bumpTip = true; toast('TOO BIG!', T('{0}: still bigger than you. Swallow small things first.', T(o.k.label))); }
}
const wobbles = [];
function wobble(o, vn) { if (o.mov) return; const w = wobbles.find(x => x.o === o); if (w) { w.t = 0; return; } wobbles.push({o, t: 0, a: Math.min(.25, .05 + vn * .03), ry: o.ry}); }

/* rivals: wander to food, chase you when they are bigger, run when you are */
function rivalAI(e, dt) {
  e.think -= dt; if (!e.goal) e.think = Math.min(e.think, 0);   // never without somewhere to go
  e.tired = Math.max(0, e.tired - dt);
  // stuck against something big? pick somewhere else to go
  if (Math.hypot(e.vx, e.vz) < .4) { e.stuck += dt; if (e.stuck > .8) { e.stuck = 0; e.think = 1.2; e.goal = {x: e.x + rnd(-8, 8), z: e.z + rnd(-8, 8)}; } } else e.stuck = 0;
  const dx = B.x - e.x, dz = B.z - e.z, d = Math.hypot(dx, dz);
  if (e.think <= 0) {
    e.think = rnd(.35, .6);
    if (e.k >= 4) infAI(e, d, dx, dz); else {
    const canBite = (e.pers === 'tease' ? e.r >= B.r * .9 : B.r <= e.r * EAT) && B.inv <= 0 && e.tired <= 0, scared = e.r <= B.r * EAT, q = B.r / e.r;
    let chase = false;
    if (canBite) {
      if (e.pers === 'tease') chase = d < 24 + e.r * 4 || G.t > DUR - TIM_EARLY;                 // Tím sees you from far off
      else if (e.pers === 'glutton') {                                                    // Lá eats; bites if you pass right by, now and then,
        if (q >= .62 && !e.threatDone) { if (!e.threat) { e.threat = true; e.bitesLeft = 1 + (Math.random() < .5); } chase = d < 14 + e.r * 3; } // and goes for you once you start to look dangerous
        else chase = d < e.r + B.r + 1.5 && Math.random() < .25;
      }
    }
    if (chase) { e.chaseT += .5; if (e.chaseT > (e.pers === 'tease' ? 12 : 8)) { e.tired = 10; e.chaseT = 0; chase = false; } } else e.chaseT = 0;   // no endless chases
    if (chase) { e.goal = {chase: true}; e.seekT = 0; }
    else if (e.pers === 'tease' && canBite && !(scared && d < 6 + B.r * 3)) {           // out of sight: goes sniffing round where you are
      e.seekT += .5; if (e.seekT > 30) { e.tired = 10; e.seekT = 0; }                    // can't find you for long: loses interest for a bit
      if (!e.goal || !e.goal.seek || Math.hypot(e.goal.x - e.x, e.goal.z - e.z) < 3) { const sp = G.t > DUR - TIM_EARLY ? 4 : 10; e.goal = {seek: true, x: B.x + rnd(-sp, sp), z: B.z + rnd(-sp, sp)}; }   // early on it homes in better
    }
    else if (scared && d < 6 + B.r * 3) e.goal = {flee: true};
    else if (e.pers === 'chill' && d < 3 + B.r * 2 + e.r) e.goal = {flee: true};           // the chill ones just keep out of your way
    else {
      let best = null, bs = -1; const R = 6 + e.r * 3;
      forNear(e.x, e.z, R, o => { if (!o.alive || o.s > e.r * EAT || o.k.landmark) return; const dd = Math.hypot(o.x - e.x, o.z - e.z); const sc = (o.s * o.s + .002) / (dd + .5); if (sc > bs) { bs = sc; best = o; } });
      e.goal = best ? {o: best} : {x: rnd(-H, H), z: rnd(-H, H)};
    }
    }
  }
  let wx = 0, wz = 0;
  if (e.goal.hunt) [wx, wz] = infAim(e, dx, dz, d);
  else if (e.goal.chase) { const lead = Math.min(1.2, d / 6); wx = dx + B.vx * lead; wz = dz + B.vz * lead; } // aim where you are going
  else if (e.goal.flee) { wx = -dx; wz = -dz; if (INF) { const n = d || 1; [wx, wz] = infFlee(e, wx / n, wz / n); } }
  else if (e.goal.o) { if (!e.goal.o.alive) e.think = 0; wx = e.goal.o.x - e.x; wz = e.goal.o.z - e.z; }
  else { wx = e.goal.x - e.x; wz = e.goal.z - e.z; if (Math.hypot(wx, wz) < 2) e.think = 0; }
  // the landmarks (Primary, the central tower) are the player's prize: rivals never aim for them and steer round them when close,
  // so they only get swallowed by a rival in a real accident (being chased into one, say)
  { const nm = Math.hypot(wx, wz) || 1; wx /= nm; wz /= nm; }
  for (const lm of city.landmarks) {
    if (!lm.alive || lm.s > e.r * EAT) continue; const ax = e.x - lm.x, az = e.z - lm.z, d = Math.hypot(ax, az), near = e.r + lm.s + 2.5;
    if (d < near) { const w = (1 - d / near) * (e.goal && e.goal.flee ? 1.2 : 3); wx += ax / d * w; wz += az / d * w; }
  }
  const m = Math.hypot(wx, wz) || 1; return [wx / m, wz / m];
}
function rivalMoods() {
  for (const rv of rivals) {
    const d = Math.hypot(rv.x - B.x, rv.z - B.z) - rv.r - B.r, danger = B.r <= rv.r * EAT, prey = rv.r <= B.r * EAT;
    if (danger && d < .5 && B.inv <= 0) rv.near = true;
    if (rv.near && (!danger || d > 2.5)) { rv.near = false; if (danger && G.clock - (G.phewAt || -9) > 8) { G.phewAt = G.clock; callout('Phew!', 'small'); } }
    if (prey && rv.wasPrey === false && d < 30 && G.clock - (rv.flipAt || -9) > 6) { rv.flipAt = G.clock; shoutAt(rv.x, rv.r * 2.2, rv.z, "Whoa, it's huge!"); callout(T('You can eat {0} now!', T(rv.name)), 'small'); }
    rv.wasPrey = prey;
  }
}
function ballsMeet() {
  rivalMoods();
  for (let a = 0; a < rivals.length; a++) for (let b = a + 1; b < rivals.length; b++) {
    const p = rivals[a], q = rivals[b], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || .01, over = p.r + q.r - d;
    if (over > 0) { const nx = dx / d, nz = dz / d, wp = q.r / (p.r + q.r); p.x -= nx * over * wp; p.z -= nz * over * wp; q.x += nx * over * (1 - wp); q.z += nz * over * (1 - wp); }
  }
  for (const rv of rivals) {
    if (!rv.alive || rv.tutOff) continue;
    const dx = rv.x - B.x, dz = rv.z - B.z, d = Math.hypot(dx, dz), rr = B.r + rv.r;
    if (d > rr * .92) continue;
    const rel = relOf(rv), safe = B.inv > 0 || B.fever > 0 || B.dash > 0;
    if (rel === 'prey') { eatRival(rv); continue; }
    // you rolled straight into something that can swallow you: no dash, frenzy or grace saves you from that
    { const nx = dx / (d || 1), nz = dz / (d || 1), into = B.vx * nx + B.vz * nz;
      if (canSwallow(rv) && into > .8 + B.r * .4 && G.t < DUR - GRACE) { if (rv.pers === 'tease') shoutAt(rv.x, rv.r * 2.2, rv.z, pick(['Lunch comes to me!', 'For me? Yum!'])); swallowed(rv); return; } }
    if (B.dash > 0 && (rel === 'even' || rel === 'bite') && !canSwallow(rv) && rageReady()) counterBite(rv);   // payback
    if (!safe) {
      if (rel === 'eat' && G.t < DUR - GRACE) { swallowed(rv); return; }
        if (rv.pers === 'tease' && canSwallow(rv) && G.t < DUR - GRACE && Math.random() < .22) { shoutAt(rv.x, rv.r * 2.2, rv.z, pick(['Bored. Gulp!', 'Oops, gulp~', "Playtime's over!"])); swallowed(rv); return; }   // Tím: bored enough, it gulps you down (rarely)
      const inv0 = B.inv; bitten(rv, rel === 'even' ? 'light' : 'bite'); rv.bitNow = B.inv > 0 && inv0 <= 0;
    }
    // otherwise (or after a bite) the two bounce apart
    const nx = dx / (d || 1), nz = dz / (d || 1), over = rr * .92 - d, tot = B.r * B.r + rv.r * rv.r;
    B.x -= nx * over * rv.r * rv.r / tot; B.z -= nz * over * rv.r * rv.r / tot; rv.x += nx * over * B.r * B.r / tot; rv.z += nz * over * B.r * B.r / tot;
    const push = 3 + rv.r; B.vx -= nx * push * rv.r / (B.r + rv.r) * 2; B.vz -= nz * push * rv.r / (B.r + rv.r) * 2; rv.vx += nx * push * .6; rv.vz += nz * push * .6;
    if (!rv.bitNow) { fxBump(rv, nx, nz); G.shake = Math.max(G.shake || 0, .15); } rv.bitNow = false;
  }
}

/* ---------------- the frame ---------------- */
function trackPath(dt) {   // where the ball rolled, for the trail drawn at the end
  G.pathT = (G.pathT || 0) + dt; if (G.pathT < .12) return; G.pathT = 0;
  const p = G.path || (G.path = []), l = p[p.length - 1]; if (!l || Math.hypot(B.x - l[0], B.z - l[1]) > .3) p.push([B.x, B.z, B.r]);
}
// your ball: where you steer it, then its physics
function rollPlayer(dt, playing) {
  const [ix, iy] = playing ? readInput() : [0, 0];
  let [wx, wz] = screenToWorld(ix, iy);
  if (playing && (wx || wz)) { G.moved += dt; if (G.moved > .6) $('#hint').hidden = true; }
  if (playing) [wx, wz] = assist(wx, wz);
  physics(B, wx, wz, dt, playing);
}
function dangerEdge(playing) {
  // a rival that could swallow you is close: red screen edge and a heartbeat
  { const near = playing && !G.tut && rivals.some(rv => rv.alive && canSwallow(rv) && Math.hypot(rv.x - B.x, rv.z - B.z) < rv.r + B.r + 5);
    if (near !== G.dangerOn) { G.dangerOn = near; document.body.classList.toggle('danger', near); }
    if (near && G.clock - (G.beatAt || 0) > .55) { G.beatAt = G.clock; tone(70, .12, 'sine', .25, .8); tone(60, .1, 'sine', .2, .8, .14); } }
}
function playerTimers(dt) {
  // combo and frenzy timers
  if (B.comboT > 0) { B.comboT -= dt; $('#cmTime').style.transform = `scaleX(${Math.max(0, B.comboT / comboWin()).toFixed(2)})`; if (B.comboT <= 0) { B.combo = 0; comboEl.hidden = true; } }
  if (B.fever > 0) { B.fever -= dt; const p = .35 + .25 * Math.sin(G.clock * 14); B.mat.emissive.setRGB(p, p * .45, p * .7); if (B.fever <= 0) endFever(); }
  B.dashCd = Math.max(0, B.dashCd - dt);
}
function update(dt) {
  G.clock += dt; G.frame = (G.frame || 0) + 1;
  if (G.mode === 'play' && G.tut) tutTick();
  if (G.mode === 'play' && !G.tut) {
    G.t -= dt;
    if (INF) infTick(dt); else if (EVER) everTick(dt); else {
    const sec = Math.ceil(G.t); if (sec !== G.lastSec) { G.lastSec = sec; if (sec === 10) { callout('LAST 10 SECONDS!', 'gold', true); buzz(30); } if (sec <= 10 && sec > 0) sfx.tick(sec <= 5); }
    if (G.t <= 0) { G.t = 0; endGame(); }
    }
    boostTick();
  }
  const playing = G.mode === 'play';
  rollPlayer(dt, playing);
  for (const rv of rivals) { const [ax, az] = (playing && !G.tut) || G.mode === 'end' ? rivalAI(rv, dt) : [0, 0]; physics(rv, ax, az, dt, playing); }
  if (playing && (!G.tut || tut.meet)) ballsMeet();
  dangerEdge(playing);
  // respawn eaten rivals far from you, small again
  G.respawn = G.respawn.filter(rs => { rs.t -= dt; if (rs.t > 0 || !playing) return true; const [x, z] = roadSpot([[B.x, B.z]], 18); spawnRival(rs.k, x, z, Math.max(.42, B.rT * bandOf(rs.k) * (rs.k >= 2 ? .62 : .8))); return false; });
  // rivals that fell behind their band drift back up towards it (they have been eating somewhere off screen)
  // rivals grow by eating, like you. If one falls well behind its role it may catch up a little, but never faster than you
  // have been growing lately; and none grows past its role (the cap in grow). Nothing balloons on its own any more
  if (playing) {
    const g = Math.max(0, (B.rT - (G.prevR ?? B.rT)) / dt); G.prevR = B.rT; G.pGrow = (G.pGrow || 0) + (g - (G.pGrow || 0)) * Math.min(1, dt * .5);
    // a rival that fell behind catches up only while off screen (it has been eating somewhere you can't see)
    for (const rv of rivals) { const want = B.rT * bandOf(rv.k) * .85; if (rv.rT < want * .8) { if (!rivalSeen(rv)) rv.rT = Math.min(want * .8, rv.rT + G.pGrow * bandOf(rv.k) * .6 * dt); } else if (rv.rT > want * 1.27) rv.rT += (want * 1.27 - rv.rT) * Math.min(1, dt * .1); if (rv.pers === 'glutton') rv.rT = Math.min(rv.rT, LA_MAX); if (rv.pers === 'tease' && G.t > DUR - TIM_CALM) rv.rT = Math.min(rv.rT, B.rT * TIM_CALM_Q); }
  }
  playerTimers(dt);
  city.debris = city.debris.filter(d => !d.dead); settleFloaters(dt); updateFx(dt);
  moveCity(dt); if (playing) { regrow(dt); if (!EVER) trackPath(dt); theseusTick(); } popIn(dt);
  B.lastDrop += dt;
  G.shake = Math.max(0, G.shake - dt); G.punch = Math.max(0, G.punch - dt);
}
/* late game: the city grows back. Once you are big, things that were eaten (by you or a rival) come back one by one,
   out of sight and well away from you, the biggest ones you could still swallow first, so a big ball always has
   something left to roll into. Landmarks never come back. */
const REGROW_FROM = 10;                                  // metres: before this the city is still full anyway
function regrow(dt) {
  const m = B.rT * M_PER_R, gone = city.gone; if ((m < REGROW_FROM && !INF && !EVER) || !gone.length) { G.regrowAcc = 0; return; }
  G.regrowAcc = (G.regrowAcc || 0) + dt * (INF ? infRegrow() * Math.min(6, 2 + m * .25) : Math.min(8, 1.5 + Math.max(0, m - REGROW_FROM) * .3) * (everWild() ? 4 : 1));   // (Cache Invalidation: always, a little less every wave)   // per second: 1.5 at 10 m, about 7 at 28 m
  const far = 9 + B.r * 3, cap = B.r * EAT * .95;
  for (let tries = 0; G.regrowAcc >= 1 && tries < 10 && gone.length; tries++) {
    let best = -1, bs = -1;
    for (let k = 0; k < 8; k++) {                       // look at a handful of eaten things, keep the most worthwhile one that is out of sight
      const i = Math.random() * gone.length | 0, o = gone[i]; if (o.s > cap) continue;
      const wx = o.mov && o.mov.t === 'walk' ? o.mov.x0 + o.mov.w / 2 : o.x, wz = o.mov && o.mov.t === 'walk' ? o.mov.z0 + o.mov.d / 2 : o.z;
      if (Math.hypot(wx - B.x, wz - B.z) < far || _fr.containsPoint(_v.set(wx, o.k.h * o.sc * .5, wz))) continue;
      if (rivals.some(rv => rv.alive && Math.hypot(rv.x - wx, rv.z - wz) < rv.r + o.s + 1)) continue;
      const sc = o.s + Math.random() * .3; if (sc > bs) { bs = sc; best = i; }
    }
    if (best < 0) break;
    const o = gone[best]; gone[best] = gone[gone.length - 1]; gone.pop(); G.regrowAcc -= 1;
    comeBack(o);
  }
  G.regrowAcc = Math.min(G.regrowAcc, 3);
}
function comeBack(o) {
    if (o.mov && o.mov.t === 'walk') { o.x = o.mov.x0 + rnd(.3, o.mov.w - .3); o.z = o.mov.z0 + rnd(.3, o.mov.d - .3); o.mov.vx = o.mov.vz = 0; }
    o.alive = true; o.tilt = 0; o.y = 0; o.sc0 = o.sc; o.popT = 0; o.sc = o.sc0 * .05; setInst(o); city.pops.push(o);
}
// a regrown thing pops up out of the ground with a little bounce
function popIn(dt) {
  const pops = city.pops; if (!pops || !pops.length) return;
  for (let i = pops.length - 1; i >= 0; i--) {
    const o = pops[i]; o.popT += dt; const t = Math.min(1, o.popT / .5);
    if (!o.alive) { o.sc = o.sc0; pops.splice(i, 1); continue; }
    o.sc = o.sc0 * (t >= 1 ? 1 : Math.max(.05, 1 + 1.6 * Math.pow(t - 1, 3) + .6 * Math.pow(t - 1, 2)));
    setInst(o); if (t >= 1) { o.sc = o.sc0; pops.splice(i, 1); }
  }
}
function moveCity(dt) {
  for (const o of city.movers) {
    if (!o.alive) continue; const m = o.mov;
    if (m.t === 'roll' || m.t === 'fly' || m.t === 'swim' || m.t === 'float') { everMove(o, dt); setInst(o); continue; }
    if (m.t === 'drive') {
      if (MP.on) { mpCar(o); setInst(o); continue; }                            // a match: the server drives
      if (m.broken) { m.cur = 0; continue; }                                    // broken down (explore events): stays put
      if (m.emg) m.ghost = 1;                                                   // siren on: everyone makes way
      const bx = B.x - o.x, bz = B.z - o.z, ahead = bx * m.fx + bz * m.fz, side = Math.abs(bx * m.fz - bz * m.fx);
      let blocked = ahead > 0 && ahead < B.r + o.s + .9 && side < B.r + .5;   // stop for the ball
      // and for the car in front (if two cars block each other at a junction, the older one goes first)
      let by = null;
      if (!blocked && !(m.ghost > 0)) for (const c of city.cars) {
        if (c === o || !c.alive) continue; const dx = c.x - o.x, dz = c.z - o.z, gap = o.s + c.s + .35 + (EX.on ? (c.mov.broken ? 1 : c.mov.fx * m.fx + c.mov.fz * m.fz < -.5 ? .9 : (c.mov.cur ?? 1) < .3 ? .3 : 0) : 0), ah = dx * m.fx + dz * m.fz;
        if (ah <= 0 || ah > gap || Math.abs(dx * m.fz - dz * m.fx) > .85) continue;
        if (c.mov.park && (c.mov.lane ?? .66) > 1) continue;                    // pulled in at the kerb: drive on by
        if (m.ot === 'out' && (c.mov.jam || c.mov.broken) && (c.mov.lane ?? .66) > .3 && c.mov.fx * m.fx + c.mov.fz * m.fz > .5) continue;   // pulling out past the queue
        const cm = c.mov, ah2 = -dx * cm.fx - dz * cm.fz; if (ah2 > 0 && ah2 < gap && Math.abs(dx * cm.fz - dz * cm.fx) < .85 && o.uid < c.uid && !cm.broken && !m.ot && !cm.ot) continue;   // (head-on with an overtaker: nobody gets through)
        blocked = true; by = c; break;
      }
      const hold = !blocked && !!(EXE.ev && EXE.ev.block && EXE.ev.block(o)); if (hold) blocked = true;   // something crossing the road ahead
      m.by = by; m.jam = hold || !!m.yield || (!!by && !!(by.mov.broken || by.mov.jam || by.mov.yield || m.ot));   // stuck behind a broken-down car, an overtaker, a crossing...
      if (m.jam && !m.ot && EXE.jam && m.otTry !== EXE.jam.id) { m.otTry = EXE.jam.id; exMaybeOvertake(o); }
      m.wait = blocked ? (m.wait || 0) + dt : 0; m.ghost = Math.max(0, (m.ghost || 0) - dt);
      if (m.wait > 3.5 && !m.jam) { m.ghost = 1.2; m.wait = 0; } // a jam that never clears: squeeze through
      const want = blocked || m.yield || m.parked ? 0 : m.emg ? m.sp * 1.7 : m.park ? m.sp * .4 : m.ot === 'out' && (m.lane ?? .66) > 0 ? m.sp * .45 : m.sp;   // ease out round the queue, pull in, make way
      m.cur = (m.cur ?? m.sp) + (want - (m.cur ?? m.sp)) * Math.min(1, dt * 4);
      m.u += m.cur * dt / (m.from === m.to ? UT_LEN * 1.25 : S);   // a U-turn is a longer (and slower) way round
      while (m.u >= 1) { m.u -= 1; const nc = m.to; m.from = m.cell; m.cell = nc; const st = nc + (nc - m.from); m.to = (m.ot || m.emg) && N4(nc).includes(st) && city.lay.road[st] ? st : nextCell(nc, m.from, city.lay.road); }
      const l0 = m.lane ?? .66; if (m.laneT != null) { m.lane = l0 + (m.laneT - l0) * Math.min(1, dt * 3); if (m.ot) exOvertakeStep(o); else if (!m.yield && !m.park && m.laneT === .66 && Math.abs(m.lane - .66) < .02) { m.laneT = null; m.lane = .66; } }
      placeCar(o); if (m.k) { o.x *= m.k; o.z *= m.k; }                         // (the infinite mode has made the city smaller)
      if (m.laneT != null) o.ry -= Math.max(-.5, Math.min(.5, Math.atan2((m.lane - l0) / Math.max(dt, 1e-3), Math.max(.6, m.cur))));   // nose into the lane change
    } else {
      if (m.ev) { exWalk(o, dt); setInst(o); continue; }                        // busy with an explore event
      const dx = o.x - B.x, dz = o.z - B.z, d = Math.hypot(dx, dz), scared = d < B.r * 2.2 + 1.4;
      if (scared && !m.was && G.mode === 'play' && G.clock - (G.tagAt || -9) > 2.5 && Math.random() < .25) { G.tagAt = G.clock; shoutAt(o.x, Math.max(.8, o.k.h * 1.4), o.z, pick(VOICE[o.k.id] || ['Can you catch me?', 'Come and get me!', "Bet you can't!", 'Hide and seek!'])); }
      m.was = scared;
      m.wt -= dt;
      if (scared) { const sp = 1.7; m.vx = dx / d * sp; m.vz = dz / d * sp; }
      else if (m.wt <= 0) { m.wt = rnd(1.5, 4); const a = rnd(0, 6.3), sp = Math.random() < .3 ? 0 : .55; m.vx = Math.cos(a) * sp; m.vz = Math.sin(a) * sp; }
      const nx = Math.min(m.x0 + m.w - .2, Math.max(m.x0 + .2, o.x + m.vx * dt)), nz = Math.min(m.z0 + m.d - .2, Math.max(m.z0 + .2, o.z + m.vz * dt));
      // people walk round benches, houses, trees and each other instead of through them
      let hit = false; const closer = (qx, qz, lim) => { const dn = Math.hypot(qx - nx, qz - nz); return dn < lim && dn < Math.hypot(qx - o.x, qz - o.z); };
      forNear(nx, nz, 3.5, q => { if (!hit && q.alive && q.s > .12 && closer(q.x, q.z, q.s * .8 + .14)) hit = true; });
      if (!hit && m.grp) for (const q of m.grp) if (q !== o && q.alive && closer(q.x, q.z, .3)) { hit = true; break; }
      if (hit) { m.wt = 0; if (scared) { const t = m.vx; m.vx = -m.vz; m.vz = t; } } else { o.x = nx; o.z = nz; }
      if (m.vx || m.vz) o.ry = Math.atan2(-m.vz, m.vx);
      o.y = scared ? Math.abs(Math.sin(G.clock * 18 + o.n)) * .08 : 0; // little panicked hops
    }
    setInst(o);
  }
  for (let i = wobbles.length - 1; i >= 0; i--) {
    const w = wobbles[i]; w.t += dt; const a = w.a * Math.exp(-w.t * 5) * Math.sin(w.t * 26);
    if (!w.o.alive || w.t > 1) { if (w.o.alive) { w.o.tilt = 0; setInst(w.o); } wobbles.splice(i, 1); continue; }
    w.o.tilt = a; setInst(w.o);
  }
  for (const d of city.debris) {
    if (d.landed) continue; d.age += dt; d.vy -= 18 * dt;
    d.m.position.x += d.vx * dt; d.m.position.z += d.vz * dt; d.m.position.y += d.vy * dt; d.m.rotation.y += d.spin * dt;
    if (d.m.position.y <= 0) { d.m.position.y = 0; d.landed = true; d.m.quaternion.setFromAxisAngle(UPV, d.m.rotation.y); }
  }
}
function updateCamera(dt, snap) {
  if (G.cine) { cineCamera(dt); return; }
  const target = camDist() * (G.mode === 'end' ? 1.35 : 1) * (1 - G.punch * .35);
  G.camD += (target - G.camD) * (snap ? 1 : Math.min(1, dt * (G.punch > 0 ? 8 : 2.2)));
  if (G.mode === 'title') G.camYaw += dt * .12;
  else { const want = Math.PI / 4; let dy = ((want - G.camYaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; G.camYaw += dy * Math.min(1, dt * 3); }
  const pitch = .9, d = G.camD;
  const tx = B.x, ty = B.r * .6, tz = B.z, sh = G.shake > 0 && !CALM ? G.shake * .5 : 0;
  camera.position.set(tx + Math.sin(G.camYaw) * Math.cos(pitch) * d + rnd(-sh, sh), ty + Math.sin(pitch) * d, tz + Math.cos(G.camYaw) * Math.cos(pitch) * d + rnd(-sh, sh));
  camera.lookAt(tx, ty, tz);
  if (EVER && Math.abs(camera.near - Math.max(.3, d * .08)) > .1) { camera.near = Math.max(.3, d * .08); camera.updateProjectionMatrix(); }   // (thin layers of ground need the depth precision)
  scene.fog.near = d * 1.6; scene.fog.far = d * 4.2 + 24;
  sun.position.set(tx - 10 - d * .8, 11 + d * .85, tz + 7 + d * .45); sun.target.position.set(tx, 0, tz); // a lowish afternoon sun: long, readable shadows
  const sz = Math.max(14, d * 2.3); const sc = sun.shadow.camera; // the sun's shadows cover the whole view, not just round the ball
  if (Math.abs(sc.right - sz) > sz * .08) { sc.left = -sz; sc.right = sz; sc.top = sz; sc.bottom = -sz; sc.far = 80 + d * 3; sc.updateProjectionMatrix(); sun.shadow.normalBias = .015 + sz * .0012; }
}

/* ---------------- HUD ---------------- */
const fmtLost = m => UNIT === 1 ? m.toLocaleString(LOCALE(), {maximumFractionDigits: 1}) + ' m' : everFmt(m * UNIT);
const fmtM = r => UNIT !== 1 ? everFmt(r * M_PER_R * UNIT) : (r * M_PER_R).toLocaleString(LOCALE(), {minimumFractionDigits: 1, maximumFractionDigits: 1}) + ' m';
let hudKey = '';
// phones: where the row of boosts ends and where messages may start
const room = {at: -9, mh: -1, top: 140};
function hudRoom() {
  if (!PH || (G.clock - room.at < .25 && G.clock >= room.at)) return; room.at = G.clock;
  const bar = $('#boostBar');
  const mh = bar && !bar.hidden ? bar.offsetHeight : 0, top = Math.max(MP.on ? 152 : 0, 112 + mh); if (mh === room.mh && top === room.top) return;
  room.mh = mh; room.top = top; document.body.style.setProperty('--mh', mh + 'px'); document.body.style.setProperty('--ht', top + 'px');
}
// phones: nothing peeps out from behind a message
function underMsg(x, y) {
  const now = performance.now(), h = now < koTill ? 180 : now < toastTill ? toastH : now < callAt + 800 ? 44 : 0; return h > 0 && y > room.top - 18 && y < room.top + h + 34 && Math.abs(x - innerWidth / 2) < (now < koTill ? 100 : innerWidth / 2 - 8);
}
// phones: a rival off screen is a dot on the edge, in its direction from the middle of the screen
function edgeDots(list) {
  const W = innerWidth, Ht = innerHeight, L = 38, R = W - 38, T = room.top + 32, Bt = Ht - 40, put = [];
  for (const [tag, x, y, behind] of list) {
    let dx = x - W / 2, dy = y - Ht / 2; if (behind) { dx = -dx; dy = Math.abs(dy) + Ht; }
    const k = Math.min((W / 2 - 38) / Math.abs(dx || 1e-3), (dy < 0 ? Ht / 2 - T : Bt - Ht / 2) / Math.abs(dy || 1e-3)); let px = W / 2 + dx * k, py = Ht / 2 + dy * k;
    let side = px < L + 1 || px > R - 1, step = side ? (py > Ht / 2 ? -60 : 60) : (px > W / 2 ? -60 : 60);
    for (let i = 0; i < 6; i++) {
      if (px > W - 126 && py > Ht - 150) { if (side) py = Ht - 150; else px = W - 126; }   // the dash button
      if (!put.some(q => Math.hypot(q[0] - px, q[1] - py) < 58)) break; if (side) py += step; else if (px + step < L || px + step > R) py += 60; else px += step;
    }
    put.push([px, py]); tag.style.visibility = underMsg(px, py) ? 'hidden' : ''; tag.classList.toggle('down', dy > Math.abs(dx) * .6); tag.style.setProperty('--a', Math.atan2(dy, dx).toFixed(2) + 'rad'); tag.style.transform = `translate(${px.toFixed(0)}px,${py.toFixed(0)}px) translate(-50%,-50%)`;
  }
}
// how dangerous a rival is, told by shape, picture and word as well as by colour: [word, picture, outline of the mark, ring on the ground]
const GLYPH = {
  skull: '<path d="M12 4c-4.6 0-7.6 3-7.6 6.8 0 2.4 1.1 4 2.9 5V19c0 .7.5 1.2 1.2 1.2h7c.7 0 1.2-.5 1.2-1.2v-3.2c1.8-1 2.9-2.6 2.9-5C19.6 7 16.6 4 12 4z" fill="#f8f1e2"/><circle cx="9" cy="11.2" r="1.9" fill="#3b2416"/><circle cx="15" cy="11.2" r="1.9" fill="#3b2416"/><path d="M10.6 17.4v2.6M13.4 17.4v2.6" stroke="#3b2416" stroke-width="1.3"/>',
  warn: '<path d="M12 6.2v7.4" stroke="#3b2416" stroke-width="3.2" stroke-linecap="round"/><circle cx="12" cy="18" r="1.9" fill="#3b2416"/>',
  eat: '<path d="M12 12l7.4-4.6A8.7 8.7 0 1 0 19.4 16.600z" fill="#f8f1e2"/><circle cx="12.4" cy="7.4" r="1.4" fill="#3b2416"/>',
  teeth: '<path d="M4 6h16v3.200l-2.700 3.300L14.700 9.200 12 12.500 9.300 9.200 6.700 12.500 4 9.200zM4 18.500h16v-2.200l-2.700-3-2.600 3-2.700-3-2.700 3-2.600-3-2.700 3z" fill="#f8f1e2"/>',
  bolt: '<path d="M13.600 3L6 13.600h4.600L9.400 21 18 10.400h-5.200z" fill="#f8f1e2"/>'
};
const MARK = {round: '<circle cx="20" cy="20" r="17"/>', stop: '<path d="M13 3h14l10 10v14L27 37H13L3 27V13z"/>', tri: '<path d="M20 3.500L37.500 35h-35z"/>'};
const LEVEL = {
  deadly: ['RUN!', 'skull', 'stop', '#e36338'], danger: ['DODGE!', 'warn', 'tri', '#e58129'], prey: ['EDIBLE', 'eat', 'round', '#739346'],
  bite: ['BITE!', 'teeth', 'round', '#5ea5bc'], duel: ['DASH-BITE', 'bolt', 'round', '#5ea5bc'], even: ['', '', '', '']
};
const SHORT = {prey: 'EAT', duel: 'DASH'};   // under the marks on the screen edge
function tagFill(tag, lv, edge, name, size) {   // phones
  const key = lv + edge + name + size; if (tag._t === key) return; tag._t = key; const [word, pic, mark, col] = LEVEL[lv], s = document.createElement('span'), g = pic && GLYPH[pic];
  tag.innerHTML = !g ? '' : edge ? `<svg class="mk" viewBox="0 0 40 40" aria-hidden="true"><g fill="${col}" stroke="#f8f1e2" stroke-width="3" stroke-linejoin="round">${MARK[mark]}</g><g transform="translate(${mark === 'tri' ? '9.2 11.4) scale(.9' : '8 8'})">${g}</g></svg>` : `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${g}</svg><b>${T(word)}</b>`;
  s.textContent = edge ? (g ? T(SHORT[lv] || word) : size) : g ? name : `${name}, ${size}`; tag.appendChild(s); tag.style.setProperty('--k', col || 'var(--c)');
}
// a ring on the ground round each rival in sight, in the colour of its level; the ones to run from throb
const RINGS = Array.from({length: 8}, () => { const m = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.5, 40), new THREE.MeshBasicMaterial({transparent: true, depthWrite: false})); m.rotation.x = -Math.PI / 2; m.visible = false; world.add(m); return m; });
const ringsOff = () => RINGS.forEach(m => { m.visible = false; });   // (they are only updated in a game: leaving one from the pause menu must not leave them on the map)
const ringCol = Object.fromEntries(Object.entries(LEVEL).filter(([, v]) => v[3]).map(([k, v]) => [k, lin(v[3])]));
function groundRing(i, rv, lv) {
  const m = RINGS[i]; if (!m) return; m.visible = !!rv && lv !== 'even' && rv.ballG.visible && (G.mode === 'play' || G.mode === 'pause' || G.mode === 'boost'); if (!m.visible) return;
  const bad = lv === 'deadly', k = bad && !CALM ? Math.sin(G.clock * 9) * .5 + .5 : 0; m.position.set(rv.x, .12, rv.z); m.scale.setScalar(rv.r * (1 + k * .14)); m.material.color.copy(ringCol[lv]); m.material.opacity = bad ? .95 - k * .25 : lv === 'danger' ? .85 : .5;
}
const fmtDot = r => { const m = r * M_PER_R * UNIT; return m >= 1e3 ? everFmt(m) : m < 9.95 ? m.toLocaleString(LOCALE(), {minimumFractionDigits: 1, maximumFractionDigits: 1}) : String(Math.round(m)); };
function hud() {
  hudRoom(); const dots = []; let ri = 0;
  rageUI();
  // rival name tags follow their balls
  for (const rv of rivals) {
    // on screen the tag floats above the ball; off screen it sticks to the nearest edge so you always know where rivals are
    let [x, y] = screenOf(rv.x, rv.r * 2.15 + .2, rv.z); const behind = _v.z > 1, x0 = x, y0 = y; if (behind) { x = innerWidth - x; y = innerHeight * 2; }
    const W = innerWidth, Ht = innerHeight, top = PH ? room.top : boostN() && G.mode !== 'title' ? 140 : 96, bot = Ht - (PH ? 12 : MP.on ? 132 : 108),   // (room for the boosts you picked)
      [cx, cy] = PH ? screenOf(rv.x, rv.r, rv.z) : [x, y], edge = behind || cx < 8 || cx > W - 8 || cy < top || cy > bot;   // (a phone: while the middle of the ball is in sight, the tag stays with it)
    if (edge || PH) y = Math.min(bot, Math.max(top + (PH ? 30 : 14), y));
    rv.tag.hidden = G.mode === 'title' || !!rv.tutOff; rv.tag.classList.toggle('edge', edge);
    const rel = relOf(rv), prey = rel === 'prey', deadly = canSwallow(rv), danger = rel === 'bite' && !deadly, open = MP.on && rel === 'even' && !rv.safe, bite = open && rv.r * BITE_Q <= B.r,
      lv = deadly ? 'deadly' : danger ? 'danger' : prey ? 'prey' : bite ? 'bite' : open ? 'duel' : 'even', far = Math.hypot(rv.x - B.x, rv.z - B.z) / B.r,
      nm = T(rv.name), txt = `${nm}, ${fmtM(rv.rT)}`; groundRing(ri++, rv.tutOff ? null : rv, lv);
    rv.tag.classList.toggle('prey', prey); rv.tag.classList.toggle('danger', danger); rv.tag.classList.toggle('deadly', deadly);
    rv.tag.classList.toggle('bite', bite); rv.tag.classList.toggle('duel', open && !bite);   // you bite it by touching / only with a dash
    if (PH) { tagFill(rv.tag, lv, edge, nm, edge ? fmtDot(rv.rT) : fmtM(rv.rT)); rv.tag.style.setProperty('--z', deadly || danger ? Math.min(1.3, Math.max(1, 1.6 - far * .06)).toFixed(2) : 1); }   // a threat grows as it comes closer
    else if (rv.tag._t !== txt) { rv.tag.textContent = txt; rv.tag._t = txt; }
    const hw = (rv.tag.offsetWidth || 120) / 2 + (PH ? 12 : 6); x = Math.min(W - hw, Math.max(hw, x)); if (PH) rv.tag.style.visibility = underMsg(x, y - 12) ? 'hidden' : '';
    if (PH && edge) { if (!rv.tag.hidden) dots.push([rv.tag, x0, y0, behind]); }
    else rv.tag.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px) translate(-50%,-100%)`;
  }
  while (ri < RINGS.length) groundRing(ri++);
  if (dots.length) edgeDots(dots);
  // the level-up pointer: above the target when it is on screen, on the screen edge pointing at it when it is not
  const sk = $('#seek');
  if (G.seek && (G.clock > G.seek.until || !G.seek.o.alive || G.mode !== 'play' || Math.hypot(G.seek.o.x - B.x, G.seek.o.z - B.z) < B.r + G.seek.o.s + .5)) G.seek = null;
  if (!G.seek) sk.hidden = true;
  else {
    const o = G.seek.o; let [x, y] = screenOf(o.x, o.k.h * o.sc + .2, o.z); const behind = _v.z > 1, W = innerWidth, Ht = innerHeight;
    if (sk._t !== o.k.label) { sk.querySelector('span').textContent = T('Now edible: {0}', T(o.k.label)); sk._t = o.k.label; }
    sk.hidden = false;
    const sw = (sk.offsetWidth || 140) / 2 + 12;
    if (!behind && x > 40 && x < W - 40 && y > (PH ? room.top + 30 : 120) && y < Ht - 120) { x = Math.min(W - sw, Math.max(sw, x)); if (PH) sk.style.visibility = underMsg(x, y - 20) ? 'hidden' : ''; sk.classList.remove('edge'); sk.style.setProperty('--a', '90deg'); sk.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px) translate(-50%,-100%)`; }
    else {
      let dx = x - W / 2, dy = y - Ht / 2; if (behind) { dx = -dx; dy = Math.abs(dy) + Ht; }
      const hw = sw + (PH ? Math.min(62, W / 2 - sw - 4) : -2), k = Math.min((W / 2 - hw) / Math.abs(dx || 1e-3), (dy < 0 ? Ht / 2 - (PH ? room.top + 72 : 185) : Ht / 2 - 130) / Math.abs(dy || 1e-3)); let sy = Ht / 2 + dy * k;
      if (PH) { const clear = B.r * 1.25 / (G.camD * Math.tan(camera.fov * Math.PI / 360)) * Ht / 2 + 34; if (Math.abs(sy - Ht / 2) < clear) sy = Ht / 2 + (dy < 0 ? -clear : clear); }   // beside the ball, not on it
      if (PH) sk.style.visibility = underMsg(W / 2 + dx * k, sy) ? 'hidden' : '';
      sk.classList.add('edge'); sk.style.setProperty('--a', Math.atan2(dy, dx) * 180 / Math.PI + 'deg');
      sk.style.transform = `translate(${(W / 2 + dx * k).toFixed(0)}px,${sy.toFixed(0)}px) translate(-50%,-50%)`;
    }
  }
  const db = $('#dashBtn'); db.hidden = G.mode !== 'play' && G.mode !== 'count'; if (db.hidden && !joy.hidden) joyOff();
  const cd = Math.min(1, B.dashCd / dashWait()); db.classList.toggle('cd', cd > 0); $('#dashRing').setAttribute('stroke-dashoffset', (176 * cd).toFixed(1));
  if (B.fever > 0 && PH) { if (comboEl.hidden) { comboEl.hidden = false; comboEl.querySelector('b').textContent = T('Frenzy'); } comboEl.classList.add('fev'); $('#cmFill').style.width = (B.fever / feverT() * 100).toFixed(0) + '%'; }   // the same little bar counts the frenzy down
  if (B.fever > 0) $('#feverBar').style.width = (B.fever / feverT() * 100).toFixed(0) + '%';
  if (INF) { infHud(); return; } if (EVER) { everHud(); return; } $('#tmW').hidden = true;
  const t = Math.max(0, G.t), key = Math.ceil(t) + '|' + B.rT.toFixed(3) + '|' + B.tier;
  if (key === hudKey) return; hudKey = key;
  $('#tmTxt').textContent = `${Math.floor(Math.ceil(t) / 60)}:${String(Math.ceil(t) % 60).padStart(2, '0')}`;
  $('#tmRing').setAttribute('stroke-dashoffset', (88 * (1 - Math.min(1, t / DUR))).toFixed(1));
  $('#tm').classList.toggle('hurry', t <= 10 && G.mode === 'play');
  $('#szTxt').textContent = fmtM(B.rT);
  const lo = TIERS[B.tier][0], hi = TIERS[B.tier + 1] ? TIERS[B.tier + 1][0] : lo;
  $('#tierTxt').textContent = TIERS[B.tier + 1] ? `${T(TIERS[B.tier][1])} → ${T(TIERS[B.tier + 1][3])}` : T(TIERS[B.tier][1]);
  $('#szBar').style.width = (hi > lo ? Math.min(100, (B.rT - lo) / (hi - lo) * 100) : 100) + '%';
}
// after a level-up, point at the nearest thing you could not eat before but can now
function seekNew() {
  const lo = TIERS[B.tier][0] * EAT * .85, hi = B.rT * EAT; let best = null, bd = 1e9;
  for (const o of city.objs) { if (!o.alive || o.s <= lo || o.s > hi) continue; const d = Math.hypot(o.x - B.x, o.z - B.z) - o.s * 4; if (d < bd) { bd = d; best = o; } }
  G.seek = best && bd > B.r * 2 + 2 ? {o: best, until: G.clock + 7} : null;
}
function levelUp() {
  const tr = TIERS[B.tier]; sfx.level(); buzz([20, 40, 20]); seekNew();
  toast('SIZE UP', PH && tr[2] ? T('You can now swallow: {0}', T(tr[2])) : tr[2] ? T('{0}. You can now swallow: {1}', T(tr[1]), T(tr[2])) : T(tr[1]), 'lvl');
  const el = $('#sz'); el.classList.remove('up'); void el.offsetWidth; el.classList.add('up');
  sparkleAt3D(1.6);
}
let toastT = 0, toastTill = 0, toastH = 0, koTill = 0;
const toastOff = () => { clearTimeout(toastT); $('#toastBox').innerHTML = ''; toastTill = 0; };
function toast(kick, text, tone = '') {
  const box = $('#toastBox'); clearTimeout(toastT);
  if (PH) { const now = performance.now(), wait = Math.max(callAt + 800, koTill) - now, mode = G.mode; if (wait > 0) { toastT = setTimeout(() => { if (G.mode === mode) toast(kick, text, tone); }, wait + 20); return; } }   // after the big word or the knockout
  box.innerHTML = ''; const el = document.createElement('div'); el.className = 'toast card ' + tone;
  const b = document.createElement('b'), s = document.createElement('span'); b.textContent = T(kick); s.textContent = T(text); if (PH && (kick === 'SIZE UP' || kick === 'WOW')) b.hidden = true;
  el.append(b, s); box.appendChild(el); if (PH) { toastH = el.offsetHeight; toastTill = performance.now() + 2200; }
  toastT = setTimeout(() => { box.innerHTML = ''; }, 2200);
}
const pinsEl = $('#pins');
let lastPin = 0;
function screenOf(x, y, z) { _v.set(x, y, z).project(camera); return [(_v.x + 1) / 2 * innerWidth, (1 - _v.y) / 2 * innerHeight]; }
function floatLabel(text, big, shout, cls) {
  const now = performance.now(), ph = PORTRAIT(), plain = !shout && !cls; if (PH && plain && (!big || now - lastPin < 320)) return;   // a phone names only the big things, one at a time
  if (!big && now - lastPin < (ph ? 260 : 150)) return; lastPin = now; if (PH && !cls && (now < koTill || (plain && G.seek && !$('#seek').hidden))) return; if (PH && !cls) pinsEl.querySelectorAll(plain ? '.plain' : '.shout').forEach(e => e.remove());   // fewer at once on a phone
  while (pinsEl.childElementCount > (ph ? 3 : 6)) pinsEl.firstChild.remove();
  text = T(text); const [x, y] = screenOf(B.x, B.r * 2.1, B.z), el = document.createElement('div');
  el.className = 'pin' + (big ? ' big' : '') + (shout ? ' shout' : '') + (cls ? ' ' + cls : ''); el.textContent = shout || cls ? text : '+ ' + text; el.style.top = (y + rnd(-6, 6)) + 'px'; if (plain) el.classList.add('plain');
  pinsEl.appendChild(el); pinX(el, x + rnd(-30, 30)); setTimeout(() => el.remove(), 1150);
}

/* ---------------- sparkles (solid colours) ---------------- */
const sparkLayer = document.createElement('div'); sparkLayer.className = 'sparkfx'; document.body.appendChild(sparkLayer);
const STAR = 'M12 0C12.9 6.6 17.4 11.1 24 12C17.4 12.9 12.9 17.4 12 24C11.1 17.4 6.6 12.9 0 12C6.6 11.1 11.1 6.6 12 0Z';
function sparkle(x, y, light, spread = 22, rise = 0) {
  if (CALM || sparkLayer.childElementCount > 90) return;
  const cols = light ? ['#b8431a', '#b8431a', '#52cdc9'] : ['#f8f1e2', '#f8f1e2', '#f4dbd7'], sz = 7 + Math.random() * 11, el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '0 0 24 24'); el.setAttribute('width', sz); el.setAttribute('height', sz);
  el.innerHTML = `<path d="${STAR}" fill="${pick(cols)}"/>`; sparkLayer.appendChild(el);
  const x0 = x + (Math.random() - .5) * spread - sz / 2, y0 = y + (Math.random() - .5) * spread * .7 - sz / 2, dx = (Math.random() - .5) * 26, dy = rise ? -rise * rnd(.5, 1) : 18 + Math.random() * 34, r = (Math.random() - .5) * 120, t = 650 + Math.random() * 500;
  el.animate([{transform: `translate(${x0}px,${y0}px) scale(0)`, opacity: 0}, {transform: `translate(${x0 + dx * .25}px,${y0 + dy * .2}px) scale(1) rotate(${r * .3}deg)`, opacity: 1, offset: .2}, {transform: `translate(${x0 + dx}px,${y0 + dy}px) scale(0) rotate(${r}deg)`, opacity: 0}], {duration: t, easing: 'ease-out'}).onfinish = () => el.remove();
}
function sparkleAt3D(power) { const [x, y] = screenOf(B.x, B.r * 1.4, B.z); for (let k = 0; k < Math.round(5 * power); k++) sparkle(x, y, true, 60 * power, 50 * power); }
// press feedback for buttons (set by script: :active is unreliable on iPhone) and a ripple
{
  const unpress = () => document.querySelectorAll('.pressed').forEach(x => x.classList.remove('pressed'));
  ['pointerup', 'pointercancel', 'blur'].forEach(t => addEventListener(t, unpress, true));
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest('button'); if (!b || b.disabled) return; b.classList.add('pressed');
    if (!b.classList.contains('go')) return; const r = b.getBoundingClientRect();
    let w = b.querySelector(':scope > .ripw'); if (!w) { w = document.createElement('span'); w.className = 'ripw'; b.appendChild(w); }
    const d = document.createElement('span'); d.className = 'rip'; d.style.left = (e.clientX - r.left) + 'px'; d.style.top = (e.clientY - r.top) + 'px'; d.style.setProperty('--rs', Math.ceil(Math.hypot(r.width, r.height) / 8));
    w.appendChild(d); setTimeout(() => d.remove(), 500); if (e.pointerType === 'touch') buzz(6);
  }, true);
}

/* ---------------- screens ---------------- */
const veil = $('#veil'), panelEl = $('#panel');
function panel(html) { panelEl.innerHTML = html; veil.hidden = false; panelEl.scrollTop = 0; }
function closePanel() { veil.hidden = true; }
// small line icons for links and notes (they take the text colour)
const MINI = {
  people: '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2.8 19.5c.5-3.6 3-5.6 6.2-5.6s5.7 2 6.2 5.6M15.6 4.8a3.4 3.4 0 0 1 0 6.4M17.6 14.4c2 .7 3.3 2.4 3.6 5.1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  map: '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 4v14M15 6v14" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  book: '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  share: '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v11.5M7.5 8 12 3.5 16.5 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 12.5v6A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  dl: '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5V15M7.5 10.5 12 15l4.5-4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 19.5h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  cup: '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0V4ZM7.5 6H4.5v1.5A3.5 3.5 0 0 0 8 11M16.5 6h3v1.5A3.5 3.5 0 0 1 16 11M12 14v3.5M8.5 20.5h7M9.5 17.5h5v3h-5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  info: '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="7.4" r="1.3" fill="currentColor"/></svg>',
  help: '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.4 9.4a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.3-2.6 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17.6" r="1.2" fill="currentColor"/></svg>',
  gear: '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M5.5 18.5l1.9-1.9M16.6 7.4l1.9-1.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="6.6" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  inf: '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12c-2.2-3-3.6-4.5-5.7-4.5a4.5 4.5 0 0 0 0 9c2.1 0 3.5-1.5 5.7-4.5Zm0 0c2.2 3 3.6 4.5 5.7 4.5a4.5 4.5 0 0 0 0-9c-2.1 0-3.5 1.5-5.7 4.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  lock: '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
};
const ICON = {
  drag: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#f5ecd6"/><circle cx="20" cy="20" r="9" fill="none" stroke="#b8431a" stroke-width="2.5" stroke-dasharray="3 4"/><circle cx="26" cy="15" r="5" fill="#b8431a"/></svg>',
  eat: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#f5ecd6"/><circle cx="17" cy="22" r="9" fill="#b8431a"/><rect x="25" y="9" width="8" height="8" rx="2" fill="#52cdc9" transform="rotate(20 29 13)"/><rect x="7" y="8" width="6" height="6" rx="1.5" fill="#739346"/></svg>',
  rival: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#f5ecd6"/><circle cx="14" cy="23" r="6" fill="#52cdc9"/><circle cx="25" cy="18" r="9" fill="#b8431a"/><path d="M8 12l3 3M11 12l-3 3" stroke="#3b2416" stroke-width="2" stroke-linecap="round"/></svg>',
  gift: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#f5ecd6"/><rect x="11" y="17" width="18" height="13" rx="2" fill="#b8431a"/><rect x="9" y="13" width="22" height="5" rx="1.5" fill="#b8431a"/><rect x="18.5" y="13" width="3" height="17" fill="#f8f1e2"/><path d="M20 13c-3-5-8-4-6-1 1 1 4 1 6 1zm0 0c3-5 8-4 6-1-1 1-4 1-6 1z" fill="#7a2f10"/></svg>'
};
// the crest of Cache Invalidation: an endless loop of light in a cut diamond. Its pink half breaks up into pixels (the cache
// being cleared), a star flares where the loop crosses, and a few small stars sit round it
const INF_EM = '<svg class="infEm" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 2 46 24 24 46 2 24Z" fill="#3b2416" stroke="#b8431a" stroke-width="2.2" stroke-linejoin="round"/>'
  + '<path d="M24 2v3.2M24 42.8V46M2 24h3.2M42.8 24H46" stroke="#b8431a" stroke-width="2.2" stroke-linecap="round"/>'
  + '<g transform="matrix(.78 0 0 .78 5.28 5.28)"><circle cx="19" cy="11.5" r=".9" fill="#f5ecd6"/><circle cx="29" cy="36.5" r=".9" fill="#f5ecd6"/><circle cx="30.5" cy="10.5" r=".65" fill="#b8431a"/><circle cx="17" cy="37" r=".65" fill="#b8431a"/>'
  + '<path fill="#f5ecd6" fill-rule="evenodd" d="M24 24C20 15 7.5 15 7.5 24S20 33 24 24ZM24 24C21 28.2 11.6 28.2 11.6 24S21 19.8 24 24Z"/>'
  + '<path fill="#b8431a" d="M24 24C26.5 29 29.8 31 32.6 31.2V27.6C29.8 27.4 27 26.2 24 24ZM24 24C26.5 19 29.8 17 32.6 16.8V20.4C29.8 20.6 27 21.8 24 24Z"/>'
  + '<g class="px" fill="#b8431a"><rect x="33.8" y="16.4" width="3" height="3"/><rect x="37.9" y="18.7" width="2.4" height="2.4"/><rect x="33.8" y="28.6" width="3" height="3"/><rect x="37.9" y="26.9" width="2.4" height="2.4"/><rect x="40.6" y="23" width="1.9" height="1.9"/></g>'
  + '<path class="fl" fill="#f5ecd6" d="M24 17.6 24.8 23.2 30.4 24 24.8 24.8 24 30.4 23.2 24.8 17.6 24 23.2 23.2Z"/></g></svg>';
const fmtBig = m => m.toLocaleString(LOCALE(), {maximumFractionDigits: 1});
function title() {
  ringsOff();
  { const r = $('#rage'); if (r) r.hidden = true; $('#dashBtn').classList.remove('cayOn'); }
  boostReset();
  G.mode = 'title'; INF = EVER = false; document.body.classList.remove('ttlLow'); $('#hud').classList.add('off'); $('#hint').hidden = true; $('#tags').hidden = true; $('#dashBtn').hidden = true; joyOff(); comboEl.hidden = true; endFever();
  const best = store.get('best', 0), seen = store.get('seen', false), exOk = store.get('explore', false), lb = !!lbUrl();
  // one screen, no scrolling on a small phone: play first, the two other modes under it, then a row of small tiles.
  // How to play and the settings have pages of their own (a first game starts with the tutorial anyway)
  const ball = ballPick();
  panel(`<div class="langs" role="group" aria-label="${T('Language')}">${LANGS.map(([id, short, name]) => `<button type="button" data-l="${id}" lang="${id}" title="${name}" aria-label="${name}"${id === LANG ? ' class="on" aria-pressed="true"' : ''}>${short}</button>`).join('')}</div>
    <h1>${T('<span>Bowl</span> Over')}</h1>
    <p class="tagline">${T('<b>Swallow everything smaller than you</b> and keep growing. You have <b>{0} seconds</b>', DUR)}</p>
    <button class="go" id="start">${T('Start rolling')}${best ? `<small class="gsub">${T('Your best: {0}', fmtBig(best) + ' m')}</small>` : ''}</button>
    <button class="go ever" id="toEver">${MINI.inf}${T('Endless Roll')}${store.get('everBest', 0) ? `<small class="gsub">${T('Best: {0}', everFmt(store.get('everBest', 0)))}</small>` : ''}</button>
    <button class="go inf" id="toInf"${seen ? '' : ' disabled'}>${INF_EM}<span class="infTx"><b>${T('SURVIVAL')}</b><small class="gsub">${!seen ? `${MINI.lock}${T('Play 1 game to unlock')}` : store.get('infBest', 0) ? T('Best: {0}', infFmt(store.get('infBest', 0))) : T('You keep shrinking: eat to live')}</small></span></button>
    ${mpUrl() ? `<button class="go out" id="toMp">${MINI.people}${T('Play with friends')}</button>` : ''}
    <div class="tiles"><button class="tile ball" id="toBalls" type="button">${skinCv(ball)}<span>${T('Your balls')}</span></button>${lb ? `<button class="tile" id="toBoard" type="button">${MINI.cup}<span>${T('Leaderboard')}</span></button>` : ''}<button class="tile${exOk ? '' : ' locked'}" id="toExplore" type="button"${exOk ? '' : ' aria-disabled="true"'}>${exOk ? MINI.map : MINI.lock}<span>${T('Explore')}</span></button><button class="tile" id="toHow" type="button">${MINI.help}<span>${T('How to play')}</span></button><button class="tile" id="toSet" type="button">${MINI.gear}<span>${T('Settings')}</span></button><button class="tile" id="toAbout" type="button">${MINI.info}<span>${T('About')}</span></button></div>`);
  paintSkins(panelEl); panelEl.querySelectorAll('.langs button').forEach(b => { b.onclick = () => { setLang(b.dataset.l); title(); const on = panelEl.querySelector('.langs .on'); if (on) on.focus({preventScroll: true}); }; });
  $('#start').onclick = () => store.get('tut', false) ? startGame() : startTutorial(); if ($('#toMp')) $('#toMp').onclick = () => mpMenu(); $('#toInf').onclick = () => { INF = true; startGame(); }; $('#toEver').onclick = () => { EVER = true; startGame(); }; if ($('#toBoard')) $('#toBoard').onclick = () => lbPage(); $('#toAbout').onclick = () => about(title);
  $('#toExplore').onclick = () => { if (exOk) { explore(); return; } const t = $('#toExplore span'); t.textContent = T('Play 1 game'); setTimeout(() => { if (t.isConnected) t.textContent = T('Explore'); }, 1600); };   // locked: says how to open it
  $('#toHow').onclick = howTo; $('#toSet').onclick = settings; $('#toBalls').onclick = () => ballsPage();
}
// how to play: the three steps that used to fill the title screen, and the tutorial again
function howTo() {
  panel(`<h2>${T('Roll, swallow, grow')}</h2>
    <div class="steps"><div>${ICON.drag}<span>${DESK ? T('<b>WASD / arrow keys</b> to roll, <b>Space</b> to dash.') : T('<b>Touch and drag</b> anywhere to roll, <b>double-tap</b> or press ⚡ to dash.')}</span></div><div>${ICON.eat}<span>${T('Swallow things <b>smaller than you</b>. Swallow {0} in a row to start a <b>Frenzy</b>.', FEVER_AT)}</span></div><div>${ICON.rival}<span>${T('Rival balls: <b>swallow the smaller ones</b>, dodge the bigger ones!')}</span></div><div>${ICON.gift}<span>${T('Grow past a milestone to <b>pick a boost</b>. Beat your best size to <b>unlock new balls</b>.')}</span></div></div>
    <button class="go" id="howTut">${T('Replay the tutorial')}</button><button class="go alt" id="howBack">${T('Back')}</button>`);
  $('#howBack').onclick = title; $('#howTut').onclick = () => { closePanel(); buildCity(); startTutorial(); };
}
function settings() {
  panel(`<h2>${T('Settings')}</h2>
    <div class="opts col"><label class="tog"><span>${T('Sound')}</span><input type="checkbox" id="sndT" ${G.sound ? 'checked' : ''}><i></i></label><label class="tog"><span>${T('Light graphics')}<small>${T('For slower devices. Reloads the game')}</small></span><input type="checkbox" id="gfxT" ${LITE ? 'checked' : ''}><i></i></label></div>
    <button class="go alt" id="setBack">${T('Back')}</button>`);
  $('#sndT').onchange = e => { G.sound = e.target.checked; store.set('sound', G.sound); if (G.sound) tone(880, .08, 'triangle', .1); };
  $('#gfxT').onchange = e => { store.set('gfx', e.target.checked ? 'lite' : 'full'); location.reload(); };
  $('#setBack').onclick = title;
}
function about(back) {
  panel(`<h2>${T('About')}</h2>
    <p class="aboutTx">${T('Roll a bowling ball through the city, swallow everything smaller than you and keep growing.')}</p>
    <p class="aboutTx">${T('Based on Cache Lăn by {0}. Graphics inspired by {1}.', 'Bùi Việt Dũng', '<a href="https://github.com/QingTian1927/rune-race" target="_blank" rel="noopener">Rune Race</a>')}</p>
    <button class="go alt" id="abBack">${T('Back')}</button>`);
  $('#abBack').onclick = back;
}
function startGame() {
  endTutorial();
  ac(); closePanel(); try { window.focus(); } catch (e) {} input.keys.clear(); buildCity(EVER ? everPlan() : undefined); if (EVER) everBegin(); resetBalls(); updateCamera(0, true); THESEUS.length = 0;
  G.t = DUR; G.lastSec = DUR + 1; G.mode = 'count'; G.ended = 0; G.dead = null; G.prevR = undefined; G.pGrow = 0; G.rivalsEaten = 0; G.path = []; G.pathT = 0; endCineCleanup(); G.slow = 0; G.seek = null; wallTip = false; collNew = 0; G.phewAt = -9; callEl.hidden = true; hudKey = ''; comboEl.hidden = true; endFever(); $('#tags').hidden = false; hud(); $('#hud').classList.remove('off');
  G.fevers = 0; G.bites = 0; G.rage = 0; G.counters = 0; G.rageAt = 0; if (INF) infStart(); if (EVER) everStart(); boostReset(); rageUI();
  const c = $('#count'); let n = 3;
  const tick = () => {
    if (G.mode !== 'count') { c.hidden = true; return; }
    c.innerHTML = `<span>${n > 0 ? n : T('Roll!')}</span>`; tone(n > 0 ? 520 : 880, .12, 'triangle', .12, 1.05);
    if (n-- > 0) setTimeout(tick, 650); else { G.mode = 'play'; setTimeout(() => { c.hidden = true; }, 600); if (DESK || !store.get('seen', false)) $('#hint').hidden = false; }
  };
  c.hidden = false; tick();
}
/* ---------------- payback: get bitten and you get "Cay" (up to 3). With some Cay, dash into a rival your size or bigger
   (not one big enough to swallow you) to bite it back. Weaker than their bites: the rival loses 5-8 % and some of its
   load, you get a third of that; at most 3 a game, 8 s apart. The rival yelps and keeps away from you for a while. */
const RAGE_MAX = 3, RAGE_MAXUSE = 3, RAGE_CD = 8;
const rageReady = () => G.mode === 'play' && (G.rage || 0) > 0 && (G.counters || 0) < RAGE_MAXUSE && G.clock >= (G.rageAt || 0);
function rageGain() {
  if (G.mode !== 'play' || (G.counters || 0) >= RAGE_MAXUSE) return; G.rage = Math.min(RAGE_MAX, (G.rage || 0) + 1); rageUI(true);
  if (!store.get('rageTip', false)) { store.set('rageTip', true); if (G.tut) return;   // the tutorial explains it itself
    setTimeout(() => { if (G.mode === 'play') toast('ANGRY?', DESK ? 'Press Space to dash into the ball that bit you and bite it back!' : 'Press the dash button to hit the ball that bit you and bite it back!', 'lvl'); }, 1300); }
}
const TEETH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5h18l-2.2 4-2.3-3.2-2.2 3.4L12 8.3l-2.3 3.4-2.2-3.4-2.3 3.2L3 7.5Zm0 9h18l-2.2-4-2.3 3.2-2.2-3.4-2.3 3.4-2.3-3.4-2.2 3.4-2.3-3.2L3 16.5Z" fill="currentColor"/></svg>';
function rageUI(pop) {
  let el = $('#rage');
  if (!el) { el = document.createElement('div'); el.id = 'rage'; el.className = 'cay'; el.setAttribute('aria-label', T('Payback: dash into a rival to bite it back')); el.innerHTML = `<i class="rt">${TEETH}</i><span class="rd"><i></i><i></i><i></i></span>`; document.body.appendChild(el); }
  const show = G.mode === 'play' && (G.rage || 0) > 0 && (G.counters || 0) < RAGE_MAXUSE, cd = G.clock < (G.rageAt || 0);
  if (el.hidden === show) el.hidden = !show;
  el.classList.toggle('cd', cd); el.querySelectorAll('.rd i').forEach((d, i) => d.classList.toggle('on', i < (G.rage || 0)));
  const db = $('#dashBtn'); if (db) db.classList.toggle('cayOn', show && !cd);
  if (show && db && !db.hidden) { const r = db.getBoundingClientRect(); if (r.height) { el.style.bottom = Math.round(innerHeight - r.top - 11) + 'px'; el.style.right = Math.round(innerWidth - r.right + r.width / 2 - el.offsetWidth / 2) + 'px'; } }   // sits just above the dash button, wherever that is
  if (pop && show) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
}
function counterBite(rv) {
  G.rage--; G.counters = (G.counters || 0) + 1; G.rageAt = G.clock + RAGE_CD;
  const r0 = rv.rT; rv.rT = Math.max(rv.r0 || .4, rv.rT * (1 - rnd(.05, .08))); const lost = r0 - rv.rT;
  knockOff(rv, Math.min(10, rv.items.length));
  const m0 = B.rT * M_PER_R; B.rT += lost * .33; const got = B.rT * M_PER_R - m0;   // a third of what it lost
  rv.tired = rnd(15, 20); rv.bitesLeft = bitesFor(rv); rv.goal = {flee: true}; rv.think = 1.6; rv.chaseT = 0; rv.seekT = 0; rv.bitNow = true;
  shoutAt(rv.x, rv.r * 2.2, rv.z, rv.pers === 'tease' ? pick(["I'm not playing with you!", "Hmph! I'm angry!", 'That hurts!']) : pick(['Ui da!', 'You dare bite me?', 'Ah! Run!']));
  floatLabel(T('Payback! + {0}', fmtBig(got) + ' m'), true, true);
  if (!CALM) { const [x, y] = screenOf(rv.x, rv.r, rv.z), [, y2] = screenOf(rv.x, rv.r * 2, rv.z), w = Math.max(84, Math.min(190, Math.abs(y - y2) * 2.2));
    const el = fxSpawn('bite big counter', JAWS('#b8431a'), x, y, w, 520); el.style.setProperty('--th', Math.round(w * .16) + 'px'); for (let k = 0; k < 9; k++) sparkle(x, y, false, 70, 30); }
  callout('PAYBACK!', 'gold', true); sfx.bite(); buzz([30, 20, 50]); G.punch = .25; G.shake = .3; rageUI();
}
/* ---------------- first-time tutorial: how to move, eat and dash. Once, skippable, the clock does not run ---------------- */
const tutEl = $('#tut'), handEl = $('#tutHand');
const TUT = () => [
  {k: 'Move', t: DESK ? T('<b>WASD</b> or the <b>arrow keys</b> to roll. Roll to the thing with the glowing ring.') : T('<b>Touch</b> anywhere, then <b>drag</b> towards the thing with the glowing ring.'), done: () => B.eaten >= 1},
  {k: 'Swallow to grow', t: T('Swallow <b>5 more things smaller than you</b>. Bigger things block your way.'), done: s => B.eaten - s.e0 >= 5},
  {k: 'Dash', t: DESK ? T('Press <b>Space</b> to dash.') : T('<b>Double-tap</b> or press <b>⚡</b> to dash.'), done: () => B.dash > 0},
  {k: 'Swallow a rival', t: T('A ball marked {0} is smaller than you. <b>Roll into it!</b>', `<span class="ttag prey">${T('EDIBLE')}</span>`), limit: 25,
    enter: s => { s.rv = tutRival(0, .55, 3); }, done: s => !s.rv || !s.rv.alive, hand: s => s.rv && s.rv.alive && screenOf(s.rv.x, s.rv.r, s.rv.z)},
  {k: 'Bitten? Bite back!', t: T('A ball marked {0} is bigger than you: touch it and it bites. Here it comes!', `<span class="ttag danger">${T('DODGE!')}</span>`), limit: 50,
    enter: s => { s.rv = tutRival(2, 1.35, 4); s.ph = 'come'; s.b0 = G.bites || 0; G.rage = 0; G.rageAt = 0; G.counters = 0; },
    tick: s => { const T = s.rv; if (!T || !T.alive) { s.ph = 'run'; }
      if (s.ph === 'come') { const dx = B.x - T.x, dz = B.z - T.z, d = Math.hypot(dx, dz) || 1; T.vx = dx / d * 3.2; T.vz = dz / d * 3.2;   // it rolls at you...
        if ((G.bites || 0) > s.b0 || G.clock - s.t0 > 9) { if ((G.bites || 0) <= s.b0) bitten(T, 'light'); s.ph = 'pay'; s.tp = G.clock; T.tired = 99;   // ...bites (or we let it, if you kept away)
          tutText(DESK ? T('Every bite charges your <b>payback</b>. <b>Roll towards the Sky Ball and press Space</b> to bite it back!') : T('Every bite charges your <b>payback</b>: the dash button gets a <b>red rim</b>. <b>Roll towards the Sky Ball and dash</b> to bite it back!')); } }
      else if (s.ph === 'pay') { T.vx = T.vz = 0; if ((G.counters || 0) > 0 || G.clock - s.tp > 22) { s.ph = 'run'; } }   // it waits for your payback
      if (s.ph === 'run' && !s.tr) { s.tr = G.clock; if (T) { T.vx = T.vz = 0; } s.big = tutRival(3, 2.3, 5, true);
        tutText(T('A ball marked {0} is twice your size: <b>stay well away</b>, it swallows you whole!', `<span class="ttag deadly">${T('RUN!')}</span>`)); } },
    done: s => s.tr && G.clock - s.tr > 4.5,
    hand: s => { if (s.ph !== 'pay' || DESK) return null; const r = $('#dashBtn').getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2 + 10] : null; }},
  {k: 'Ready!', t: T('Swallow without a break to start a <b>Frenzy</b>, and <b>pick a boost</b> at every milestone. You have <b>{0} seconds</b>!', DUR), done: () => false, last: true}
];
const tut = {on: false, step: 0, s: {}, tgt: null, steps: [], meet: false};
const tutText = h => { tutEl.querySelector('p').innerHTML = h; tutEl.classList.remove('pop'); void tutEl.offsetWidth; tutEl.classList.add('pop'); };
// bring one rival in for a lesson: the given size next to you, in front of the camera; the others stay out of it
function tutRival(k, q, dist, keep) {
  const rv = rivals.find(r => r.k === k); if (!rv) return null;
  rivals.forEach(r => { if (r !== rv && !(keep && !r.tutOff && r.alive)) r.tutOff = true; }); rv.tutOff = false;
  if (!rv.alive) return null; rv.rT = rv.r = Math.max(.12, B.r * q); rv.vx = rv.vz = 0; rv.tired = 99; rv.goal = null;
  // somewhere you can see it: below the ball (the lesson card sits on top), not under the dash button
  const W = innerWidth, H = innerHeight; let best = null;
  for (const f of [1, .8, .6, .45, .3]) for (const da of [0, .5, -.5, 1, -1, 1.4, -1.4]) {
    const a = G.camYaw + da + (k === 3 ? .7 : k === 2 ? -.3 : .2), d = B.r + rv.r + dist * f, x = B.x + Math.sin(a) * d, z = B.z + Math.cos(a) * d, [sx, sy] = screenOf(x, rv.r, z);
    if (sx > 50 && sx < W - 50 && sy > H * .42 && sy < H - 170) { best = [x, z]; break; } }
  if (!best) { const a = G.camYaw + .3, d = B.r + rv.r + 1; best = [B.x + Math.sin(a) * d, B.z + Math.cos(a) * d]; }
  [rv.x, rv.z] = best;
  $('#tags').hidden = false; tut.meet = true; return rv;
}
function startTutorial() {
  ac(); closePanel(); try { window.focus(); } catch (e) {} input.keys.clear(); resetBalls(); updateCamera(0, true);
  Object.assign(G, {t: DUR, mode: 'play', tut: true, ended: 0, slow: 0}); hudKey = ''; hud(); $('#hud').classList.remove('off'); $('#tags').hidden = true; $('#hint').hidden = true;
  tut.on = true; tut.meet = false; tut.steps = TUT(); rivals.forEach(r => { r.tutOff = true; }); tutStep(0); tutEl.hidden = false;
}
function tutStep(n) {
  tut.step = n; const st = tut.steps[n]; tut.s = {e0: B.eaten, t0: G.clock}; tut.tgt = null;
  tutEl.querySelector('.tk').textContent = `${n + 1}/${tut.steps.length}, ${T(st.k)}`; tutEl.querySelector('p').innerHTML = st.t;
  tutEl.querySelector('.dots').innerHTML = tut.steps.map((_, k) => `<i class="${k < n ? 'ok' : k === n ? 'on' : ''}"></i>`).join('');
  const go = tutEl.querySelector('.go'); go.hidden = !st.last && !st.info; go.textContent = st.info ? T('Got it') : T('Start the {0} seconds', DUR); tutEl.querySelector('.skip').hidden = !!st.last;
  tutEl.classList.remove('pop'); void tutEl.offsetWidth; tutEl.classList.add('pop');
  if (n) { sfx.level(); sparkleAt3D(1); }
  if (st.enter) st.enter(tut.s);
}
function tutTick() {
  if (!tut.on) return; const st = tut.steps[tut.step];
  if (st.tick) st.tick(tut.s);
  if (st.done(tut.s) || (st.limit && G.clock - tut.s.t0 > st.limit)) { tutStep(tut.step + 1); return; }   // never stuck: a lesson moves on by itself after a while
  // step 1: point at one small thing close by
  if (tut.step === 0) {
    if (!tut.tgt || !tut.tgt.alive) { let bd = 1e9; tut.tgt = null; forNear(B.x, B.z, 6, o => { if (!o.alive || o.s > B.r * EAT) return; const d = Math.hypot(o.x - B.x, o.z - B.z); if (d > 1.6 && d < bd) { bd = d; tut.tgt = o; } }); }
    if (tut.tgt) { const [x, y] = screenOf(tut.tgt.x, 0, tut.tgt.z); handEl.hidden = false; handEl.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`; } else handEl.hidden = true;
  } else if (st.hand) { const p = st.hand(tut.s); if (p) { handEl.hidden = false; handEl.style.transform = `translate(${p[0].toFixed(0)}px,${p[1].toFixed(0)}px)`; } else handEl.hidden = true; }
  else handEl.hidden = true;
}
function endTutorial() { tut.on = false; tut.meet = false; G.tut = false; tutEl.hidden = true; handEl.hidden = true; }
tutEl.querySelector('.skip').onclick = () => { store.set('tut', true); startGame(); };
tutEl.querySelector('.go').onclick = () => { const st = tut.steps[tut.step]; if (st && st.info) tutStep(tut.step + 1); else { store.set('tut', true); startGame(); } };   // the read-only steps move on with a tap

function pause() {
  if (MP.on) { mpMenuInGame(); return; }
  if (G.mode !== 'play') return; G.mode = 'pause'; joyOff();
  panel(`<p class="ctx">${T('Paused')}</p><h2>${T('Your ball is resting')}</h2><p>${INF ? T('You are <b>{0}</b> wide. You have lasted <b>{1}</b>, wave {2}.', fmtM(B.rT), infFmt(infT()), G.infW) : EVER ? T('You are <b>{0}</b> wide. You have rolled for <b>{1}</b>, zone {2}.', fmtM(B.rT), infFmt(infT()), EV.n + 1) : T('You are <b>{0}</b> wide, with <b>{1} seconds</b> to go.', fmtM(B.rT), Math.ceil(G.t))}</p>
    <label class="tog"><span>${T('Sound')}</span><input type="checkbox" id="sndT" ${G.sound ? 'checked' : ''}><i></i></label>
    <button class="go" id="resume">${T('Resume')}</button>${EVER ? `<button class="link" id="finish">${T('Stop here and see the result')}</button>` : G.tut ? '' : `<button class="link" id="tutAgain">${T('Replay the tutorial')}</button>`}<div class="row2"><button class="go alt" id="restart">${T('Restart')}</button><button class="go alt" id="home">${T('Home')}</button></div>`);
  $('#sndT').onchange = e => { G.sound = e.target.checked; store.set('sound', G.sound); };
  $('#resume').onclick = () => { closePanel(); G.mode = 'play'; };
  $('#restart').onclick = startGame; $('#home').onclick = () => { endTutorial(); buildCity(); resetBalls(); title(); };
  if (EVER) { everSave(); $('#finish').onclick = () => { closePanel(); endGame(); }; }
  if ($('#tutAgain')) $('#tutAgain').onclick = () => { buildCity(); startTutorial(); };
}
$('#pauseBtn').onclick = pause;
document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play') pause(); });
function endGame() {
  document.body.classList.remove('danger'); G.dangerOn = false;
  G.mode = 'end'; G.ended = G.clock; sfx.end(); $('#dashBtn').hidden = true; comboEl.hidden = true; endFever(); buzz([30, 60, 30]); store.set('seen', true);
  joyOff(); $('#hint').hidden = true;
  if (INF) { infEnd(); return; } if (EVER) { everEnd(); return; }
  if (G.dead) toast('SWALLOWED', T('{0} swallowed you at {1}', T(G.dead.name), fmtM(B.rT)), 'lvl');
  else toast('TIME UP', T('Your ball is {0} wide', fmtM(B.rT)), 'lvl');
  setTimeout(G.dead ? results : cityShot, G.dead ? 1900 : 1500);
}
/* the end shot: after the clock runs out the camera pulls up and away from the ball in one long eased arc, turning a
   little, until the whole city is in view; the path you rolled is drawn on the ground as it goes, a beam marks where
   you ended up, then the results slide in while the camera keeps circling slowly behind them. Tap to skip. */
const CINE_HOLD = .3, CINE_FLY = 2.3, CINE_LOOK = 1.1, easeIO = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function cityShot() {
  closePanel(); if (CALM) { results(); return; }
  const look0 = new THREE.Vector3(B.x, B.r * .6, B.z), d0 = camera.position.distanceTo(look0), yaw0 = G.camYaw;
  // the final framing: back off until the whole city (and you) fits on this screen, phone or laptop
  // ...but never so far that the edge of the countryside shows: every screen corner must still look down onto the land
  const yaw1 = yaw0 + .62, p1 = 1.15, cam = camera.clone(), pts3 = [[-H, -H], [H, -H], [H, H], [-H, H], [B.x, B.z]].map(([x, z]) => new THREE.Vector3(x, 0, z));
  const LAND = (LITE ? 95 : 150) + H * .55, ray = new THREE.Raycaster(), corner = new THREE.Vector2(), hit = new THREE.Vector3(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const place = d => { cam.position.set(Math.sin(yaw1) * Math.cos(p1) * d, Math.sin(p1) * d, Math.cos(yaw1) * Math.cos(p1) * d); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); };
  const fits = () => pts3.every(v => { const q = v.clone().project(cam); return Math.abs(q.x) < .9 && Math.abs(q.y) < .86; });
  const hidden = () => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([x, y]) => { ray.setFromCamera(corner.set(x, y), cam); return ray.ray.intersectPlane(ground, hit) && Math.max(Math.abs(hit.x), Math.abs(hit.z)) < LAND; });
  let d1 = 90; for (; d1 < 420; d1 += 5) { place(d1); if (fits()) break; }
  while (d1 > 70) { place(d1); if (hidden()) break; d1 -= 5; }
  G.cine = {t: 0, look0, d0, yaw0, yaw1, p0: .9, p1, d1, done: false, orbit: 0};
  document.body.classList.add('cine'); sfx.whoosh();
  if (TERR) TERR.receiveShadow = false; sun.shadow.bias = -.0015;
  // the trail: a flat pink ribbon, as wide as the ball was at each point, revealed from the start as the camera rises
  const pts = (G.path || []).concat([[B.x, B.z, B.r]]);
  if (pts.length > 1) {
    const pos = [], idx = [];
    pts.forEach(([x, z, r], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const w = .35 + r * .3; pos.push(x - tz * w, .09, z + tx * w, x + tz * w, .09, z - tx * w); if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.setDrawRange(0, 0);
    const trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({color: lin('#b8431a'), transparent: true, opacity: .85, depthWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -2}));
    trail.renderOrder = 2; scene.add(trail); G.cine.trail = trail; G.cine.nIdx = idx.length;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(.6 + pts[0][2] * .4, 20), new THREE.MeshBasicMaterial({color: 0xffffff, fog: false, depthWrite: false})); dot.rotation.x = -Math.PI / 2; dot.position.set(pts[0][0], .1, pts[0][1]); dot.renderOrder = 3; scene.add(dot); G.cine.dot = dot;
  }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.5 + B.r * .25, .5 + B.r * .25, 1, 16, 1, true), new THREE.MeshBasicMaterial({color: lin('#b8431a'), transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide}));
  beam.position.set(B.x, 0, B.z); scene.add(beam); G.cine.beam = beam;
  const tag = document.createElement('div'); tag.className = 'cineTag'; tag.textContent = `${T('You')}, ${fmtM(B.rT)}`; document.body.appendChild(tag); G.cine.tag = tag;
  G.cine.skip = e => { if (G.cine && !G.cine.done) { e.preventDefault(); G.cine.t = Math.max(G.cine.t, CINE_HOLD + CINE_FLY + CINE_LOOK); } };
  addEventListener('pointerdown', G.cine.skip, {capture: true});
}
function cineCamera(dt) {
  const c = G.cine; c.t += dt; const k = easeIO(Math.min(1, Math.max(0, (c.t - CINE_HOLD) / CINE_FLY)));
  const lx = c.look0.x * (1 - k), ly = c.look0.y * (1 - k), lz = c.look0.z * (1 - k);           // look from the ball towards the middle of the city
  const d = c.d0 * Math.pow(c.d1 / c.d0, k), yaw = c.yaw0 + (c.yaw1 - c.yaw0) * k + c.orbit, pitch = c.p0 + (c.p1 - c.p0) * k;
  camera.position.set(lx + Math.sin(yaw) * Math.cos(pitch) * d, ly + Math.sin(pitch) * d, lz + Math.cos(yaw) * Math.cos(pitch) * d); camera.lookAt(lx, ly, lz);
  // far away, the flat layers of the ground (plots, roads, kerbs) sit too close in depth and start to flicker: push the near plane out with the camera
  { const near = Math.max(.3, d * .25), far = Math.max(500, d * 2 + 120); if (Math.abs(camera.near - near) > .01 || camera.far !== far) { camera.near = near; camera.far = far; camera.updateProjectionMatrix(); } }
  scene.fog.near = d * 1.3; scene.fog.far = d * 3 + 160;
  sun.position.set(lx - 10 - d * .3, 30 + d * .5, lz + 7 + d * .2); sun.target.position.set(lx, 0, lz);
  const sz = Math.min(H + 8, Math.max(14, d * .55)), sc = sun.shadow.camera; if (Math.abs(sc.right - sz) > sz * .05) { sc.left = -sz; sc.right = sz; sc.top = sz; sc.bottom = -sz; sc.far = 120 + d * 2; sc.updateProjectionMatrix(); sun.shadow.normalBias = .02 + sz * .0015; }
  if (c.trail) c.trail.geometry.setDrawRange(0, Math.floor(c.nIdx * Math.min(1, k * 1.15) / 3) * 3);
  const bh = 6 + 34 * k; c.beam.scale.y = bh; c.beam.position.y = bh / 2; c.beam.material.opacity = .32 * Math.min(1, k * 2);
  let [x, y] = screenOf(B.x, bh * .85, B.z); x = Math.min(innerWidth - 70, Math.max(70, x)); y = Math.max(60, y); c.tag.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px) translate(-50%,-100%)`; c.tag.style.opacity = Math.min(1, k * 2.5);
  if (c.t >= CINE_HOLD + CINE_FLY) c.orbit += dt * .035;   // a moment to take in the whole city, already turning slowly
  if (!c.done && c.t >= CINE_HOLD + CINE_FLY + CINE_LOOK) { c.done = true; removeEventListener('pointerdown', c.skip, {capture: true}); sfx.level(); results(); }
}
function endCineCleanup() {
  const c = G.cine; if (!c) return; G.cine = null; document.body.classList.remove('cine');
  for (const m of [c.trail, c.dot, c.beam]) if (m) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
  c.tag && c.tag.remove(); removeEventListener('pointerdown', c.skip, {capture: true}); camera.near = .3; camera.far = 500; camera.updateProjectionMatrix();
  if (TERR) TERR.receiveShadow = !LITE; sun.shadow.bias = -.0006;
}

/* ---------------- explore: a free camera over the living city, nothing to eat (unlocked by playing one game to the end) ----------------
   It lives beside the game rather than inside it: its own mode, its own input, its own camera; the ball and the rivals are
   just hidden. Leaving it rebuilds the city, so the next game starts exactly as it always does. */
const EX = {on: false};
const exSpots = () => [['Central Square', 'central'], ['Primary Tower', 'primary'], ['Piggy bank', 'pigM'], ['Giant wallet', 'walletM']]
  .map(([n, id]) => { const o = city.landmarks.find(l => l.k.id === id); return o && {n, id, x: o.x, z: o.z, d: 22 + o.s * 5}; }).filter(Boolean)
  .concat([{n: 'The lake', x: LAKE.x - 6, z: 0, d: 70}, {n: 'Rice terraces', x: -(IN + 20), z: 0, d: 60}]);
const exPitch = d => .62 + (1.15 - .62) * Math.min(1, Math.max(0, (d - 6) / 120));   // low over the street close up, more of a map from high up
const EX_DMIN = 5, EX_DMAX = LITE ? 140 : 230, EX_ROAM = IN + 30;
function explore() {
  if (!store.get('explore', false)) return;
  closePanel(); ringsOff(); G.mode = 'explore'; EX.on = true; document.body.classList.add('explore');
  B.ballG.visible = false; B.blob.visible = false; B.x = B.z = 1e4;                     // out of everyone's way: nobody runs from it
  rivals.forEach(rv => { rv.ballG.visible = false; rv.blob.visible = false; if (rv.tag) rv.tag.hidden = true; });
  if (TERR) TERR.receiveShadow = false; sun.shadow.bias = -.0015;
  const sp = exSpots()[0] || {x: 0, z: 0, d: 40};
  Object.assign(EX, {x: sp.x, z: sp.z, d: sp.d, yaw: G.camYaw, gx: sp.x, gz: sp.z, gd: sp.d, gyaw: G.camYaw, fly: null, pts: new Map(), keys: new Set(), pick: null, pickT: 0});
  const ui = document.createElement('div'); ui.id = 'exUI';
  ui.innerHTML = `<button class="exBack" id="exBack">← ${T('Home')}</button><div class="exHint">${DESK ? T('Drag to move, scroll to zoom, right-drag to turn, double-click to fly there') : T('Drag to move, pinch to zoom and turn, double-tap to fly there')}<br>${T('Tap the Central Tower, the Primary Tower… for their secrets')}</div>
    <div class="exSpots">${exSpots().map((p, i) => `<button data-i="${i}"${p.id && SECRETS[p.id] && !secretDone(p.id) ? ' class="unread"' : ''}>${T(p.n)}</button>`).join('')}</div><div class="exSecret" id="exSecret" hidden></div><div class="exPoint off" id="exPoint"><span>${T('Tap here for its secret')}</span></div><div class="exTag" id="exTag" hidden></div>
    <button class="exCollBtn" id="exCollBtn">${MINI.book}${T('Collection')} <b>${coll.size}/${COLL_ALL.length}</b></button><button class="exSlotBtn" id="exSlotBtn">${SLOT_IC}${T('Spin an event')}</button><div class="exSlot" id="exSlot" hidden>${slotHTML('', `✦ ${T('Event')} ✦`)}</div><div class="exToast" id="exToast" hidden></div>`;
  document.body.appendChild(ui); EX.ui = ui; exEvStart();
  $('#exBack').onclick = exitExplore; $('#exCollBtn').onclick = collOpen; $('#exSlotBtn').onclick = exSlot;
  ui.querySelectorAll('.exSpots button').forEach(b => b.onclick = () => { const p = exSpots()[+b.dataset.i]; exFly(p.x, p.z, p.d); EX.flyPoint = p.id && SECRETS[p.id] ? city.landmarks.find(l => l.k.id === p.id) : null; });   // landing on a landmark points at it
  setTimeout(() => ui.classList.add('in'), 30); setTimeout(() => { const h = ui.querySelector('.exHint'); if (h) h.classList.add('gone'); }, 6000);   // the hint steps aside after a while
}
function exitExplore() {
  EX.slotBusy = false; EX.track = null;
  if (!EX.on) return; EX.on = false; EX.ui && EX.ui.remove(); exEvStop(); document.body.classList.remove('explore');
  if (TERR) TERR.receiveShadow = !LITE; sun.shadow.bias = -.0006; camera.near = .3; camera.far = 500; camera.updateProjectionMatrix();
  buildCity(); resetBalls(); title();                                                    // a fresh city for the next game
}
function exFly(x, z, d, o = null) { EX.flyPick = o; EX.flyPoint = null; EX.point = null; secretClose(); EX.fly = {x0: EX.gx, z0: EX.gz, d0: EX.gd, x1: x, z1: z, d1: Math.min(EX_DMAX, Math.max(EX_DMIN, d)), t: 0}; EX.pick = null; }
const exClamp = () => { EX.gx = Math.max(-EX_ROAM, Math.min(EX_ROAM, EX.gx)); EX.gz = Math.max(-EX_ROAM, Math.min(EX_ROAM, EX.gz)); EX.gd = Math.max(EX_DMIN, Math.min(EX_DMAX, EX.gd)); };
const exGround = (sx, sy) => { _ndc.set(sx / innerWidth * 2 - 1, -(sy / innerHeight) * 2 + 1); _ray.setFromCamera(_ndc, camera); return _ray.ray.intersectPlane(_gp, _hit) ? [_hit.x, _hit.z] : null; };
const exPlace = (x, z, d, yaw) => { const p = exPitch(d); camera.position.set(x + Math.sin(yaw) * Math.cos(p) * d, Math.sin(p) * d, z + Math.cos(yaw) * Math.cos(p) * d); camera.lookAt(x, 0, z); camera.updateMatrixWorld(); };
const _exc = new THREE.Vector2(), _exh = new THREE.Vector3();
const exHidden = () => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([x, y]) => { _ray.setFromCamera(_exc.set(x, y), camera); return _ray.ray.intersectPlane(_gp, _exh) && Math.max(Math.abs(_exh.x), Math.abs(_exh.z)) < (LITE ? 95 : 150) + H * .55; });
function exUpdate(dt) {
  moveCity(dt); popIn(dt); exEvents(dt);
  // keys: WASD / arrows move, Q E turn, + - zoom
  const k = EX.keys, sp = EX.gd * 1.1 * dt, fx = -Math.sin(EX.yaw), fz = -Math.cos(EX.yaw), rx = Math.cos(EX.yaw), rz = -Math.sin(EX.yaw);
  const mf = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0), mr = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
  if (mf || mr) { EX.gx += (fx * mf + rx * mr) * sp; EX.gz += (fz * mf + rz * mr) * sp; EX.fly = null; EX.track = null; }
  if (k.has('q')) EX.gyaw -= dt * 1.4; if (k.has('e')) EX.gyaw += dt * 1.4;
  if (k.has('+') || k.has('=')) EX.gd *= 1 - dt * 1.2; if (k.has('-')) EX.gd *= 1 + dt * 1.2;
  if (EX.fly) { const f = EX.fly; f.t = Math.min(1, f.t + dt / 1.2); const e = easeIO(f.t); EX.gx = f.x0 + (f.x1 - f.x0) * e; EX.gz = f.z0 + (f.z1 - f.z0) * e; EX.gd = f.d0 * Math.pow(f.d1 / f.d0, e); if (f.t >= 1) { EX.fly = null; if (EX.flyPick && EX.flyPick.alive) exShowTag(EX.flyPick, false); EX.flyPick = null; if (EX.flyPoint) { EX.point = {o: EX.flyPoint, t: 6}; EX.flyPoint = null; } } }
  { const sb = $('#exSlotBtn'); if (sb) sb.classList.toggle('busy', !!(EX.slotBusy || EXE.jam || EXE.ev)); }
  if (EX.track) { const p = EX.track.at(); if (!p || (EX.track.t -= dt) <= 0) EX.track = null; else if (!EX.fly) { const a = Math.min(1, dt * 3); EX.gx += (p[0] - EX.gx) * a; EX.gz += (p[1] - EX.gz) * a; } }
  exClamp();
  const a = Math.min(1, dt * 12); EX.x += (EX.gx - EX.x) * a; EX.z += (EX.gz - EX.z) * a; EX.d += (EX.gd - EX.d) * a; EX.yaw += (EX.gyaw - EX.yaw) * a;
  exPlace(EX.x, EX.z, EX.d, EX.yaw);
  for (let i = 0; i < 20 && !exHidden(); i++) { EX.d *= .96; EX.gd = Math.min(EX.gd, EX.d); exPlace(EX.x, EX.z, EX.d, EX.yaw); }   // never show where the land ends
  const d = EX.d, near = Math.max(.3, d * .25), far = Math.max(500, d * 2 + 120);
  if (Math.abs(camera.near - near) > .01 || camera.far !== far) { camera.near = near; camera.far = far; camera.updateProjectionMatrix(); }
  scene.fog.near = d * 1.3 + 20; scene.fog.far = d * 3 + 160;
  sun.position.set(EX.x - 10 - d * .3, 30 + d * .5, EX.z + 7 + d * .2); sun.target.position.set(EX.x, 0, EX.z);
  const sz = Math.min(H + 8, Math.max(14, d * .6)), sc = sun.shadow.camera; if (Math.abs(sc.right - sz) > sz * .05) { sc.left = -sz; sc.right = sz; sc.top = sz; sc.bottom = -sz; sc.far = 120 + d * 2; sc.updateProjectionMatrix(); sun.shadow.normalBias = .02 + sz * .0015; }
  // the name tag follows what you tapped
  { const pt = $('#exPoint'), P = EX.point; let show = false;
    if (P) { P.t -= dt; if (P.t <= 0 || (EX.secret && EX.secret.o === P.o)) EX.point = null;
      else { const top = P.o.k.h * P.o.sc * .87, behind = _v.set(P.o.x, top, P.o.z).applyMatrix4(camera.matrixWorldInverse).z > -camera.near;   // (screenOf reuses _v)
        const [x, y] = screenOf(P.o.x, top, P.o.z); show = !behind && x > 0 && x < innerWidth && y > 0 && y < innerHeight;
        if (show) pt.style.transform = `translate(${Math.min(innerWidth - 120, Math.max(120, x)).toFixed(0)}px,${Math.max(60, y - 20).toFixed(0)}px) translate(-50%,-100%)`; } }
    if (pt) pt.classList.toggle('off', !show); }
  const tag = $('#exTag'); if (tag) { const o = EX.pick; EX.pickT -= dt;
    if (!o || EX.pickT <= 0 || !o.alive) { tag.hidden = true; EX.pick = null; }
    else { const [x, y] = screenOf(o.x, o.k.h * o.sc + .3, o.z); _v.set(o.x, o.k.h * o.sc, o.z).applyMatrix4(camera.matrixWorldInverse);
      if (_v.z > -camera.near || x < -20 || x > innerWidth + 20 || y < -20 || y > innerHeight + 20) { tag.hidden = true; return; } tag.hidden = false; const hw = tag.offsetWidth / 2 + 8; tag.style.transform = `translate(${Math.min(innerWidth - hw, Math.max(hw, x)).toFixed(0)}px,${Math.max(tag.offsetHeight + 16, y).toFixed(0)}px) translate(-50%,-100%)`; } }
}
// what people and animals say when you tap them while exploring (fairly often, not always)
const SAY = {
  personP: ['Love this pink shirt!', 'Lovely day today.', 'Out for a walk too?'], personB: ["What's for lunch?", '10,000 steps a day!', 'What a cute city.'],
  personY: ['Sunny, like my shirt!', 'Off to get coffee.', 'Hi there!'], personG: ['Live green, live well!', 'Remember to recycle.', 'Walking beats traffic.'],
  personR: ["I'm late, got to go!", 'I feel lucky today.', 'Stop at red lights!'], personNon: ['Best hat for the sun!', 'Early market, fresh greens.', 'Have you eaten yet?'],
  personOld: ['One, two, three, stretch!', 'I walk every morning.', "Exercise while you're young!"],
  girlY: ['New dress, like it?', 'Coffee with a friend.', 'Take my picture, please!'], girlB: ['Two kilometres to go!', 'Hair up, ready to run.', 'Already ran five!'],
  girlAoDai: ['Off to my graduation photos!', 'The wind loves this dress.', 'Nothing beats an ao dai!'], grandma: ['Cheap greens today, dear!', 'I bought you a sweet.', 'Have you eaten enough?', 'Put on a jacket!'],
  memeMilkTea: ['All the toppings, half sugar!', 'Only my third cup today.', 'Boba is true love!'], memeTiktok: ['Caught the trend yet?', 'Five, six, seven, eight, spin!', "This one's going viral!"],
  memeSleepy: ['Five more minutes…', 'Zzz…', 'Up late debugging…', 'Is it Monday again?'], memeShopping: ['Sold! Sold!', 'Free shipping for you!', 'Just scan the code!'],
  memeUncle: ['Iced tea, kid?', 'I was a great roller once.', "Sit down, I'll tell you a story."], memeDino: ['Raaawr!', 'So hot in this costume.', 'Extinct? Says who?'],
  memeBanana: ["I'm not ripe yet!", "Don't peel me!", 'Full of potassium.'], memeSelfie: ['Wait, one more photo!', 'This is my good side!', 'The light is perfect!'],
  memeGym: ["It's chest day!", 'So tired of chicken breast.', 'Big enough yet?'], memeDeadline: ['The deadline is here!', 'It works on my machine…', 'Who merged straight to main?', 'Five minutes left, deploy!'],
  memeDab: ['Time to dab!', 'Cool, right?', '2016 wants me back.'], catQ: ['Meow… or no meow?', 'Open the box to find out!', "Don't observe me!"],
  dog: ['Woof woof!', 'Throw the ball?', 'Got a treat?'], dogBlack: ['Woof!', "I'm a great guard dog.", 'Grr… just kidding!'], dogSpot: ['Woof woof!', 'Count my spots!', 'Look at my tail wag!'],
  dogCorgi: ['Short legs, fast feet!', 'Nice fluffy bottom, right?', 'Woof woof!'], cat: ['Meow~', 'You may pet me.', "Where's my box?"], catBlack: ['Meow~', 'Black cats are lucky!', 'Hunting mice, shh!'],
  catGrey: ['Mrow!', 'Sunbathing. Do not disturb.', "Where's the fish?"], catLoaf: ['…', 'I am a loaf of bread.', "I'm not moving."], catBox: ['This box is mine!', 'If I fits, I sits!'], theseus: ['That plank was new yesterday.', 'With every plank replaced, am I still me?', 'Theseus himself sailed me!'], mobius: ['An ant could walk me forever.', 'My inside is my outside!', 'Try cutting me in half?'], klein: ['I have no inside, and no outside either.', 'Try pouring water in me?', 'Mathematicians love me!'],
  chick: ['Cheep cheep!', 'Wait for me, Mum!'], chicken: ['Cock-a-doodle-doo!', 'Wake up, time for work!', 'Cluck cluck!'], pigeon: ['Coo coo~', 'Any breadcrumbs?', "I'm delivering a letter."],
  rabbit: ['Got a carrot?', 'These ears hear everything!', 'Hop hop!'], pig: ['Oink oink!', 'Eat, then sleep again.', 'The giant piggy bank is my cousin!'], goat: ['Beee~', 'Tasty grass here.'],
  cow: ['Moo~', 'Fresh milk every morning!'], buffalo: ['Mmmuh~', 'Slow and steady.', 'Back from the fields.']
};
const SAY_CAT = {'passengers': ['Hello!', 'Lovely day today.'], 'memes': ['Hee hee!'], 'pets': ['…'], 'animals': ['…']};
// tap on something: its name, and whether you have it in your collection from the real game
function exPickAt(sx, sy) {
  const g = exGround(sx, sy); if (!g) return; let best = null, bd = 1e9;
  const seg = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, l = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l)); return Math.hypot(px - ax - vx * t, py - ay - vy * t); };
  const inView = (x, y, z) => { _v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse); if (_v.z > -camera.near) return false; _v.set(x, y, z).project(camera); return Math.abs(_v.x) <= 1.05 && Math.abs(_v.y) <= 1.05; };
  const R = 6 + EX.d * .12, test = o => {
    if (!o.alive || !inView(o.x, o.k.h * o.sc * .5, o.z)) return; const top = o.k.h * o.sc, [ax, ay] = screenOf(o.x, 0, o.z), [bx, by] = screenOf(o.x, top, o.z), [cx] = screenOf(o.x + o.s, top * .5, o.z);
    const r = Math.max(18, Math.abs(cx - ax) * .9), dd = seg(sx, sy, ax, ay, bx, by); if (dd < r && dd - r * .3 < bd) { bd = dd - r * .3; best = o; }
  };
  forNear(g[0], g[1], R, test);
  for (const o of city.movers) if (Math.abs(o.x - g[0]) < R && Math.abs(o.z - g[1]) < R) test(o);   // cars and walkers move about and are not in the grid
  const tag = $('#exTag'); if (!best || !tag) { EX.pick = null; secretClose(); return; }
  exShowTag(best, true);
}
function exShowTag(best, talk) {
  const tag = $('#exTag'); if (!tag) return;
  if (SECRETS[best.k.id]) { tag.hidden = true; EX.pick = null; secretOpen(best); return; }   // a landmark: its secret card
  secretClose();
  const l = best.k.label, st = !COLL_ALL.includes(l) || best.k.landmark ? `<small class="lm">${T('Special landmark')}</small>` : coll.has(l) ? `<small class="ok">✓ ${T('In your collection')}</small>` : `<small>${T('Not in your collection yet')}</small>`;
  const lines = talk && (SAY[best.k.id] || SAY_CAT[best.k.cat]), fresh = lines && lines.filter(t => t !== EX.said), say = fresh && fresh.length && Math.random() < .7 ? pick(fresh) : null;
  tag.className = 'exTag' + (say ? ' talk' : ''); tag.innerHTML = `${say ? '<q></q>' : ''}<b></b>${st}`; tag.querySelector('b').textContent = T(l); if (say) { tag.querySelector('q').textContent = T(say); EX.said = say; }
  EX.pick = best; EX.pickT = say ? 4.5 : 3.5; buzz(8); tone(990, .05, 'triangle', .05); if (say) setTimeout(() => tone(1320, .05, 'triangle', .04), 70);
}
// ---- secrets of the landmarks (explore only): tap the central tower, Primary, the giant piggy bank or the wallet for a short
// note about the city. A sparkle marks what is still unread.
const SECRETS = {
  central: {name: 'Central Tower', sub: 'The tallest building in the city', items: [
    'The Central Tower stands in the middle of the square, with a ring road around it. From above, the whole city seems to turn around it.',
    'It is also the biggest thing in town. Rival balls do not dare to eat it, so only you can swallow it whole.']},
  primary: {name: 'Primary Tower', items: [
    'The Primary Tower was here first. The Replica Towers around town are all smaller copies of it.',
    ['Almost as tall as the Central Tower', 'Stands on open ground near the square', 'Very hard to swallow, so get really big first']]},
  pigM: {name: 'Giant piggy bank', items: [
    'A piggy bank as big as a building, with a belly full of coins. They say it has been saving since the city was just a rice field.',
    ['Stands in the middle ring of the city', 'A gold coin sticks out of the slot in its back', 'And it has a tiny curly tail']]},
  walletM: {name: 'Giant wallet', items: [
    'A wallet standing upright in the city, with a card half out and coins scattered at its feet.',
    ['Across the city from the piggy bank', 'Has a big golden clasp', 'Can you swallow all four landmarks in one game?']]}
};
const SECRET_IDS = Object.entries(SECRETS).flatMap(([id, s]) => s.items.map((_, i) => id + ':' + i));
const secretRead = new Set(store.get('secrets', []).filter(k => SECRET_IDS.includes(k)));
const secretDone = id => SECRETS[id].items.every((_, i) => secretRead.has(id + ':' + i));
const SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.6 4.6 2.9 6.9 7.5 7.5-4.6.6-6.9 2.9-7.5 7.5-.6-4.6-2.9-6.9-7.5-7.5 4.6-.6 6.9-2.9 7.5-7.5Z" fill="currentColor"/><circle cx="19" cy="18.5" r="1.6" fill="currentColor"/></svg>';
function secretOpen(o, step = 0) {
  const el = $('#exSecret'); if (!el) return; const S = SECRETS[o.k.id], n = S.items.length;
  let i = EX.secret && EX.secret.o === o ? (EX.secret.i + step + n) % n : S.items.findIndex((_, k) => !secretRead.has(o.k.id + ':' + k)); if (i < 0) i = 0;
  EX.secret = {o, i}; const fresh = !secretRead.has(o.k.id + ':' + i); secretRead.add(o.k.id + ':' + i); store.set('secrets', [...secretRead]);
  const all = secretRead.size === SECRET_IDS.length, it = S.items[i], l = o.k.label, st = coll.has(l) ? `<span class="ok">✓ ${T('In your collection')}</span>` : `<span>${T('Not in your collection yet')}</span>`;
  el.innerHTML = `<div class="esTop"><span class="esK">${SPARK}${T('Secret')}, <b></b></span><button class="esX" aria-label="${T('Close')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button></div>
    <h3></h3>${S.sub ? '<div class="esSub"></div>' : ''}<div class="esBody"></div>
    ${all && fresh ? `<div class="esAll">${T('You have found every secret in the city!')}</div>` : ''}
    <div class="esFoot"><span class="esN">${st}, ${T('Secret {0}/{1}', secretRead.size, SECRET_IDS.length)}</span><div>${n > 1 ? `<button class="esNext">${T('Next {0}/{1}', i + 1, n)}</button>` : ''}</div></div>`;
  el.querySelector('.esK b').textContent = T(l); el.querySelector('h3').textContent = T(S.name); if (S.sub) el.querySelector('.esSub').textContent = T(S.sub);
  const body = el.querySelector('.esBody');
  if (Array.isArray(it)) { const ul = document.createElement('ul'); it.forEach(t => { const li = document.createElement('li'); li.textContent = T(t); ul.appendChild(li); }); body.appendChild(ul); } else { const p = document.createElement('p'); p.textContent = T(it); body.appendChild(p); }
  el.querySelector('.esX').onclick = secretClose; const nx = el.querySelector('.esNext'); if (nx) nx.onclick = () => secretOpen(o, 1);
  const wasOpen = !el.hidden; el.hidden = false; if (!wasOpen) { el.classList.remove('in'); void el.offsetWidth; } el.classList.add('in');
  EX.ui.querySelectorAll('.exSpots button').forEach(b => { const p = exSpots()[+b.dataset.i]; b.classList.toggle('unread', !!(p && p.id && SECRETS[p.id] && !secretDone(p.id))); });
  buzz(8); if (fresh) { tone(1319, .06, 'triangle', .05); tone(1760, .08, 'triangle', .04, 1, .07); } else tone(990, .05, 'triangle', .05);
}
function secretClose() { const el = $('#exSecret'); if (el) el.hidden = true; if (EX) EX.secret = null; }
// random happenings, only while exploring. For now: a car breaks down mid-street and the traffic queues up behind it.
// Once it has been out of sight for a while the car is sorted out and the road clears.
const EXE = {next: 0, jam: null, g: null};
const EXE_OUT = 8;                                                           // seconds out of view before an event wraps up
function exEvBuild() {
  const g = new THREE.Group(), lam = c => new THREE.MeshLambertMaterial({color: lin(c)});
  const tri = new THREE.CylinderGeometry(.22, .22, .03, 3); tri.rotateX(-Math.PI / 2); tri.rotateY(Math.PI / 2);
  const warn = new THREE.Mesh(tri, lam('#e66237')); warn.position.y = .17; g.add(warn); g.userData.warn = warn;
  const lamp = new THREE.MeshBasicMaterial({color: lin('#e58129')}), bx = new THREE.BoxGeometry(.11, .09, .11);
  g.userData.lamps = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => { const l = new THREE.Mesh(bx, lamp); l.userData.p = [a, b]; g.add(l); return l; });
  const smokeM = new THREE.MeshBasicMaterial({color: lin('#987d61'), transparent: true, opacity: .6, depthWrite: false}), sg = new THREE.IcosahedronGeometry(.13, 0);
  g.userData.smoke = [0, 1, 2, 3].map(i => { const m = new THREE.Mesh(sg, smokeM.clone()); m.userData.ph = i / 4; g.add(m); return m; });
  const drv = new THREE.Mesh(hiOf(KINDS.personB), MAT); drv.rotation.y = Math.PI / 2; g.add(drv); g.userData.drv = drv;
  g.visible = false; return g;
}
// ---- the other happenings. Each is {t, out, at(): where it is, step(dt), block?(car): holds traffic, done, cleanup(force)};
// it wraps up by itself, or once it has been out of sight for EXE_OUT seconds (then anything left over is tidied away unseen)
const exSeen = (x, z, y = .3) => _fr.containsPoint(_v.set(x, y, z));
const exShuf = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const exIsPerson = o => (o.k.cat === 'passengers' || o.k.cat === 'memes') && o.k.id !== 'catQ';
const exProp = (id, sc = 1) => { const m = new THREE.Mesh(hiOf(KINDS[id]), MAT); m.scale.setScalar(sc); m.castShadow = !LITE; return m; };
const exNear = (x, z) => Math.hypot(x - EX.x, z - EX.z) < EX.d * .45 + 4 && exSeen(x, z);
const exCells = pred => { const out = []; for (let i = 0; i < NC * NC; i++) if (exNear(cellX(i % NC), cellX(i / NC | 0)) && pred(i)) out.push(i); return out; };
const exStraight = i => { if (!city.lay.road[i]) return null; const r = i / NC | 0, q = i % NC, R = (a, b) => inG(a, b) && city.lay.road[cid(a, b)];
  if (N4(i).filter(j => city.lay.road[j]).length !== 2) return null; return R(r, q - 1) && R(r, q + 1) ? [1, 0] : R(r - 1, q) && R(r + 1, q) ? [0, 1] : null; };
const exPeople = (x, z, r, n, not) => city.movers.filter(o => o.alive && o.mov.t === 'walk' && !o.mov.ev && o !== not && exIsPerson(o) && Math.hypot(o.x - x, o.z - z) < r)
  .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, n);
function exEvNew(E) { E.t = 0; E.out = 0; E.g = new THREE.Group(); scene.add(E.g); EXE.ev = E; return true; }
function exEvEnd(force) {
  const E = EXE.ev; if (!E) return; EXE.ev = null; EXE.next = rnd(20, 40);
  E.cleanup && E.cleanup(force); scene.remove(E.g);
  for (const o of city.movers) if (o.mov.ev && o.mov.ev.own === E) { if (force) exWalkReset(o); else o.mov.ev.mode = 'back'; }
}
// people taking part: walk somewhere, wait, look at something, dance, then wander back to where they belong
function exWalk(o, dt) {
  const m = o.mov, e = m.ev; e.t = (e.t || 0) + dt;
  const go = (tx, tz, sp) => { const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz); if (d < .04) return true; const st = Math.min(d, sp * dt);
    o.x += dx / d * st; o.z += dz / d * st; o.ry = Math.atan2(-dz, dx); o.y = Math.abs(Math.sin(e.t * 9)) * .025; return false; };
  const face = () => { if (!e.look) return; const [x, z] = e.look(); o.ry = Math.atan2(-(z - o.z), x - o.x); };
  if (e.mode === 'goto') { if (go(e.tx, e.tz, e.sp || 1)) { e.mode = 'wait'; o.y = 0; } }
  else if (e.mode === 'wait') face();
  else if (e.mode === 'watch') { face(); o.y = 0; if (e.t > e.until) e.mode = 'back'; }
  else if (e.mode === 'dance') { if (e.ry0 == null) { face(); e.ry0 = o.ry; } const ph = e.ph || 0;
    o.y = Math.abs(Math.sin(e.t * 7 + ph)) * .07; o.ry = e.ry0 + Math.sin(e.t * 3.5 + ph) * .7; o.tilt = Math.sin(e.t * 7 + ph) * .12; }
  else { o.tilt = 0; const tx = Math.min(m.x0 + m.w - .3, Math.max(m.x0 + .3, o.x)), tz = Math.min(m.z0 + m.d - .3, Math.max(m.z0 + .3, o.z));
    if (go(tx, tz, .9)) { delete m.ev; o.y = 0; m.wt = 0; } }
}
function exWalkReset(o) { const m = o.mov; o.x = Math.min(m.x0 + m.w - .3, Math.max(m.x0 + .3, o.x)); o.z = Math.min(m.z0 + m.d - .3, Math.max(m.z0 + .3, o.z)); delete m.ev; o.y = 0; o.tilt = 0; m.wt = 0; setInst(o); }
const exPath = pts => { const seg = []; let tot = 0; for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); tot += l; }
  return s => { let i = 0; if (s < 0) { const [a, b] = pts, l = seg[0]; return [a[0] - (b[0] - a[0]) / l * -s, a[1] - (b[1] - a[1]) / l * -s, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
    while (i < seg.length - 1 && s > seg[i]) { s -= seg[i]; i++; } const a = pts[i], b = pts[i + 1], l = seg[i], k = Math.min(s, l) / l;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; }; };
const exHeard = () => G.sound && EX.d < 60;

// 1. an ambulance or police car with its siren on: lights flashing, faster, the cars ahead pull over and stop until it has gone by
function exSirenBegin() {
  const cars = city.cars.filter(o => o.alive && (o.k.id === 'police' || o.k.id === 'ambulance') && !exSeen(o.x, o.z)); if (!cars.length || EX.d > 90) return false;
  for (const c0 of exShuf(exCells(exStraight))) for (const [dr, dc] of exShuf(D4)) {
    if (exStraight(c0)[dr ? 1 : 0] !== 1) continue;                        // drive along the street, not across it
    const r0 = c0 / NC | 0, q0 = c0 % NC; let prev = c0;
    for (let k = 1; k < 10; k++) {
      const r = r0 - dr * k, q = q0 - dc * k; if (!inG(r, q) || !city.lay.road[cid(r, q)]) break;
      if (exSeen(cellX(q), cellX(r), .5)) { prev = cid(r, q); continue; }
      const r2 = r - dr, q2 = q - dc; if (!inG(r2, q2) || !city.lay.road[cid(r2, q2)]) break;
      const o = pick(cars), m = o.mov; Object.assign(m, {cell: cid(r, q), from: cid(r2, q2), to: prev, u: 0, cur: m.sp * 1.7, emg: true, lane: .66, laneT: .3, ot: null}); placeCar(o); setInst(o);
      const lamp = c => new THREE.Mesh(new THREE.BoxGeometry(.12, .07, .1), new THREE.MeshBasicMaterial({color: lin(c)}));
      const E = {o, red: lamp('#e66134'), blue: lamp('#54aac6'), beep: 0, at: () => [o.x, o.z],
        step(dt) {
          const g = E.g, on = (E.t * 6 | 0) % 2; g.position.set(o.x, o.k.h * o.sc + .04, o.z); g.rotation.y = o.ry; E.red.visible = !!on; E.blue.visible = !on;
          const fx = m.fx, fz = m.fz;
          for (const c of city.cars) { if (c === o || !c.alive) continue; const cm = c.mov, dx = c.x - o.x, dz = c.z - o.z, ah = dx * fx + dz * fz;
            if (!cm.yield) { if (ah > 0 && ah < 9 && Math.abs(dx * fz - dz * fx) < .9 && cm.fx * fx + cm.fz * fz > .7) { cm.yield = true; cm.laneT = 1.1; } }
            else if (ah < -(o.s + c.s + .6) || Math.hypot(dx, dz) > 12) { cm.yield = false; cm.laneT = .66; } }
          if ((E.beep -= dt) <= 0 && exSeen(o.x, o.z) && exHeard()) { E.beep = .45; E.hi = !E.hi; tone(E.hi ? 960 : 720, .42, 'triangle', .022, 1); }
        },
        cleanup() { m.emg = false; m.lane = .66; m.laneT = null; for (const c of city.cars) if (c.mov.yield) { c.mov.yield = false; c.mov.lane = .66; c.mov.laneT = null; } }};
      exEvNew(E); E.red.position.z = .1; E.blue.position.z = -.1; E.g.add(E.red, E.blue); return true;
    }
  }
  return false;
}

// 2. a hen and her chicks cross the street in a line; traffic both ways waits for the last one
function exChicksBegin() {
  if (EX.d > 70) return false; const cs = exCells(exStraight); if (!cs.length) return false;
  const i = pick(cs), [dx, dz] = exStraight(i), nx = -dz, nz = dx, sg = Math.random() < .5 ? 1 : -1, w = Math.random() < .5 ? 1 : -1, side = 1.95;
  const cx = cellX(i % NC) + dx * rnd(-.6, .6), cz = cellX(i / NC | 0) + dz * rnd(-.6, .6);
  const B0 = [cx - nx * sg * side, cz - nz * sg * side], C0 = [cx + nx * sg * side, cz + nz * sg * side];
  const at = exPath([[B0[0] - dx * w * 2, B0[1] - dz * w * 2], B0, C0, [C0[0] + dx * w * 30, C0[1] + dz * w * 30]]), L1 = 2, L2 = side * 2;
  const fam = ['chicken', ...Array(4 + (Math.random() < .5)).fill('chick')].map(id => exProp(id, id === 'chick' ? 1.5 : 1.25));
  const sAt = k => 1.6 + E.t * .55 - k * .3;
  const E = {chirp: 0, at: () => { const p = fam[fam.length - 1].position; return [p.x, p.z]; },
    step(dt) {
      fam.forEach((mm, k) => { const [x, z, fx, fz] = at(sAt(k)); mm.position.set(x, Math.abs(Math.sin(E.t * 10 + k * 1.3)) * .025, z); mm.rotation.y = Math.atan2(-fz, fx); });
      if ((E.chirp -= dt) <= 0) { E.chirp = rnd(.5, 1.1); const [x, z] = E.at(); if (exSeen(x, z) && exHeard()) tone(rnd(2300, 2900), .05, 'sine', .018, 1.25); }
    },
    block(o) { const m = o.mov, ex = cx - o.x, ez = cz - o.z, ah = ex * m.fx + ez * m.fz;
      if (Math.abs(m.fx * dx + m.fz * dz) < .8 || Math.abs(ex * m.fz - ez * m.fx) > 1.6 || ah < o.s * .5 || ah > o.s + 1.6) return false;
      return sAt(0) > L1 - .9 && sAt(fam.length - 1) < L1 + L2 + .25; }};
  exEvNew(E); fam.forEach(mm => E.g.add(mm)); E.step(0); return true;
}

// 3. a dog chases a cat round and round a block; people nearby stop to watch
function exChaseBegin() {
  if (EX.d > 70) return false; const ls = exCells(i => !city.lay.road[i] && N4(i).length === 4 && N4(i).every(j => city.lay.road[j])); if (!ls.length) return false;
  const i = pick(ls), cx = cellX(i % NC), cz = cellX(i / NC | 0), R = 2.3, P = 8 * R, dir = Math.random() < .5 ? 1 : -1;
  const ring = s => { s = ((s % P) + P) % P; const k = s / (2 * R) | 0, f = s - k * 2 * R - R, c = [[-R, f, 0, 1], [f, R, 1, 0], [R, -f, 0, -1], [-f, -R, -1, 0]][k];
    return [cx + c[0], cz + c[1], c[2] * dir, c[3] * dir]; };
  const dog = exProp(pick(['dog', 'dogSpot', 'dogCorgi', 'dogBlack'])), cat = exProp(pick(['cat', 'catGrey', 'catBlack'])), s0 = rnd(0, P);
  const put2 = (mm, s, ph) => { const [x, z, fx, fz] = ring(s * dir); mm.position.set(x, Math.abs(Math.sin(E.t * 14 + ph)) * .06, z); mm.rotation.y = Math.atan2(-fz, fx); };
  const E = {bark: 1, scan: 0, at: () => [dog.position.x, dog.position.z],
    step(dt) {
      const sd = s0 + E.t * 2.4; put2(dog, sd, 0); put2(cat, sd + 1.1 + Math.sin(E.t * 1.7) * .3, 1.5);
      if ((E.scan -= dt) <= 0) { E.scan = .3; const look = () => [dog.position.x, dog.position.z];
        for (const o of exPeople(dog.position.x, dog.position.z, 3, 6)) o.mov.ev = {own: E, mode: 'watch', look, until: rnd(2, 3.5)}; }
      if ((E.bark -= dt) <= 0) { E.bark = rnd(1.2, 2.2); if (exSeen(dog.position.x, dog.position.z) && exHeard()) { tone(430, .07, 'square', .02, .6); tone(400, .07, 'square', .02, .6, .13); } }
    }};
  exEvNew(E); E.g.add(dog, cat); E.step(0); return true;
}

// 4. flashmob: people gather round someone dancing a TikTok routine, then everyone dances for a bit and wanders off
function exMobBegin() {
  if (EX.d > 70) return false;
  const ds = city.movers.filter(o => o.alive && o.k.id === 'memeTiktok' && !o.mov.ev && exNear(o.x, o.z)); if (!ds.length) return false;
  const d = pick(ds), crowd = exPeople(d.x, d.z, 6, 8, d); if (crowd.length < 2) return false;
  const look = () => [d.x, d.z], a0 = rnd(0, 6.3), E = {phase: 'gather', beat: 0, at: () => [d.x, d.z],
    step(dt) {
      const all = [d, ...crowd];
      if (E.phase === 'gather' && (E.t > 8 || crowd.every(o => o.mov.ev && o.mov.ev.mode === 'wait'))) { E.phase = 'dance'; E.t0 = E.t; crowd.forEach(o => { if (o.mov.ev) Object.assign(o.mov.ev, {mode: 'dance', ph: rnd(0, 6), ry0: null, t: 0}); }); }
      else if (E.phase === 'dance' && E.t - E.t0 > 9) { E.phase = 'back'; all.forEach(o => { if (o.mov.ev) o.mov.ev.mode = 'back'; }); }
      else if (E.phase === 'back' && !all.some(o => o.mov.ev)) E.done = true;
      if (E.phase === 'dance' && (E.beat -= dt) <= 0) { E.beat = .48; if (exSeen(d.x, d.z) && exHeard()) tone(96, .1, 'sine', .07, .55); }
    }};
  exEvNew(E); d.mov.ev = {own: E, mode: 'dance', ph: 0};
  crowd.forEach((o, k) => { const a = a0 + k * 6.283 / crowd.length + rnd(-.2, .2), r = rnd(.95, 1.25); o.mov.ev = {own: E, mode: 'goto', tx: d.x + Math.cos(a) * r, tz: d.z + Math.sin(a) * r, sp: 1.1, look}; });
  return true;
}

// 5. the ice-cream van pulls in at the kerb, plays its tune, and people nearby queue up for a cone
const EX_CONE = (() => { const c = new THREE.Mesh(new THREE.ConeGeometry(.045, .12, 7), new THREE.MeshLambertMaterial({color: lin('#dfa16a')})); c.rotation.x = Math.PI; const t = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 6), new THREE.MeshLambertMaterial({color: lin('#f19a8d')})); t.position.y = .07; c.add(t); return c; })();
function exIceBegin() {
  if (EX.d > 70) return false;
  const vs = city.cars.filter(o => o.alive && o.k.id === 'icecream' && !o.mov.yield && exNear(o.x, o.z) && exStraight(o.mov.cell) && o.mov.from !== o.mov.to && o.mov.u > .1 && o.mov.u < .6 && exPeople(o.x, o.z, 7, 1).length); if (!vs.length) return false;   // only where someone could want a cone
  const o = pick(vs), m = o.mov; m.park = true; m.laneT = 1.2;
  const E = {q: [], cones: [], at: () => [o.x, o.z],
    step(dt) {
      if (!m.parked && m.park && m.lane > 1.12) {
        m.parked = true; E.tStop = E.t;
        if (exSeen(o.x, o.z) && exHeard()) [1047, 1319, 1568, 1319, 1175, 1397, 1568].forEach((f, k) => tone(f, .15, 'triangle', .03, 1, k * .17));
        const look = () => [o.x, o.z]; E.q = exPeople(o.x, o.z, 8, 4); E.q.forEach(p => { p.mov.ev = {own: E, mode: 'goto', sp: 1, look, tx: p.x, tz: p.z}; });
      }
      if (m.parked) {
        const nx = -m.fz, nz = m.fx;
        E.q = E.q.filter(p => p.mov.ev && p.mov.ev.own === E && p.mov.ev.mode !== 'back');
        E.q.forEach((p, k) => { const e = p.mov.ev, tx = o.x + nx * .75 - m.fx * (k * .38 - .1), tz = o.z + nz * .75 - m.fz * (k * .38 - .1);
          if (!(Math.hypot(e.tx - tx, e.tz - tz) <= .05)) { e.tx = tx; e.tz = tz; if (e.mode === 'wait') e.mode = 'goto'; }
          if (k === 0 && e.mode === 'wait' && (e.buy = (e.buy || 0) + dt) > 2.2) { e.mode = 'back'; const c = EX_CONE.clone(); E.g.add(c); E.cones.push({c, p, t: 0}); if (exSeen(o.x, o.z) && exHeard()) tone(1568, .08, 'triangle', .03, 1.3); } });
        if ((!E.q.length && E.t - E.tStop > 4) || E.t - E.tStop > 30) { m.parked = false; m.park = false; m.laneT = .66; E.gone = E.t; }
      }
      for (let k = E.cones.length - 1; k >= 0; k--) { const c = E.cones[k]; c.t += dt; c.c.position.set(c.p.x, c.p.k.h * c.p.sc + .16 + Math.sin(c.t * 4) * .02, c.p.z); if (c.t > 4) { E.g.remove(c.c); E.cones.splice(k, 1); } }
      if (E.gone != null && E.t - E.gone > 3 && !E.cones.length) E.done = true;
    },
    cleanup() { m.park = false; m.parked = false; m.lane = .66; m.laneT = null; }};
  return exEvNew(E);
}
function exEvStart() { if (!EXE.g) EXE.g = exEvBuild(); scene.add(EXE.g); EXE.g.visible = false; EXE.jam = null; EXE.next = rnd(8, 14); }
function exEvStop() { if (EXE.jam) { EXE.jam.o.mov.broken = false; exClearJam(); } EXE.jam = null; if (EXE.ev) exEvEnd(true); if (EXE.g) { EXE.g.visible = false; scene.remove(EXE.g); } }
// cars stuck behind a queue of two or more may pull into the other lane to get past; meet oncoming traffic there and both lanes lock up
function exMaybeOvertake(o) {
  const m = o.mov, b = EXE.jam.o; let n = 0, c = m.by;
  while (c && !c.mov.broken && n < 12) { n++; c = c.mov.by; }
  if (c !== b || n < 2 || Math.random() > .55) return;
  if (m.fx * b.mov.fx + m.fz * b.mov.fz < .95 || Math.abs((b.x - o.x) * m.fz - (b.z - o.z) * m.fx) > .4) return;   // only along the same straight street
  m.ot = 'out'; m.laneT = -.66;
}
function exOvertakeStep(o) {
  const m = o.mov, b = EXE.jam && EXE.jam.o;
  if (m.ot !== 'back' && (!b || (o.x - b.x) * m.fx + (o.z - b.z) * m.fz > b.k.s * b.sc + o.s + .5 || m.fx * b.mov.fx + m.fz * b.mov.fz < .7)) { m.ot = 'back'; m.laneT = .66; }
  else if (m.ot === 'out' && m.lane < -.4) m.ot = 'pass';
  else if (m.ot === 'back' && m.lane > .6) { m.ot = null; m.laneT = null; m.lane = .66; }
}
const exClearJam = () => { for (const c of city.cars) { const m = c.mov; m.jam = false; m.by = null; if (m.ot || m.laneT != null) { m.ot = null; m.laneT = null; m.lane = .66; } } };   // out of sight: everyone just carries on
function exJamBegin(onlyGT) {
  const seen = o => _fr.containsPoint(_v.set(o.x, .3, o.z)), m = o => o.mov;
  const straight = o => { const c = m(o).cell; return m(o).from !== m(o).to && m(o).to - c === c - m(o).from && N4(c).filter(j => city.lay.road[j]).length === 2; };
  const near = city.cars.filter(o => o.alive && (!onlyGT || o.k.id === 'gtConv') && o.k.cat === 'cars' && o.k.id !== 'ambulance' && straight(o) && m(o).u > .3 && m(o).u < .7 && seen(o) && Math.hypot(o.x - EX.x, o.z - EX.z) < EX.d * .7 + 6);
  if (!near.length || EX.d > 90) return false;                              // nothing to see from up there: try again a bit later
  const gt = near.filter(o => o.k.id === 'gtConv'), o = gt.length && Math.random() < .7 ? pick(gt) : pick(near), g = EXE.g,   // the German convertible breaks down far more often than anything else
    s = o.sc, L = o.k.s * s, ud = g.userData; o.mov.broken = true;
  ud.warn.position.set(-L - .38, .22, 0); ud.drv.position.set(.2 * L, 0, .62 * s);
  for (const l of ud.lamps) l.position.set(l.userData.p[0] * .97 * L, .28 * s, l.userData.p[1] * .25 * s);
  EXE.jam = {o, t: 0, out: 0, id: (EXE.n = (EXE.n || 0) + 1)}; g.visible = true; return true;
}
function exEvents(dt) {
  const J = EXE.jam;
  if (J) {
    const o = J.o, g = EXE.g, ud = g.userData; J.t += dt;
    g.position.set(o.x, 0, o.z); g.rotation.y = o.ry;
    const on = (J.t * 1.6 % 1) < .5; for (const l of ud.lamps) l.visible = on;                 // hazard lights
    for (const p of ud.smoke) { const k = (J.t * .45 + p.userData.ph) % 1;                      // a thin plume from under the bonnet
      p.position.set(.6 * o.k.s * o.sc - k * .25, o.k.h * o.sc * .85 + k * 1.1, Math.sin(k * 7 + p.userData.ph * 9) * .08); p.scale.setScalar(.6 + k * 1.6); p.material.opacity = .55 * (1 - k); }
    ud.drv.position.y = Math.abs(Math.sin(J.t * 3)) * .03; ud.drv.rotation.y = Math.PI / 2 + Math.sin(J.t * 1.3) * .5;   // the driver fidgets beside it
    J.out = _fr.containsPoint(_v.set(o.x, .3, o.z)) ? 0 : J.out + dt;
    if (J.out > EXE_OUT || !o.alive) { o.mov.broken = false; EXE.jam = null; exClearJam(); g.visible = false; EXE.next = rnd(20, 40); }
    return;
  }
  const E = EXE.ev;
  if (E) {
    E.t += dt; E.step(dt); const [x, z] = E.at(); E.out = exSeen(x, z) ? 0 : E.out + dt;
    if (E.done || E.out > EXE_OUT) exEvEnd(!E.done);
    return;
  }
  if (Math.random() < dt / 6 && exJamBegin(true)) return;                  // and a GT convertible in sight can conk out any moment
  EXE.next -= dt; if (EXE.next > 0) return;
  EXE.next = exShuf([exJamBegin, exSirenBegin, exChicksBegin, exChaseBegin, exMobBegin, exIceBegin]).some(f => f()) ? 0 : rnd(4, 7);
}
// ---- the collection browser (explore only): every kind of thing there is to swallow, grouped, with what you already have.
// Little 3D thumbnails are drawn once, a few per frame, into an offscreen target; tap one to fly to the nearest of it in town
const CAT_NAME = c => { const t = T(c); return t.charAt(0).toUpperCase() + t.slice(1); };
function collGroups() {
  const by = new Map(), seen = new Set();
  for (const k of KIND_LIST) { if (seen.has(k.label) || !COLL_ALL.includes(k.label)) continue; seen.add(k.label); (by.get(k.cat) || by.set(k.cat, []).get(k.cat)).push(k); }
  const vol = k => k.s * k.s * k.h;
  return [...by].map(([cat, items]) => ({cat, items: items.sort((a, b) => vol(a) - vol(b))}))
    .sort((a, b) => a.items.reduce((t, k) => t + vol(k), 0) / a.items.length - b.items.reduce((t, k) => t + vol(k), 0) / b.items.length);
}
const THUMB = {cache: new Map(), queue: [], raf: 0}, TH = 112;
function thumbInit() {
  if (THUMB.rt) return; const T = THUMB;
  T.rt = new THREE.WebGLRenderTarget(TH, TH); T.rt.texture.encoding = THREE.sRGBEncoding; T.px = new Uint8Array(TH * TH * 4);
  T.scene = new THREE.Scene(); T.scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8fae, .95)); const d = new THREE.DirectionalLight(0xffffff, .85); d.position.set(-3, 5, 4); T.scene.add(d);
  T.cam = new THREE.PerspectiveCamera(28, 1, .01, 200); T.mesh = new THREE.Mesh(KIND_LIST[0].geo, MAT); T.scene.add(T.mesh); T.cc = new THREE.Color();
}
function thumbDraw(k) {
  const T = THUMB; if (T.cache.has(k.label)) return T.cache.get(k.label);
  const img = thumbShot(hiOf(k)); T.cache.set(k.label, img); return img;
}
function thumbShot(g) {
  thumbInit(); const T = THUMB; if (!g.boundingSphere) g.computeBoundingSphere(); const bs = g.boundingSphere, r = Math.max(.02, bs.radius);
  T.mesh.geometry = g; const dist = r / Math.sin(14 * Math.PI / 180), a = .75, el = .5;   // three-quarter view from a little above
  T.cam.position.set(bs.center.x + Math.cos(el) * Math.cos(a) * dist, bs.center.y + Math.sin(el) * dist, bs.center.z + Math.cos(el) * Math.sin(a) * dist); T.cam.near = dist * .2; T.cam.far = dist * 3; T.cam.updateProjectionMatrix(); T.cam.lookAt(bs.center);
  renderer.getClearColor(T.cc); const ca = renderer.getClearAlpha(), sh = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
  renderer.setRenderTarget(T.rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(T.scene, T.cam); renderer.readRenderTargetPixels(T.rt, 0, 0, TH, TH, T.px);
  renderer.setRenderTarget(null); renderer.setClearColor(T.cc, ca); renderer.shadowMap.enabled = sh;
  const img = new ImageData(TH, TH); for (let y = 0; y < TH; y++) img.data.set(T.px.subarray((TH - 1 - y) * TH * 4, (TH - y) * TH * 4), y * TH * 4);   // the target is upside down
  return img;
}
function thumbPump() {
  THUMB.raf = 0; const t0 = performance.now();
  while (THUMB.queue.length && performance.now() - t0 < 10) {
    let i = THUMB.queue.findIndex(([, cv]) => cv._vis); if (i < 0) i = 0;          // what is on screen first
    const [k, cv] = THUMB.queue.splice(i, 1)[0]; if (cv.isConnected) cv.getContext('2d').putImageData(thumbDraw(k), 0, 0); }
  if (THUMB.queue.length) THUMB.raf = requestAnimationFrame(thumbPump);
}
function collOpen() {
  if (!EX.on || EX.sheet) return; secretClose(); EX.keys.clear();
  const gs = collGroups(), n = coll.size, all = COLL_ALL.length, sh = document.createElement('div'); sh.className = 'exColl'; sh.id = 'exColl';
  sh.innerHTML = `<div class="ecCard" role="dialog" aria-label="${T('Collection')}"><div class="ecHead"><div><b>${T('Collection')}</b><small>${T('Swallowed {0} of {1} in the main game', `<b>${n}</b>`, all)}</small></div><button class="ecX" id="ecX" aria-label="${T('Close')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button></div>
    <div class="ecBar"><i style="width:${(n / all * 100).toFixed(1)}%"></i></div>
    <div class="ecFilter"><button class="on" data-f="all">${T('All')}</button><button data-f="have">${T('Found, {0}', n)}</button><button data-f="miss">${T('Missing, {0}', all - n)}</button></div>
    <div class="ecBody">${gs.map((g, gi) => `<section><h3>${CAT_NAME(g.cat)}<span>${g.items.filter(k => coll.has(k.label)).length}/${g.items.length}</span></h3><div class="ecGrid">${g.items.map((k, i) =>
      `<button class="ecIt ${coll.has(k.label) ? 'have' : 'miss'}" data-g="${gi}" data-i="${i}"><canvas width="${TH}" height="${TH}"></canvas><span></span></button>`).join('')}</div></section>`).join('')}</div>
    <p class="ecFoot">${T('Tap one to fly to the nearest')}</p></div>`;
  sh.querySelectorAll('.ecIt').forEach(b => { const k = gs[+b.dataset.g].items[+b.dataset.i]; b.querySelector('span').textContent = b.title = T(k.label);
    THUMB.queue.push([k, b.querySelector('canvas')]); b.onclick = () => collGo(k); });
  sh.querySelectorAll('.ecFilter button').forEach(b => b.onclick = () => {
    sh.querySelectorAll('.ecFilter button').forEach(x => x.classList.toggle('on', x === b)); const f = b.dataset.f;
    sh.querySelectorAll('.ecIt').forEach(it => { it.hidden = f !== 'all' && !it.classList.contains(f); });
    sh.querySelectorAll('section').forEach(sc => { sc.hidden = !sc.querySelector('.ecIt:not([hidden])'); });
  });
  sh.onclick = e => { if (e.target === sh) collClose(); };
  EX.ui.appendChild(sh); EX.sheet = sh; $('#ecX').onclick = collClose;
  if (window.IntersectionObserver) { const io = new IntersectionObserver(es => es.forEach(e => { e.target._vis = e.isIntersecting; }), {root: sh.querySelector('.ecBody'), rootMargin: '120px 0px'}); sh.querySelectorAll('canvas').forEach(c => io.observe(c)); sh._io = io; } EX.ui.classList.add('sheet');
  requestAnimationFrame(() => sh.classList.add('in')); if (!THUMB.raf) THUMB.raf = requestAnimationFrame(thumbPump); tone(880, .05, 'triangle', .04);
}
function collClose() { const sh = EX.sheet; if (!sh) return; EX.sheet = null; sh._io && sh._io.disconnect(); THUMB.queue.length = 0; EX.ui && EX.ui.classList.remove('sheet'); sh.classList.remove('in'); setTimeout(() => sh.remove(), 220); }
// the event slot machine (explore only): spin, and one of the street events happens right here, in view
const SLOT_IC = '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 8.5v7M15.5 8.5v7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const EX_SLOT = [[exJamBegin, 'Supercar breakdown'], [exSirenBegin, 'Ambulance'], [exChicksBegin, 'Chicks crossing'], [exChaseBegin, 'Dog chases cat'], [exMobBegin, 'Flash mob'], [exIceBegin, 'Ice cream truck']];
const exSay = t => { const el = $('#exToast'); if (!el) return; el.textContent = T(t); el.hidden = false; clearTimeout(el._t); el._t = setTimeout(() => { el.hidden = true; }, 2400); };
// where to take the camera so a given event can happen (some need a particular car or dancer in view, all need you fairly low)
const EX_ANCHOR = {
  'Supercar breakdown': () => { const o = pick(city.cars.filter(o => o.alive && o.k.cat === 'cars' && o.k.id !== 'ambulance')); return o && [o.x, o.z]; },
  'Flash mob': () => { const o = pick(city.movers.filter(o => o.alive && o.k.id === 'memeTiktok' && !o.mov.ev)); return o && [o.x, o.z]; },
  'Ice cream truck': () => { const o = pick(city.cars.filter(o => o.alive && o.k.id === 'icecream' && exPeople(o.x, o.z, 9, 1).length)) || pick(city.cars.filter(o => o.alive && o.k.id === 'icecream')); return o && [o.x, o.z]; },
  'Dog chases cat': () => { const ls = []; for (let i = 0; i < NC * NC; i++) if (!city.lay.road[i] && N4(i).length === 4 && N4(i).every(j => city.lay.road[j])) ls.push(i); const i = pick(ls); return i != null && [cellX(i % NC), cellX(i / NC | 0)]; },
};
async function exSlot() {
  const sl = $('#exSlot'), slot = sl && sl.querySelector('.sm'); if (!slot || EX.slotBusy) return;
  if (EXE.jam || EXE.ev) { exSay('Something is already happening. Watch it first!'); return; }
  EX.slotBusy = true; EXE.next = Math.max(EXE.next, 20); EX.track = null;
  clearTimeout(sl._t); sl.classList.remove('out'); sl.hidden = false; slot.classList.remove('won'); const strip = slot.querySelector('.slotStrip'); strip.style.transform = ''; strip.innerHTML = '<div>? ? ?</div>';
  slot.classList.add('wind'); tone(330, .05, 'square', .03, .8); tone(392, .05, 'square', .03, .8, .14); setTimeout(() => { slot.classList.remove('wind'); if (EX.slotBusy && !slot.classList.contains('spin')) slot.classList.add('idle'); }, 520);
  // the ones you haven't seen lately come first; the very last one only if nothing else can happen
  const recent = EX.recent || (EX.recent = []), last = recent[recent.length - 1];
  const order = exShuf(EX_SLOT.filter(e => e[1] !== last)).sort((a, b) => recent.includes(a[1]) - recent.includes(b[1]));
  let hit = null; const go = e => { if (!hit && e[0]()) hit = e; return !!hit; };
  const flyTo = a => new Promise(res => { if (!a || !EX.on) { res(); return; } exFly(a[0], a[1], Math.min(EX.gd, 34)); const t0 = performance.now(); const w = () => (!EX.fly || performance.now() - t0 > 2600) ? res() : setTimeout(w, 80); setTimeout(w, 80); });
  const anchor = e => EX_ANCHOR[e[1]] ? EX_ANCHOR[e[1]]() : [EX.gx, EX.gz];
  // here first; if it can't happen here, take the camera where it can (the machine bobs while you fly)
  let flights = 0;
  for (const e of order) { if (hit || !EX.on) break; if (go(e)) break; if (EX_ANCHOR[e[1]] && flights < 2) { flights++; await flyTo(anchor(e)); go(e); } }
  if (!hit) EX_SLOT.some(go);
  if (!EX.on) { EX.slotBusy = false; return; }
  slot.classList.remove('idle');
  const done = () => { EX.slotBusy = false; sl._t = setTimeout(() => { sl.classList.add('out'); sl._t = setTimeout(() => { sl.hidden = true; }, 260); }, 1500); };
  slotSpin(slot, T(hit ? hit[1] : 'All quiet…'), EX_SLOT.map(e => T(e[1])), done);
  if (!hit) { exSay('It is too quiet here. Fly lower or try another part of town'); return; }
  recent.push(hit[1]); if (recent.length > 3) recent.shift();
  // fly down to it and keep it in frame for a few seconds (some of them move)
  const at = EXE.jam ? (o => () => o.alive && [o.x, o.z])(EXE.jam.o) : (E => () => EXE.ev === E && E.at())(EXE.ev), p0 = at();
  if (p0) { exFly(p0[0], p0[1], Math.min(EX.gd, 24)); EX.track = {at, t: 8}; }
}
function collGo(k) {
  let best = null, bd = 1e9; const cx = EX.gx, cz = EX.gz;
  for (const o of city.objs) if (o.alive && o.k.label === k.label) { const d = Math.hypot(o.x - cx, o.z - cz); if (d < bd) { bd = d; best = o; } }
  const toast = $('#exToast');
  if (!best) { if (toast) { toast.textContent = T('Not in this city right now: {0}', T(k.label)); toast.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { toast.hidden = true; }, 2200); } return; }
  collClose(); EX.pick = null; const h = best.k.h * best.sc; exFly(best.x, best.z, Math.max(EX_DMIN + 1, Math.min(70, 7 + h * 5)), best);
}
{ // input, only while exploring
  const cv = canvas; let tapAt = 0, tapX = 0, tapY = 0;
  const two = () => { const v = [...EX.pts.values()]; return v.length >= 2 ? {mx: (v[0].x + v[1].x) / 2, my: (v[0].y + v[1].y) / 2, d: Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y), a: Math.atan2(v[1].y - v[0].y, v[1].x - v[0].x)} : null; };
  const pan = (dx, dy) => { const k = EX.d * 2 * Math.tan(camera.fov * Math.PI / 360) / innerHeight, p = exPitch(EX.d);
    const fx = -Math.sin(EX.yaw), fz = -Math.cos(EX.yaw), rx = Math.cos(EX.yaw), rz = -Math.sin(EX.yaw);
    EX.gx += (-rx * dx + fx * dy / Math.sin(p)) * k; EX.gz += (-rz * dx + fz * dy / Math.sin(p)) * k; EX.fly = null; EX.track = null; };
  cv.addEventListener('pointerdown', e => { if (!EX.on) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    EX.pts.set(e.pointerId, {x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), btn: e.button}); EX.g2 = two(); });
  cv.addEventListener('pointermove', e => { if (!EX.on) return; const p = EX.pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (EX.pts.size >= 2) { const g = two(), g0 = EX.g2; if (g && g0) { EX.gd *= g0.d / Math.max(10, g.d); EX.gyaw -= g.a - g0.a; pan(g.mx - g0.mx, g.my - g0.my); EX.fly = null; EX.track = null; } EX.g2 = g; }
    else if (p.btn === 2 || e.shiftKey) EX.gyaw -= dx * .006; else pan(dx, dy); });
  const up = e => { if (!EX.on) return; const p = EX.pts.get(e.pointerId); EX.pts.delete(e.pointerId); EX.g2 = two(); if (!p) return;
    if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 8 && performance.now() - p.t0 < 350 && p.btn !== 2) {
      const now = performance.now();
      if (now - tapAt < 320 && Math.hypot(e.clientX - tapX, e.clientY - tapY) < 40) { const g = exGround(e.clientX, e.clientY); if (g) exFly(g[0], g[1], EX.gd * .5); tapAt = 0; }
      else { tapAt = now; tapX = e.clientX; tapY = e.clientY; exPickAt(e.clientX, e.clientY); } } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { if (!EX.on) return; e.preventDefault(); EX.gd *= Math.exp(e.deltaY * .0012); EX.fly = null; EX.track = null; }, {passive: false});
  cv.addEventListener('contextmenu', e => { if (EX.on) e.preventDefault(); });
  addEventListener('keydown', e => { if (!EX.on) return; const k = e.key.toLowerCase(); if (k === 'escape') { if (EX.sheet) collClose(); else exitExplore(); return; } if (EX.sheet) return; EX.keys.add(k); if (k.startsWith('arrow')) e.preventDefault(); });
  addEventListener('keyup', e => { if (EX.on) EX.keys.delete(e.key.toLowerCase()); });
  addEventListener('blur', () => EX.keys && EX.keys.clear && EX.keys.clear());
}

/* ---------------- a title for this run, drawn on a little slot machine ----------------
   Just for fun (it never changes the rank): it reads how you played, the reel spins and stops on it. */
const TITLE_CAT = {'snacks': 'Snack champion', 'pets': 'Terror of cats and dogs', 'memes': 'Lord of memes', 'cars': 'End of the traffic jam', 'bikes': 'Boss of the bike park',
  'houses': 'Demolition crew', 'office blocks': 'Skyscraper eater', 'shops': 'Regular everywhere', 'plants': 'Garden wrecker', 'passengers': "Everybody's ride",
  'animals': 'Friend of the zoo', 'clutter': 'Lost property office'};
const TITLE_ALL = [...new Set(Object.values(TITLE_CAT).concat(['Rolling legend', 'Tower swallower', 'Rival hunter', 'An eye for an eye', 'Rolling punchbag', 'No brakes',
  'Never missed a bite', 'Rookie roller', 'Lunch for a rival']))];
function runTitle(dead) {
  if (dead) return T('Lunch for {0}', T(G.dead.name));
  if (B.cats['central tower']) return 'Tower swallower';
  const m = B.rT * M_PER_R, c = [];
  if (rankOf(m) === 'S') c.push('Rolling legend');
  if ((G.rivalsEaten || 0) >= 1) c.push('Rival hunter');
  if ((G.counters || 0) >= 2) c.push('An eye for an eye');
  if ((G.bites || 0) >= 4) c.push('Rolling punchbag');
  if ((G.fevers || 0) >= 5) c.push('No brakes');
  if ((B.maxCombo || 0) >= 1500) c.push('Never missed a bite');
  const top = Object.entries(B.cats).filter(([k]) => TITLE_CAT[k]).sort((a, b) => b[1] - a[1])[0]; if (top && top[1] >= 15) c.push(TITLE_CAT[top[0]]);
  return c.length ? pick(c) : 'Rookie roller';
}
// one line under the title in the popup: why you got it
function titleWhy(title, dead) {
  const top = Object.entries(B.cats).sort((a, b) => b[1] - a[1])[0];
  if (dead) return T('Swallowed by {0} before time ran out', T(G.dead.name));
  const W = {'Tower swallower': T('Swallowed the Central Tower, the biggest building in the city'),
    'Rolling legend': T('Reached rank S with {0}', fmtBig(B.rT * M_PER_R) + ' m'), 'Rival hunter': T('Rival balls swallowed: {0}', G.rivalsEaten || 0),
    'An eye for an eye': T('Times you bit back: {0}', G.counters || 0), 'Rolling punchbag': T('Times you were bitten: {0}', G.bites || 0),
    'No brakes': T('Frenzies: {0}', G.fevers || 0), 'Never missed a bite': T('Longest combo: x{0}', B.maxCombo || 0), 'Rookie roller': T('Nothing special this time. Roll again!')};
  if (W[title]) return W[title];
  const cat = Object.keys(TITLE_CAT).find(k => TITLE_CAT[k] === title);
  return cat ? T('Swallowed: {0} × {1}', T(cat), B.cats[cat] || 0) : '';
}
const slotHTML = (id, label) => `<div class="sm"${id ? ` id="${id}"` : ''}><div class="smBody"><div class="smTop"><i></i><i></i><i></i><b>${label}</b><i></i><i></i><i></i></div><div class="smWin"><i class="pl"></i><div class="slotWin"><div class="slotStrip"></div></div><i class="pl r"></i></div></div><div class="smLever"><i class="smBase"></i><i class="smStick"></i><i class="smKnob"></i></div></div>`;
// the title popup, on a player's very first game only (after that just the badge): pull the lever (or wait 30 s), watch it land, then it sits on the results as a plain badge
function titleShow(title, after, why = '', reel = true) {
  const badge = () => { const b = $('#tBadge'); if (b) { b.textContent = T(title); b.title = why; b.hidden = false; b.classList.add('pop'); } after && after(); };
  if (!reel || CALM || window.__autoDeal && !window.__reel) { badge(); return; }
  const ov = document.createElement('div'); ov.className = 'tOv';
  ov.innerHTML = `<b class="tK">${T('Your title this time')}</b>${slotHTML('', `✦ ${T('Title')} ✦`)}<p class="tWhy"></p><small class="tNote">${T('Tap the machine to spin. It spins by itself in {0} s', '<b>30</b>')}</small>`;
  document.body.appendChild(ov); requestAnimationFrame(() => ov.classList.add('in'));
  const sm = ov.querySelector('.sm'), note = ov.querySelector('.tNote'); let left = 30, state = 'wait', ct = 0;
  sm.querySelector('.slotStrip').innerHTML = '<div>? ? ?</div>'; sm.classList.add('idle');   // a soft bob while it waits for a tap
  const close = () => { if (state === 'gone') return; state = 'gone'; clearInterval(iv); clearTimeout(ct); removeEventListener('keydown', key, true); ov.classList.remove('in'); setTimeout(() => ov.remove(), 220); badge(); };
  const pull = () => { if (state !== 'wait') return; state = 'spin'; clearInterval(iv); note.textContent = '';
    sm.classList.remove('idle'); sm.classList.add('wind'); tone(330, .05, 'square', .03, .8); tone(392, .05, 'square', .03, .8, .14); tone(440, .05, 'square', .03, .8, .28);   // it shivers and hops first...
    setTimeout(() => { sm.classList.remove('wind'); slotSpin(sm, T(title), TITLE_ALL.map(t => T(t)), () => { state = 'won'; const w = ov.querySelector('.tWhy'); w.textContent = why; w.classList.add('in'); note.textContent = T('Tap to continue'); ct = setTimeout(close, why ? 4200 : 2600); }); }, 560); };   // ...then spins
  const iv = setInterval(() => { if (!ov.isConnected) { clearInterval(iv); return; } left--; const lb = note.querySelector('b'); if (lb) lb.textContent = left; if (left <= 0) pull(); }, 1000);
  const key = e => { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); e.stopPropagation(); if (state === 'wait') pull(); else if (state === 'won') close(); };
  addEventListener('keydown', key, true);
  ov.onclick = e => { if (state === 'wait' && e.target.closest('.sm')) pull(); else if (state === 'won') close(); };
}
function slotSpin(el, title, pool, onDone) {
  const win = el.querySelector('.slotWin'), strip = win.querySelector('.slotStrip'), N = 14, rows = []; el.classList.remove('won');
  for (let k = 0; k < N - 1; k++) rows.push(pick(pool.filter(t => t !== title && t !== rows[rows.length - 1])));
  rows.push(title); strip.replaceChildren(...rows.map(t => { const d = document.createElement('div'); d.textContent = t; return d; }));
  const h = win.clientHeight || 40, end = () => { strip.style.transform = `translateY(${-(N - 1) * h}px)`; el.classList.add('won'); };
  if (CALM) { end(); onDone && onDone(); return; }
  el.classList.remove('pull'); void el.offsetWidth; el.classList.add('pull', 'spin'); tone(180, .09, 'square', .03, .7); setTimeout(() => el.classList.remove('pull'), 700);   // pull the lever...
  const D = 1700; let t0 = 0, last = -1;
  const step = () => { if (!el.isConnected) return; if (!t0) t0 = performance.now(); const k = Math.min(1, (performance.now() - t0) / D), p = 1 - Math.pow(1 - k, 3), y = p * (N - 1) * h;
    strip.style.transform = `translateY(${-y}px)`; const i = Math.floor(y / h + .5); if (i !== last) { last = i; tone(700 + i * 30, .025, 'square', .02); }
    if (k < 1) requestAnimationFrame(step); else { el.classList.remove('spin'); end(); tone(1319, .08, 'triangle', .06); tone(1760, .14, 'triangle', .06, 1, .08); buzz(15); onDone && onDone(); } };
  setTimeout(() => requestAnimationFrame(step), 280);   // ...and the reel starts as it hits the bottom
}
function results() {
  $('#tags').hidden = true;
  const m = Math.round(B.rT * M_PER_R * 10) / 10, dead = !!G.dead, rank = dead ? 'D' : rankOf(m), best = store.get('best', 0), rec = !dead && m > best;
  const reel = !store.get('titled', false) && !best; store.set('titled', true);   // (a best size from before this rule: not new here)
  if (rec) { store.set('best', m); store.set('bestN', B.eaten); }
  const exNew = !dead && !store.get('explore', false); if (exNew) store.set('explore', true);   // playing one game to the end unlocks the explore mode
  const cats = Object.entries(B.cats).sort((a, b) => b[1] - a[1]).slice(0, 6), runT = runTitle(dead), why = titleWhy(runT, dead);
  const CMP = [[.25, 'cups of bubble tea'], [.5, 'cats'], [1.9, 'scooters'], [4.5, 'cars'], [11, 'buses'], [20, 'six-storey buildings']];
  const cmp = CMP.filter(c => m >= c[0]).pop() || CMP[0], times = m / cmp[0], nCmp = times >= 10 ? Math.round(times) : Math.round(times * 10) / 10;
  // so close: if the next rank is within reach, say exactly how close (the best reason to press "Roll again")
  const nextRank = {C: 'B', B: 'A', A: 'S'}[rank] || null, need = nextRank ? Math.round((RANK[nextRank] - m) * 10) / 10 : 0;
  const nearNext = nextRank && need <= RANK[nextRank] * .35 ? nextRank : null;
  const line = T({D: '{0} swallowed you! Steer clear of balls marked RUN!', S: 'The whole city is trembling!', A: 'One fearsome ball!', B: 'Growing fast. Just a little more!', C: 'That was a warm-up. Roll again!'}[rank], dead ? T(G.dead.name) : '');
  panel(`<p class="ctx">${dead ? T('Swallowed') : T('Time up')}</p>
    <div class="rank"><div class="L ${rank} slam">${rank}</div><div><div class="rmRow"><strong id="resM">0 m</strong><span class="tBadge" id="tBadge" hidden></span></div><small>${line}${rec && best ? ` <b>${T('New record!')}</b>` : best ? ` ${T('Best: {0}', fmtBig(best) + ' m')}` : ''}</small></div></div>
    ${ballsWon()}
    ${nearNext ? `<div class="tease">${T('Only {0} short of rank {1}!', `<b>${fmtBig(need)} m</b>`, nearNext)}</div>` : ''}
    ${lbBlock()}
    <div class="stats"><div><b>${B.eaten}</b><small>${T('things swallowed')}</small></div><div><b class="txt">${B.biggest ? T(B.biggest.label) : T('None yet')}</b><small>${T('biggest thing')}</small></div><div><b>x${B.maxCombo || 0}</b><small>${T('longest combo')}</small></div></div>
    <div class="cmp">${T('As long as {0} in a row', `<b>${fmtBig(nCmp)} ${T(cmp[1])}</b>`)}${G.rivalsEaten ? `. ${T('Rival balls swallowed: {0}', `<b>${G.rivalsEaten}</b>`)}` : ''}</div>
    <div class="coll">${T('Collection')} <b>${coll.size}/${COLL_ALL.length}</b>${collNew ? `, <b>${T('+{0} new', collNew)}</b>` : ''}</div>
    ${cats.length ? `<div class="ate">${cats.map(([c, n]) => `<span>${T(c)} × ${n}</span>`).join('')}</div>` : ''}
    ${exNew ? `<div class="exNew">${MINI.map}${T('<b>Explore the city</b> is unlocked! Open it from the home screen.')}</div>` : ''}
    <button class="go out" id="cardBtn">${MINI.share}<span class="lbl">${T('Make a picture to share')}</span></button>
    <button class="go" id="again">${T('Roll again')}</button><button class="go alt" id="home">${T('Home')}</button>`);
  ballsWonWire();
  $('#again').onclick = startGame; $('#home').onclick = () => { endCineCleanup(); buildCity(); resetBalls(); title(); };
  lbResults();
  G.share = {m, rank, line: dead ? T('Swallowed by {0}!', T(G.dead.name)) : line, eaten: B.eaten, combo: B.maxCombo || 0, biggest: B.biggest ? T(B.biggest.label) : '', dead, title: T(runT)};
  setTimeout(() => titleShow(runT, null, why, reel), CALM ? 0 : 900);   // after the rank letter has landed: the title popup
  $('#cardBtn').onclick = shareOpen;
  // the size counts up from zero, then the rank letter slams down
  { const el = $('#resM'), t0 = performance.now(), D = CALM ? 1 : 750; const stepN = () => { const k = Math.min(1, (performance.now() - t0) / D), v = m * (1 - Math.pow(1 - k, 3)); if (!el.isConnected) return; el.textContent = fmtBig(Math.round(v * 10) / 10) + ' m'; if (k < 1) { requestAnimationFrame(stepN); if (Math.random() < .3) tone(600 + 900 * k, .03, 'square', .02, 1); } else { tone(880, .12, 'triangle', .1, 1.5); } }; requestAnimationFrame(stepN); }
  if (rank === 'S' || rank === 'A') { const r = $('.rank .L').getBoundingClientRect(); for (let k = 0; k < 14; k++) sparkle(r.left + r.width / 2, r.top + r.height / 2, true, 90, 60); }
}

/* ---------------- the share card: one picture of this run, for social media ----------------
   The whole city as the camera sees it right now (with the pink path you rolled), how big you got, your rank, and a QR code
   back to the game. Drawn on a 1080x1350 canvas (a 4:5 post); shared straight from the phone where it can, else saved. */
const SHARE_URL = 'https://ltd-2005.github.io/cache-lan-plus/', SHARE_TXT = SHARE_URL.slice(8, -1), HOME_HOST = 'cache-lan.onrender.com';   // HOME_HOST: the site with the leaderboard and the multiplayer server behind it
const RANK_COL = {S: ['#b8431a', '#7e2c0f'], A: ['#5ea5bc', '#4d8395'], B: ['#bcb0b3', '#b09a83'], C: ['#bcb0b3', '#b09a83'], D: ['#735537', '#543e28']};
function shotCity(w, h) {
  const ss = LITE ? 1 : 1.5, W = Math.round(w * ss), Hh = Math.round(h * ss), rt = new THREE.WebGLRenderTarget(W, Hh); rt.texture.encoding = THREE.sRGBEncoding;
  // its own framing: the whole city filling this wider frame, seen from the same side as the end shot
  // ...framed on the ground you covered (plus a little around it), not the whole map, so the path reads clearly
  const path = (G.path || []).concat([[B.x, B.z, B.r]]); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [a, b] of path) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); z0 = Math.min(z0, b); z1 = Math.max(z1, b); }
  const e = Math.min(H, Math.max(H * .3, Math.max(x1 - x0, z1 - z0) / 2 + 7)), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;   // centred on your path, even out by the edge of town
  const cam = camera.clone(), yaw = G.cine ? G.cine.yaw1 + G.cine.orbit : G.camYaw, p = 1.02, pts = [[-e, -e], [e, -e], [e, e], [-e, e]].map(([a, b]) => new THREE.Vector3(cx + a, 0, cz + b));
  cam.aspect = w / h; let d = 12;
  for (; d < 420; d += 1) { cam.near = Math.max(.3, d * .25); cam.far = d * 2 + 160; cam.updateProjectionMatrix(); cam.position.set(cx + Math.sin(yaw) * Math.cos(p) * d, Math.sin(p) * d, cz + Math.cos(yaw) * Math.cos(p) * d); cam.lookAt(cx, 0, cz); cam.updateMatrixWorld();
    if (pts.every(v => { const q = v.clone().project(cam); return Math.abs(q.x) < .97 && Math.abs(q.y) < .95; })) break; }
  const fog = [scene.fog.near, scene.fog.far]; scene.fog.near = d * 1.3; scene.fog.far = d * 3 + 160;
  const vis = city.chunks.map(c => c.im.visible), sv = sceneryParts.map(d => d.visible);   // the screen's culling knows nothing of this wider frame
  city.chunks.forEach(c => { c.im.visible = true; }); sceneryParts.forEach(d => { d.visible = true; });
  const beam = G.cine && G.cine.beam, bv = beam && beam.visible; if (beam) beam.visible = false;   // the end shot's light pillar only gets in the way up close
  const px = new Uint8Array(W * Hh * 4); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, W, Hh, px); renderer.setRenderTarget(null); rt.dispose();
  city.chunks.forEach((c, i) => { c.im.visible = vis[i]; }); sceneryParts.forEach((q, i) => { q.visible = sv[i]; }); [scene.fog.near, scene.fog.far] = fog; if (beam) beam.visible = bv;
  const me = new THREE.Vector3(B.x, 0, B.z).project(cam);
  const img = new ImageData(W, Hh); for (let y = 0; y < Hh; y++) img.data.set(px.subarray((Hh - 1 - y) * W * 4, (Hh - y) * W * 4), y * W * 4);
  const c = document.createElement('canvas'); c.width = W; c.height = Hh; c.getContext('2d').putImageData(img, 0, 0);
  c.me = [(me.x + 1) / 2 * w, (1 - me.y) / 2 * h]; return c;            // where you ended up, in the frame's own units
}
// inside the claude.ai viewer a page cannot download by itself: it asks the viewer through the downloads capability
let DLCAP = null; try { if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { DLCAP = d; }, () => {}); } catch (e) {}
const loadImg = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
async function shareCard(S) {
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 800))]); } catch (e) {}
  const W = 1080, Hc = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = Hc; const x = cv.getContext('2d');
  const F = (w, s) => `${w} ${s}px "Space Mono", "IBM Plex Mono", ui-monospace, monospace, "PingFang SC", "Hiragino Sans", "Noto Sans CJK SC", sans-serif`, INK = '#3b2416', MUTED = '#6b4a35', PINK = '#b8431a', DEEP = '#7a2f10';
  const rr = (X, Y, w, h, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); };
  const fit = (t, w, s, max) => { x.font = F(w, s); const k = max / x.measureText(t).width; if (k < 1) x.font = F(w, Math.floor(s * k)); };   // smaller letters when a language needs more room
  x.fillStyle = '#f5ecd6'; x.fillRect(0, 0, W, Hc);
  // header: the game's name
  x.textBaseline = 'alphabetic'; x.font = F(900, 52); x.textAlign = 'left';
  { let at = 60; for (const [, , a, b] of T('<span>Bowl</span> Over').matchAll(/(<span>(.*?)<\/span>)|([^<]+)/g)) { x.fillStyle = a ? PINK : INK; x.fillText(a || b, at, 84); at += x.measureText(a || b).width; } }
  x.fillStyle = MUTED; x.font = F(600, 24); x.fillText(T('Swallow everything smaller than you'), 60, 118);
  // the city, with the path
  const sx = 40, sy = 140, sw = W - 80, sh = 620, shot = shotCity(sw, sh);
  x.save(); rr(sx, sy, sw, sh, 40); x.clip(); x.drawImage(shot, sx, sy, sw, sh);
  { const [mx, my] = shot.me, px = sx + mx, py = sy + my;                  // a pin where you ended up
    x.fillStyle = 'rgba(59,35,22,.25)'; x.beginPath(); x.ellipse(px, py + 2, 16, 7, 0, 0, 7); x.fill();
    x.fillStyle = PINK; x.strokeStyle = '#f8f1e2'; x.lineWidth = 6; x.beginPath(); x.moveTo(px, py); x.bezierCurveTo(px - 8, py - 18, px - 26, py - 30, px - 26, py - 50); x.arc(px, py - 50, 26, Math.PI, 0); x.bezierCurveTo(px + 26, py - 30, px + 8, py - 18, px, py); x.closePath(); x.stroke(); x.fill();
    x.fillStyle = '#f8f1e2'; x.beginPath(); x.arc(px, py - 50, 10, 0, 7); x.fill();
    x.font = F(800, 30); const t = T('You'), tw = x.measureText(t).width; rr(px - tw / 2 - 18, py - 132, tw + 36, 48, 24); x.fillStyle = '#f8f1e2'; x.fill(); x.fillStyle = INK; x.textAlign = 'center'; x.fillText(t, px, py - 97); x.textAlign = 'left'; }
  x.restore();
  if (!S.dead) { x.font = F(700, 30); const t = T('The way you rolled'), tw = x.measureText(t).width; rr(sx + 24, sy + sh - 78, tw + 82, 54, 27); x.fillStyle = 'rgba(255,250,240,.94)'; x.fill();
    x.fillStyle = PINK; x.beginPath(); x.arc(sx + 56, sy + sh - 51, 11, 0, 7); x.fill(); x.fillStyle = INK; x.textAlign = 'left'; x.fillText(t, sx + 80, sy + sh - 40); }
  // rank tile and size
  const [c1, c2] = RANK_COL[S.rank] || RANK_COL.C, ty = 800;
  rr(60, ty + 12, 196, 196, 50); x.fillStyle = c2; x.fill(); rr(60, ty, 196, 196, 50); x.fillStyle = c1; x.fill();
  x.fillStyle = '#f8f1e2'; x.textAlign = 'center'; x.font = F(900, 128); x.fillText(S.rank, 158, ty + 145);
  x.textAlign = 'left'; x.fillStyle = INK; x.font = F(900, 118); x.fillText(fmtBig(S.m) + ' m', 296, ty + 112);
  if (S.title) { x.font = F(800, 34); let t = '✦ ' + S.title; while (x.measureText(t).width > W - 400 && t.length > 4) t = t.slice(0, -2) + '…'; const tw = x.measureText(t).width;
    rr(296, ty + 146, tw + 48, 60, 30); x.fillStyle = '#3b2316'; x.fill(); x.fillStyle = '#f8f1e2'; x.fillText(t, 320, ty + 188); }
  else { x.fillStyle = MUTED; x.font = F(600, 36); let line = S.line; while (x.measureText(line).width > W - 356 && line.length > 4) line = line.slice(0, -2) + '…'; x.fillText(line, 300, ty + 172); }
  // three little facts
  const chips = [S.eaten && T('{0} things swallowed', S.eaten), S.combo > 1 && T('Combo x{0}', S.combo), S.biggest && T('Biggest: {0}', S.biggest)].filter(Boolean); x.font = F(700, 31); let cx = 60; const cy = 1040;
  for (const t of chips) { const w = x.measureText(t).width + 48; if (cx + w > W - 60) break; rr(cx, cy, w, 62, 31); x.fillStyle = '#f0e5db'; x.fill(); x.fillStyle = INK; x.fillText(t, cx + 24, cy + 42); cx += w + 14; }
  // footer: an invitation and the QR code back to the game
  x.fillStyle = '#e2cebd'; x.fillRect(60, 1134, W - 120, 3);
  x.fillStyle = INK; x.font = F(800, 44); fit(T('How big can you get?'), 800, 44, W - 330); x.fillText(T('How big can you get?'), 60, 1196);
  x.fillStyle = MUTED; { const t = `${T('Scan to play')}: ${SHARE_TXT}`; fit(t, 600, 29, W - 330); x.fillText(t, 60, 1238); }
  if (typeof qrcode === 'function') { const q = qrcode(0, 'M'); q.addData(SHARE_URL); q.make(); const n = q.getModuleCount(), cell = Math.floor(118 / n), qs = cell * n, qx = W - 60 - qs - 10, qy = 1160;
    rr(qx - 10, qy - 10, qs + 20, qs + 20, 14); x.fillStyle = '#f8f1e2'; x.fill(); x.fillStyle = INK;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) x.fillRect(qx + c * cell, qy + r * cell, cell, cell); }
  return cv;
}
async function shareOpen() {
  const btn = $('#cardBtn'); if (!G.share || (btn && btn.disabled)) return; const lbl = btn && btn.querySelector('.lbl'); if (btn) { btn.disabled = true; lbl.textContent = T('Making the picture…'); }
  let cv; try { cv = await shareCard(G.share); } catch (e) { console.error(e); }
  if (btn) { btn.disabled = false; lbl.textContent = T('Make a picture to share'); } if (!cv) return;
  const blob = await new Promise(r => cv.toBlob(r, 'image/png')); if (!blob) return;
  const url = URL.createObjectURL(blob), file = new File([blob], 'bowl-over.png', {type: 'image/png'});
  const canShare = !!(navigator.canShare && navigator.canShare({files: [file]})), el = document.createElement('div'); el.className = 'cardSheet';
  el.innerHTML = `<div class="cardBox"><img alt="${T('Your result')}"><div class="cardBtns">${canShare ? `<button class="go" id="shGo">${MINI.share}${T('Share')}</button>` : ''}<a class="go ${canShare ? 'out' : ''}" id="shDl" download="bowl-over.png">${MINI.dl}${T('Save picture')}</a></div>
    <p>${!DESK ? T('Or press and hold the picture to save it') : T('1080 × 1350, a good size for social media')}</p><button class="linkbtn" id="shX">${T('Close')}</button></div>`;
  el.querySelector('img').src = url; el.querySelector('#shDl').href = url;
  const close = () => { el.remove(); URL.revokeObjectURL(url); };
  el.querySelector('#shX').onclick = close; el.onclick = e => { if (e.target === el) close(); };
  if (DLCAP) el.querySelector('#shDl').onclick = e => { e.preventDefault(); DLCAP.save({filename: 'bowl-over.png', data: blob}).catch(err => {
    if (err && err.code !== 'declined' && err.code !== 'rate_limited') { const p = el.querySelector('p'); if (p) p.textContent = T('Saving does not work here. Press and hold the picture instead'); } }); };
  if (canShare) el.querySelector('#shGo').onclick = () => navigator.share({files: [file], title: T('Bowl Over'), text: `${T('I rolled up to {0}, rank {1}! How big can you get?', fmtBig(G.share.m) + ' m', G.share.rank)} ${SHARE_URL}`}).catch(() => {});
  document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('in')); tone(1175, .06, 'triangle', .05);
}

/* ---------------- loop ---------------- */
// draw only the city chunks the camera can see (and, in light graphics, nothing past the fog)
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4();
const _rs = new THREE.Sphere(), rivalSeen = rv => _fr.intersectsSphere(_rs.set(_rs.center.set(rv.x, rv.r, rv.z), rv.r * 1.3 + .5));
function cull() {
  if (LITE) { const f = scene.fog.far + 8; if (Math.abs(camera.far - f) > 2) { camera.far = f; camera.updateProjectionMatrix(); } }
  camera.updateMatrixWorld(); _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
  // small things in chunks far from the camera are mere specks: skip them (they are still there to be eaten)
  const lod = LITE ? .022 : .008;
  for (const c of city.chunks) { if (!_fr.intersectsSphere(c.sphere)) { c.im.visible = false; continue; } const d = camera.position.distanceTo(c.sphere.center) - c.sphere.radius; c.im.visible = d <= 0 || c.h / d > lod; }
  hdPass();
  for (const d of sceneryParts) d.visible = EDGE < H || _fr.intersectsSphere(d.userData.sphere);
}
// a phone that misses frames gets fewer things in detail (and more again once it keeps up). real: seconds since the last frame
function hdEase(real) {
  if (G.mode !== 'play' || real > .5) return; HDS.acc += real; HDS.n++; if (HDS.acc < 1.5) return;
  const avg = HDS.acc / HDS.n * (LITE ? .5 : 1); HDS.acc = HDS.n = 0;
  HDS.ease = avg > .021 ? Math.min(8, HDS.ease * 1.5) : avg < .0185 ? Math.max(1, HDS.ease / 1.2) : HDS.ease;
}
// light graphics: if the phone still cannot keep up, render at a lower resolution (and go back up if it recovers)
let resAcc = 0, resN = 0, resLvl = 0;
function adaptRes(dt) {
  if (G.mode !== 'play') return; resAcc += dt; resN++;
  if (resAcc < 2) return; const avg = resAcc / resN; resAcc = 0; resN = 0;
  const lvls = [1, .8, .65];
  if (avg > .042 && resLvl < 2) resLvl++; else if (avg < .03 && resLvl > 0) resLvl--; else return;
  renderer.setPixelRatio(lvls[resLvl]); renderer.setSize(innerWidth, innerHeight, false);
}
const FRAME_MIN = LITE ? 1000 / 31 : 0;
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  if (FRAME_MIN && now - last < FRAME_MIN - 1) return;
  const real = (now - last) / 1000, dt = Math.min(.05, real); last = now; hdEase(real);
  if (G.mode === 'explore') exUpdate(dt);
  else if (MP.on) { const t = Math.min(.25, real), n = Math.ceil(t / .05); for (let k = 0; k < n; k++) mpUpdate(t / n); updateCamera(dt); }   // a slow phone must not fall behind the shared clock
  else if (G.mode !== 'pause' && G.mode !== 'boost') {
    const k = G.mode === 'end' ? Math.max(.15, 1 - (G.clock - G.ended) * 1.2) : 1;
    const slow = G.slow > 0 && !CALM ? .3 : 1; G.slow = Math.max(0, G.slow - dt);
    update(dt * k * slow); updateCamera(dt);
  }
  if (G.mode === 'play' || G.mode === 'count' || G.mode === 'end') hud();
  cull();
  renderer.render(scene, camera);
  if (LITE) adaptRes(dt);
}
/*MP*/
/*TESTHOOK*/
buildCity(); resetBalls(); updateCamera(0, true); title(); mpBoot();
requestAnimationFrame(loop);
