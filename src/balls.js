/* ============================================================================================
   THE BALLS: a bowling ball to start with, and other styles to unlock with your best size. Inlined by tools/build.py.
   Only the looks change, never how the ball rolls. Each pattern is painted once, pixel by pixel, from the direction every
   pixel faces on the sphere, so nothing is squashed at the poles; the tumbleweed is the one that is built out of parts.
   ============================================================================================ */
// by 'one': best size in the 60-second game; by 'ever': best size in Endless Roll. Both in metres
const SKINS = [
  {id: 'bowling', name: 'Bowling ball', at: 0, by: 'one'}, {id: 'tennis', name: 'Tennis ball', at: 5, by: 'one'},
  {id: 'volley', name: 'Volleyball', at: 8, by: 'one'}, {id: 'soccer', name: 'Soccer ball', at: 12, by: 'one'},
  {id: 'basket', name: 'Basketball', at: 16, by: 'one'}, {id: 'weed', name: 'Tumbleweed', at: 20, by: 'one'},
  {id: 'baseball', name: 'Baseball', at: 24, by: 'one'}, {id: 'beach', name: 'Beach ball', at: 28, by: 'one'},
  {id: 'disco', name: 'Disco ball', at: 35, by: 'one'}, {id: 'eight', name: '8-ball', at: 60, by: 'ever'},
  {id: 'melon', name: 'Watermelon', at: 300, by: 'ever'}, {id: 'planet', name: 'Little planet', at: 2000, by: 'ever'}];
const skinBest = k => store.get(k.by === 'ever' ? 'everBest' : 'best', 0), skinOpen = k => skinBest(k) >= k.at;
const ballPick = () => { const k = SKINS.find(s => s.id === store.get('ball', 'bowling')); return k && skinOpen(k) ? k.id : 'bowling'; };

/* ---- paint ---- */
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), mixC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const step01 = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, AA = .012;
const hash3 = (x, y, z) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };
function noise3(x, y, z) {   // smooth noise, 0 to 1
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), L = (a, b, t) => a + (b - a) * t;
  return L(L(L(hash3(i, j, k), hash3(i + 1, j, k), u), L(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), u), v), L(L(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), u), L(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), u), v), w);
}
const norm3 = v => { const l = Math.hypot(...v); return v.map(a => a / l); }, dot3 = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
// the seam of a tennis ball or a baseball: one closed curve. seam(x, y, z) = [how far away it is, where along it]
const SEAM = Array.from({length: 180}, (_, k) => { const t = k / 180 * Math.PI * 2, a = .72, b = .28; return [a * Math.cos(t) + b * Math.cos(3 * t), a * Math.sin(t) - b * Math.sin(3 * t), 2 * Math.sqrt(a * b) * Math.sin(2 * t)]; });
const seam = (x, y, z) => { let best = -2, at = 0; for (let k = 0; k < SEAM.length; k++) { const d = dot3(SEAM[k], x, y, z); if (d > best) { best = d; at = k; } } return [Math.acos(Math.min(1, best)), at]; };
// the 12 pentagons and 20 hexagons of a soccer ball: each face as its direction and distance from the middle
const SOCCER = (() => { const g = (1 + Math.sqrt(5)) / 2, P = []; for (const a of [1, -1]) for (const b of [g, -g]) P.push([0, a, b], [a, b, 0], [b, 0, a]);
  const pent = P.map(norm3), hex = []; for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) { const [a, b, c] = [pent[i], pent[j], pent[k]], near = (p, q) => dot3(p, ...q) > .4; if (near(a, b) && near(b, c) && near(a, c)) hex.push(norm3([0, 1, 2].map(n => a[n] + b[n] + c[n]))); }
  return pent.map(n => [n, 2.32744, true]).concat(hex.map(n => [n, 2.26728, false])); })();
const HOLES = [[.05, .99, .16], [-.2, .96, -.1], [.2, .97, -.14]].map(norm3);   // two fingers and a thumb
const PAINT = {
  bowling(x, y, z, c, dark) {   // marbled resin, three holes and a pale ring on the far side
    const w = noise3(x * 2.2 + 5, y * 2.2, z * 2.2) * 5, v = Math.sin(x * 3.2 + w + y * 1.7) * .5 + .5, n = noise3(x * 5, y * 5 + 9, z * 5);
    let p = mixC(c, dark, step01(.25, .95, v * .75 + n * .3)); p = mixC(p, [255, 236, 208], step01(.955, 1, v) * .45);
    const back = Math.acos(Math.max(-1, Math.min(1, -y))); p = mixC(p, [248, 241, 226], 1 - step01(.05, .05 + AA * 2, Math.abs(back - .34))); p = mixC(p, [248, 241, 226], 1 - step01(.1, .1 + AA * 2, back));
    for (const h of HOLES) { const a = Math.acos(Math.min(1, dot3(h, x, y, z))); p = mixC(p, mixC(c, [255, 255, 255], .4), (1 - step01(.115, .135, a)) * .6); p = mixC(p, [26, 14, 10], 1 - step01(.1, .1 + AA * 1.5, a)); }
    return p;
  },
  tennis(x, y, z) { const [d] = seam(x, y, z), f = hash3(x * 91, y * 91, z * 91); return mixC([206 + f * 26, 226 + f * 20, 62 + f * 26], [250, 250, 240], 1 - step01(.055, .055 + AA * 2, d)); },
  volley(x, y, z) {   // six faces of three strips each, every face turned a quarter against its neighbours
    const X = Math.abs(x), Y = Math.abs(y), Z = Math.abs(z), m = Math.max(X, Y, Z), a = m === X ? y / X : m === Y ? z / Y : x / Z, b = m === X ? z / X : m === Y ? x / Y : y / Z;
    const s = a < -1 / 3 ? 0 : a < 1 / 3 ? 1 : 2, line = Math.min(Math.abs(a + 1 / 3), Math.abs(a - 1 / 3), 1 - Math.abs(a), 1 - Math.abs(b)), col = [[245, 190, 45], [250, 246, 234], [47, 104, 160]][s];
    return mixC([90, 74, 60], col, step01(.012, .04, line));
  },
  soccer(x, y, z) {
    let a = -9, b = -9, black = false; for (const [n, d, p] of SOCCER) { const v = dot3(n, x, y, z) / d; if (v > a) { b = a; a = v; black = p; } else if (v > b) b = v; }
    const k = step01(.001, .006, a - b); return black ? mixC([60, 56, 54], [34, 32, 34], k) : mixC([96, 90, 86], [250, 247, 238], k);
  },
  basket(x, y, z) {
    const f = hash3(Math.round(x * 60), Math.round(y * 60), Math.round(z * 60)) * 14, d = Math.min(Math.abs(Math.asin(y)), Math.abs(Math.asin(z)), Math.abs(Math.acos(Math.abs(x)) - .82));
    return mixC([44, 26, 18], [222 + f, 112 + f, 38 + f], step01(.026, .026 + AA * 2, d));
  },
  baseball(x, y, z) { const [d, k] = seam(x, y, z), p = mixC([190, 176, 150], [250, 246, 234], step01(.006, .02, d)); return mixC(p, [196, 40, 34], (1 - step01(.075, .09, d)) * step01(.02, .032, d) * (k % 6 < 3 ? 1 : 0)); },
  beach(x, y, z) {
    const u = (Math.atan2(z, x) / (Math.PI * 2) + 1) % 1 * 6, i = Math.floor(u), f = u - i, r = Math.hypot(x, z), cap = Math.acos(Math.abs(y)), col = [[226, 68, 46], [250, 246, 234], [240, 186, 40], [250, 246, 234], [42, 143, 170], [250, 246, 234]];
    return mixC(mixC(col[(i + 5) % 6], col[i], step01(0, .02 / Math.max(.1, r), f)), [250, 246, 234], 1 - step01(.2, .2 + AA * 2, cap));
  },
  disco(x, y, z) {
    const la = Math.acos(y) / Math.PI * 16, row = Math.floor(la), n = Math.max(3, Math.round(32 * Math.sin((row + .5) / 16 * Math.PI))), lo = (Math.atan2(z, x) / (Math.PI * 2) + 1) % 1 * n, q = Math.floor(lo) % n;
    const e = Math.min(la - row, 1 - la + row, lo - Math.floor(lo), 1 - lo + Math.floor(lo)), h = hash3(row, q, 3), tint = [[236, 240, 246], [150, 160, 176], [255, 168, 210], [140, 214, 240], [255, 226, 140], [196, 202, 214]][Math.floor(h * 6)];
    return mixC([58, 58, 70], tint, step01(.05, .12, e));
  },
  eight(x, y, z) {   // a white spot with an 8 in it, on both sides
    const a = Math.sign(z) * x, d = Math.hypot(a, y), on = Math.abs(z) > .4 ? 1 : 0, ring = (cy, r) => Math.abs(Math.hypot(a, y - cy) - r), e = Math.min(ring(.105, .085), ring(-.095, .11));
    return mixC(mixC([26, 24, 28], [250, 247, 238], on * (1 - step01(.4, .4 + AA * 1.5, d))), [26, 24, 28], on * (1 - step01(.03, .03 + AA * 1.5, e)));
  },
  melon(x, y, z) {
    const lo = Math.atan2(z, x), w = (noise3(x * 6, y * 7, z * 6) - .5) * 1.5, v = Math.abs(Math.sin(lo * 5 + w)), g = noise3(x * 12, y * 12, z * 12) * 26;
    return mixC(mixC([30, 82, 40], [122 + g, 176 + g, 70 + g], step01(.32, .52, v + (1 - Math.hypot(x, z)) * .15)), [150, 112, 62], 1 - step01(.08, .11, Math.acos(Math.min(1, y))));
  },
  planet(x, y, z) {
    const h = noise3(x * 1.9 + 3, y * 1.9 + 7, z * 1.9) * .62 + noise3(x * 4.5, y * 4.5, z * 4.5 + 5) * .28 + noise3(x * 11, y * 11, z * 11) * .1, cl = noise3(x * 3 + 20, y * 6, z * 3) * .6 + noise3(x * 9, y * 14 + 3, z * 9) * .4;
    let p = mixC([30, 88, 142], [54, 140, 176], step01(.38, .5, h)); if (h > .5) p = mixC([88, 146, 72], [186, 160, 96], step01(.56, .68, h));
    p = mixC(p, [245, 248, 250], step01(.86, .92, Math.abs(y) + (h - .5) * .2)); return mixC(p, [250, 250, 250], step01(.6, .7, cl) * .85);
  }
};
const ballTex = new Map();
function ballPaint(id, color = '#b8431a', dark = '#7a2f10') {
  const key = id === 'bowling' ? id + color : id; if (ballTex.has(key)) return ballTex.get(key);
  const big = !LITE && (id !== 'bowling' || color === P.pink), W = big ? 512 : 256, Ht = W / 2, cv = document.createElement('canvas'), f = PAINT[id], c = rgb(color), d = rgb(dark); cv.width = W; cv.height = Ht;
  const g = cv.getContext('2d'), im = g.createImageData(W, Ht), px = im.data;
  for (let j = 0, o = 0; j < Ht; j++) { const v = (j + .5) / Ht * Math.PI, y = Math.cos(v), r = Math.sin(v);
    for (let i = 0; i < W; i++, o += 4) { const u = (i + .5) / W * Math.PI * 2, q = f(-Math.cos(u) * r, y, Math.sin(u) * r, c, d); px[o] = q[0]; px[o + 1] = q[1]; px[o + 2] = q[2]; px[o + 3] = 255; } }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.wrapS = THREE.RepeatWrapping; t.anisotropy = LITE ? 1 : 4; ballTex.set(key, t); return t;
}
// a tumbleweed is a tangle of dry twigs (its own dice, so it looks the same every time)
let weedGeo = null;
function weed() {
  if (weedGeo) return weedGeo; let sd = 11; const R = () => (sd = (sd * 9301 + 49297) % 233280) / 233280, parts = [], col = ['#c49a5a', '#a87c42', '#8b6434', '#d6b271', '#98713c'];
  for (let k = 0; k < (LITE ? 22 : 34); k++) { const g = new THREE.TorusGeometry(1, .028 + R() * .022, 4, LITE ? 14 : 20, Math.PI * (1.1 + R() * .9)), s = .72 + R() * .32; parts.push(part(g, col[k % 5], [(R() - .5) * .22, (R() - .5) * .22, (R() - .5) * .22], [R() * 6.3, R() * 6.3, R() * 6.3], [s, s * (.86 + R() * .2), s])); g.dispose(); }
  return weedGeo = merge(parts);
}
// the shape and the material of a ball. The shape is shared; the material is its own (it glows in a frenzy)
const GLOSS = {bowling: .22, tennis: .95, volley: .6, soccer: .55, basket: .8, baseball: .75, beach: .3, disco: .15, eight: .15, melon: .45, planet: .7};
function ballLook(id, color, dark) {
  if (id === 'weed') return {geo: weed(), mat: stdMat({vertexColors: true, emissive: new THREE.Color(0, 0, 0)})};
  return {geo: BALLGEO, mat: stdMat({map: ballPaint(id, color, dark), emissive: new THREE.Color(0, 0, 0), ...(LITE ? {} : {flatShading: false, roughness: GLOSS[id]})})};
}

/* ---- the ball page, from the title screen ---- */
const skinImg = new Map();
function skinThumb(k) {   // a small picture of a ball, drawn like the thumbnails of the collection
  if (skinImg.has(k.id)) return skinImg.get(k.id); thumbInit(); const {geo, mat} = ballLook(k.id, P.pink, P.deep), old = THUMB.mesh.material, q = THUMB.mesh.quaternion.clone();
  THUMB.mesh.material = mat; THUMB.mesh.rotation.set(...(SKIN_TURN[k.id] || [.3, .4, .1])); const im = thumbShot(geo); THUMB.mesh.material = old; THUMB.mesh.quaternion.copy(q); mat.dispose(); skinImg.set(k.id, im); return im;
}
const SKIN_TURN = {bowling: [.75, .2, -.5], eight: [-.35, .85, .1], planet: [.2, 2.2, .3], melon: [.5, .3, .5], beach: [.9, .2, .5], tennis: [.4, 1, .2]};
const skinNeed = k => k.by === 'ever' ? T('{0} in Endless Roll', everFmt(k.at)) : T('{0} in 60 seconds', fmtBig(k.at) + ' m');
const paintSkins = root => root.querySelectorAll('canvas[data-skin]').forEach(cv => cv.getContext('2d').putImageData(skinThumb(SKINS.find(k => k.id === cv.dataset.skin)), 0, 0));
const skinCv = id => `<canvas width="${TH}" height="${TH}" data-skin="${id}" aria-hidden="true"></canvas>`;
function ballsPage(back = title) {
  const on = ballPick(), n = SKINS.filter(skinOpen).length; store.set('ballsSeen', SKINS.filter(skinOpen).map(k => k.id));
  panel(`<h2>${T('Your balls')}</h2><p>${T('Beat these sizes to unlock more. {0} of {1} unlocked.', `<b>${n}</b>`, SKINS.length)}</p>
    <div class="skins">${SKINS.map(k => { const ok = skinOpen(k); return `<button class="skin${ok ? '' : ' locked'}${k.id === on ? ' on' : ''}" type="button" data-id="${k.id}" aria-pressed="${k.id === on}"${ok ? '' : ' aria-disabled="true"'}>${skinCv(k.id)}<b>${T(k.name)}</b><small>${ok ? k.id === on ? T('In use') : T('Tap to use') : MINI.lock + skinNeed(k)}</small></button>`; }).join('')}</div>
    <button class="go alt" id="skBack">${T('Back')}</button>`);
  paintSkins(panelEl); $('#skBack').onclick = back;
  panelEl.querySelectorAll('.skin').forEach(b => b.onclick = () => { const k = SKINS.find(s => s.id === b.dataset.id);
    if (!skinOpen(k)) { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); tone(220, .12, 'sine', .08, .7); return; }
    const top = panelEl.scrollTop; useBall(k.id); ballsPage(back); panelEl.scrollTop = top; });
}
function useBall(id) { store.set('ball', id); tone(880, .08, 'triangle', .1); if (G.mode === 'title') { const {x, z} = B, q = B.rollG.quaternion.clone(); removeBall(B); B = makeBall(P.pink, P.deep, ballPick()); Object.assign(B, {isPlayer: true, x, z, lastDrop: 0, combo: 0, comboT: 0, fever: 0, dashCd: 0}); B.rollG.quaternion.copy(q); } }
// on the results: the balls this game has just unlocked
function ballsWon() {
  const seen = store.get('ballsSeen', ['bowling']), won = SKINS.filter(k => skinOpen(k) && !seen.includes(k.id)); if (!won.length) return ''; store.set('ballsSeen', seen.concat(won.map(k => k.id)));
  sfx.level(); return `<div class="skinWon"><b>${won.length > 1 ? T('New balls unlocked!') : T('New ball unlocked!')}</b><div>${won.map(k => `<button type="button" data-id="${k.id}">${skinCv(k.id)}<span>${T(k.name)}</span><small>${T('Use it')}</small></button>`).join('')}</div></div>`;
}
function ballsWonWire() { const el = panelEl.querySelector('.skinWon'); if (!el) return; paintSkins(el); el.querySelectorAll('button').forEach(b => b.onclick = () => { useBall(b.dataset.id); el.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.querySelector('small').textContent = x === b ? T('In use') : T('Use it'); }); }); }
