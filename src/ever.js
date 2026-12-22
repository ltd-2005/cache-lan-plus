/* ============================================================================================
   LĂN VÔ TẬN: the infinite mode, single player only. Inlined by tools/build.py.
   No clock and no way to lose: you roll until you have had enough. Each time the ball gets too big for the place it is in, the
   playground opens up to 2.5 times as wide and bigger things to eat stand on the new land: tanks, airliners and the
   Gustav gun, skyscrapers, rockets, spaceships, planets, galaxies, and round again for ever.

   How it can go on for ever: the ball never gets big in the engine. When it reaches EV_TOP everything (ball, city, camera)
   is made EV_F times smaller in one frame, which looks exactly the same on screen, and UNIT (how many metres one engine
   unit is worth) goes up by as much. The physics, the camera and the shadows always work at the size they were tuned for.
   ============================================================================================ */
let EVER = false;                                    // this run is the infinite mode (set by the title screen)
let UNIT = 1;                                        // sizes shown = engine metres x UNIT
const EV_F = 2.5, EV_TOP = 4.5, EV_MIN = 1.3;        // how much wider each time; the ball radius that opens the next place; the smallest you can be bitten down to
const EV_GAIN = 1.5, EV_SAFE = 6;                    // you grow a bit faster than in the 60-second game; seconds nobody can bite you again after a bite
const EV_DROP = .12, EV_GROW = 2.6;                  // things smaller than this (engine units) are specks: dropped. Seconds the land takes to open up
const EV = {n: 0, t: 1, plates: [], wait: [], melt: [], meltIm: [], first: new Set(), saveT: 0, tint: null};

/* ---------------- the bigger things ----------------
   Same kit of parts as the city. s: footprint radius, h: height, in the engine units of the place they first turn up in.
   They stay out of KINDS on purpose: the 60-second game, the collection and the multiplayer server do not know them.
   Built the first time they are needed */
const EK_DEF = {}, EK = {};
const ek = id => KINDS[id] || EK[id] || (EK[id] = {...EK_DEF[id], geo: merge(EK_DEF[id].build())});
const ekind = (id, label, cat, s, h, build) => { EK_DEF[id] = {id, label, cat, s, h, build}; };
const HP = Math.PI / 2;
const CylX = (r, len, x, y, z, c, seg = 12, rb = r) => Cyl(r, len, x, y, z, c, seg, 0, HP, rb);                         // a cylinder lying along x
const ConX = (r, len, x, y, z, c, dir = 1, seg = 10) => part(coneGeo(seg), c, [x, y, z], [0, 0, -dir * HP], [r, len, r]);   // a cone lying along x
const polyGeo = (pts, th) => { const s = new THREE.Shape(); pts.forEach(([a, b], k) => k ? s.lineTo(a, b) : s.moveTo(a, b)); const g = new THREE.ExtrudeGeometry(s, {depth: th, bevelEnabled: false}); g.translate(0, 0, -th / 2); return g; };
const Wing = (pts, th, y, c) => { const g = polyGeo(pts, th), p = part(g, c, [0, y, 0], [-HP, 0, 0], [1, 1, 1]); g.dispose(); return p; };            // a flat plate, outline in x and z
const Wings = (pts, th, y, c) => [Wing(pts, th, y, c), Wing(pts.map(([a, b]) => [a, -b]), th, y, c)];
const Fin = (pts, th, z, c, tilt = 0) => { const g = polyGeo(pts, th), p = part(g, c, [0, 0, z], [tilt, 0, 0], [1, 1, 1]); g.dispose(); return p; };   // an upright plate, outline in x and y
const Tor = (R, t, x, y, z, c, rx = HP, seg = 20, arc = Math.PI * 2) => { const g = new THREE.TorusGeometry(R, t, 5, LITE ? 12 : seg, arc), p = part(g, c, [x, y, z], [rx, 0, 0], [1, 1, 1]); g.dispose(); return p; };
const Dome = (r, h, x, y, z, c, seg = 14) => { const g = new THREE.SphereGeometry(1, seg, 6, 0, Math.PI * 2, 0, HP), p = part(g, c, [x, y, z], [0, 0, 0], [r, h, r]); g.dispose(); return p; };
const Orb = (r, x, y, z, c) => part(LITE ? PRIM.sph : SPH, c, [x, y, z], [0, 0, 0], [r, r, r]);
const Mini = (id, x, y, z, sc, ry = 0) => part(KINDS[id].geo, '#ffffff', [x, y, z], [0, ry, 0], [sc, sc, sc]);   // a city model as a part of a bigger one...
const MiniC = (id, x, y, z, sc, ry = 0) => { const p = Mini(id, x, y, z, sc, ry); p.setAttribute('color', KINDS[id].geo.attributes.color.clone()); return p; };   // ...in its own colours
const OLIVE = '#6d7340', OLIVED = '#4d5330', STEEL = '#8d989b', STEELD = '#5f6a6e', HULL = '#dfe3df';

// 2: the air base
ekind('crate', 'Thùng đạn', 'quân sự', .32, .4, () => [Rb(.5, .34, .4, 0, .17, 0, OLIVE, .04), Rb(.52, .05, .42, 0, .3, 0, OLIVED, .02), Rb(.16, .12, .01, 0, .17, .205, P.yellow, .01)]);
ekind('armyTent', 'Lều dã chiến', 'quân sự', .55, .6, () => [Gb(1, .58, .8, 0, 0, 0, OLIVE), Rb(.02, .34, .26, .49, .17, 0, OLIVED, .01), Rb(.03, .03, .86, 0, .57, 0, OLIVED, .01)]);
ekind('armyTruck', 'Xe tải quân sự', 'quân sự', .65, .62, () => [Rb(.34, .3, .46, .46, .3, 0, OLIVE, .06), Rb(.04, .13, .38, .6, .38, 0, P.glass, .02), Rb(.8, .1, .46, -.18, .2, 0, OLIVED, .03), Gb(.78, .3, .48, -.18, .32, 0, '#8a8c55'), Rb(.78, .14, .47, -.18, .29, 0, '#8a8c55', .03), ...[.45, -.12, -.42].flatMap(x => [.22, -.22].map(z => Cyl(.12, .08, x, .12, z, P.tire, 10, HP)))]);
ekind('tank', 'Xe tăng', 'xe tăng', .78, .75, () => [Rb(1.24, .2, .56, 0, .34, 0, OLIVE, .06), ...[.35, -.35].flatMap(z => [Rb(1.42, .26, .2, 0, .15, z, P.tire, .1), ...[-.5, -.25, 0, .25, .5].map(x => Cyl(.09, .22, x, .13, z, OLIVED, 8, HP)), Rb(1.4, .04, .24, 0, .31, z, OLIVED, .02)]),
  Rb(.66, .2, .5, -.1, .53, 0, '#7b8149', .09), Rb(.18, .15, .22, .26, .53, 0, OLIVED, .04), CylX(.045, .8, .72, .54, 0, OLIVED, 8), CylX(.07, .14, 1.08, .54, 0, OLIVED, 8), Cyl(.12, .05, -.18, .65, .1, OLIVED, 10), Cyl(.01, .4, -.38, .8, -.18, P.tire, 5), Rb(.13, .13, .01, -.12, .54, .255, P.white, .02)]);
ekind('heli', 'Trực thăng', 'máy bay', 1, .95, () => [Ball(.5, .3, .29, .15, .42, 0, '#b8431a'), Ball(.26, .22, .24, .42, .46, 0, P.glass), CylX(.05, 1, -.75, .5, 0, '#7a2f10', 8, .1), Fin([[-1.3, .46], [-1.1, .46], [-1.25, .85], [-1.38, .85]], .04, 0, '#b8431a'), Cyl(.2, .02, -1.24, .6, .06, P.dark, 10, HP), Cyl(.04, .16, .1, .76, 0, P.dark, 8), Rb(2.3, .02, .11, .1, .85, 0, P.tire, .01), Rb(.11, .02, 2.3, .1, .85, 0, P.tire, .01), ...[.24, -.24].flatMap(z => [CylX(.022, 1, .15, .04, z, P.dark, 6), Rb(.03, .2, .03, .35, .13, z, P.dark, .01), Rb(.03, .2, .03, -.05, .13, z, P.dark, .01)])]);
ekind('jet', 'Máy bay chiến đấu', 'máy bay', 1.15, .85, () => [CylX(.17, 1.5, -.1, .38, 0, STEEL, 10), ConX(.17, .65, .97, .38, 0, STEELD), Ball(.32, .12, .11, .42, .53, 0, P.glass), ...Wings([[.35, .1], [-.75, .95], [-.95, .95], [-.75, .1]], .05, .37, '#9aa5a9'), ...Wings([[-.7, .1], [-1.05, .48], [-1.18, .48], [-1.05, .1]], .04, .4, STEELD), Fin([[-.55, .5], [-.95, .98], [-1.12, .98], [-.98, .5]], .035, .13, STEELD, .15), Fin([[-.55, .5], [-.95, .98], [-1.12, .98], [-.98, .5]], .035, -.13, STEELD, -.15), CylX(.12, .16, -.92, .38, 0, P.tire, 10),
  ...[.55, -.55].map(z => CylX(.04, .5, -.4, .3, z, P.white, 6)), Cyl(.05, .12, .5, .1, 0, P.tire, 8, HP), Cyl(.05, .1, -.45, .1, .22, P.tire, 8, HP), Cyl(.05, .1, -.45, .1, -.22, P.tire, 8, HP), Rb(.03, .2, .03, .5, .2, 0, P.dark, .01)]);
ekind('ctower', 'Đài không lưu', 'cao ốc', .75, 3.1, () => [Rb(1.1, .4, 1.1, 0, .2, 0, P.cream, .08), Cyl(.24, 2, 0, 1.3, 0, P.white, 10, 0, 0, .34), Cyl(.62, .42, 0, 2.45, 0, P.glass, 10, 0, 0, .44), Cyl(.68, .1, 0, 2.7, 0, P.pink, 10), Cyl(.03, .5, .1, 2.95, 0, P.dark, 6), Ball(.06, .06, .06, .1, 3.2, 0, P.red)]);
ekind('flats', 'Chung cư', 'cao ốc', 1.5, 3.6, () => { const o = [Rb(2.4, .14, 1.9, 0, .07, 0, P.podium, .1), Rb(2, 3.2, 1.3, 0, 1.74, 0, '#f4e5d7', .08), Rb(2.1, .12, 1.4, 0, 3.38, 0, P.pink, .05), Rb(.5, .3, .5, .5, 3.55, 0, P.grey, .05)]; for (let f = 0; f < 6; f++) o.push(Rb(1.86, .24, 1.34, 0, .52 + f * .5, 0, P.glass, .03), Rb(1.9, .09, 1.6, 0, .33 + f * .5, 0, f % 2 ? '#e6b237' : '#e88f41', .03)); return o; });
ekind('hangar', 'Nhà chứa máy bay', 'quân sự', 2, 1.6, () => { const g = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false, 0, Math.PI), o = [part(g, STEEL, [0, .02, 0], [0, 0, HP], [1.5, 3, 1.5]), part(g, STEELD, [1.5, .02, 0], [0, 0, HP], [1.25, .05, 1.25])]; g.dispose(); [-1.1, -.4, .3, 1].forEach(x => { const t = new THREE.TorusGeometry(1.5, .04, 4, 14, Math.PI); o.push(part(t, STEELD, [x, .02, 0], [0, HP, 0], [1, 1, 1])); t.dispose(); }); o.push(Rb(.03, .3, .9, 1.53, 1.0, 0, P.yellow, .02)); return o; });
ekind('airliner', 'Máy bay chở khách', 'máy bay', 2.9, 2, () => [CylX(.42, 4.6, 0, .85, 0, P.white, 14), Ball(.62, .42, .42, 2.3, .85, 0, P.white), ConX(.42, 1.5, -3.04, .92, 0, P.white, -1, 14), Rb(.3, .14, .5, 2.55, 1.02, 0, P.glass, .05), ...[.425, -.425].flatMap(z => [Rb(4, .1, .02, .1, .98, z, P.glass, .01), Rb(5, .09, .02, -.1, .8, z, P.pink, .01)]),
  ...Wings([[.9, .3], [-.9, 2.9], [-1.35, 2.9], [-.7, .3]], .09, .72, HULL), ...Wings([[-2.7, .15], [-3.35, 1.1], [-3.65, 1.1], [-3.4, .15]], .07, 1.0, HULL), Fin([[-2.5, 1.15], [-3.25, 2.05], [-3.7, 2.05], [-3.4, 1.05]], .08, 0, P.pink), ...[1.15, -1.15].flatMap(z => [CylX(.2, .75, .35, .48, z, STEEL, 12), CylX(.17, .05, .74, .48, z, P.tire, 12)]), ...[[1.7, 0], [-.4, .35], [-.4, -.35]].flatMap(([x, z]) => [Rb(.06, .4, .06, x, .3, z, P.dark, .01), Cyl(.13, .14, x, .13, z, P.tire, 10, HP)])]);
// Schwerer Gustav: the biggest gun ever built, an 80 cm railway gun as long as a train, on twin tracks
ekind('gustav', 'Đại bác Gustav', 'xe tăng', 3, 3.1, () => { const G1 = '#6f7467', G2 = '#50554c', o = [];
  for (const z of [.55, -.55]) { for (let k = 0; k < 10; k++) o.push(Cyl(.15, .1, -2.7 + k * .6, .15, z + .12, P.tire, 10, HP), Cyl(.15, .1, -2.7 + k * .6, .15, z - .12, P.tire, 10, HP)); [-2.05, -.7, .7, 2.05].forEach(x => o.push(Rb(1.25, .24, .46, x, .36, z, G2, .05))); o.push(Rb(5.7, .16, .42, 0, .56, z, G1, .04)); }
  o.push(Rb(4.2, .5, .2, -.2, .88, .62, G1, .05), Rb(4.2, .5, .2, -.2, .88, -.62, G1, .05), Rb(1.3, .12, 1.7, -2.3, .7, 0, G2, .03), Rb(1, .12, 1.7, 2.3, .7, 0, G2, .03), Rb(1.1, .7, .24, -.3, 1.4, .62, G1, .08), Rb(1.1, .7, .24, -.3, 1.4, -.62, G1, .08));
  const a = .3, ca = Math.cos(a), sa = Math.sin(a), at = (d, up = 0) => [-.3 + ca * d - sa * up, 1.55 + sa * d + ca * up], tube = (r, len, d, c, rb = r, up = 0) => { const [x, y] = at(d, up); return Cyl(r, len, x, y, 0, c, 14, 0, a - HP, rb); };   // the barrel, raised
  o.push(tube(.4, 1.5, -.6, G2), tube(.3, 2, .9, G1, .38), tube(.21, 2.6, 2.9, G1, .28), tube(.25, .16, 4.2, G2), tube(.15, .04, 4.29, P.tire), tube(.12, 1.8, .7, G2, .12, .46));
  { const [x, y] = at(-1.35); o.push(Rb(.5, .85, .85, x, y, 0, G2, .08, 0, 0, a)); }
  for (const z of [.8, -.8]) { o.push(Rb(5.6, .03, .03, 0, 1.0, z, P.yellow, .01)); [-2.7, -1.6, 1.6, 2.7].forEach(x => o.push(Rb(.03, .32, .03, x, .85, z, P.yellow, .01))); }
  o.push(Rb(.6, .5, .5, -2.4, 1.0, .3, G1, .05), Rb(.5, .16, .02, -2.4, 1.08, .555, P.glass, .01)); return o; });

// 3: the giant city
ekind('sky1', 'Nhà chọc trời', 'cao ốc', 1.05, 5.4, () => { const o = [Rb(1.9, .2, 1.9, 0, .1, 0, P.podium, .1)]; [[1.5, 2.2, 1.3, '#93bcca'], [1.15, 1.5, 3.15, '#a8ceda'], [.8, .9, 4.35, '#ddeaee']].forEach(([w, h, y, c]) => { o.push(Rb(w, h, w, 0, y, 0, c, .08)); for (let q = y - h / 2 + .25; q < y + h / 2 - .1; q += .3) o.push(Rb(w + .04, .06, w + .04, 0, q, 0, P.white, .05)); }); o.push(Co(.12, .9, 0, 5.2, 0, P.pink, 8)); return o; });
ekind('sky2', 'Tháp xoắn', 'cao ốc', .95, 4.8, () => { const o = [Cyl(.95, .2, 0, .1, 0, P.podium, 14)]; for (let k = 0; k < 12; k++) o.push(Rb(1.25 - k * .04, .36, 1.25 - k * .04, 0, .4 + k * .37, 0, k % 2 ? '#e68835' : '#f3c69f', .06, k * .13)); o.push(Cyl(.03, .5, 0, 4.9, 0, P.white, 6)); return o; });
ekind('twin', 'Tháp đôi', 'cao ốc', 1.45, 4.9, () => { const o = [Rb(2.7, .2, 1.6, 0, .1, 0, P.podium, .1)]; for (const x of [.72, -.72]) { o.push(Cyl(.52, 3.6, x, 2, 0, '#9dcede', 10)); for (let q = .6; q < 3.7; q += .4) o.push(Cyl(.55, .08, x, q, 0, P.white, 10)); o.push(Cyl(.36, .5, x, 4, 0, '#ddeaee', 10), Co(.3, .8, x, 4.6, 0, STEEL, 10)); } o.push(Rb(1, .16, .3, 0, 2.3, 0, STEELD, .04)); return o; });
ekind('ferris', 'Vòng đu quay', 'khổng lồ', 1.5, 3.5, () => { const o = [Rb(2, .1, 1, 0, .05, 0, P.podium, .06), Tor(1.4, .05, 0, 1.95, .16, P.pink, 0, 24), Tor(1.4, .05, 0, 1.95, -.16, P.pink, 0, 24), Cyl(.14, .5, 0, 1.95, 0, P.yellow, 12, HP)]; for (let k = 0; k < 5; k++) o.push(Rb(2.8, .03, .03, 0, 1.95, 0, P.white, .01, 0, 0, k * Math.PI / 5)); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; o.push(Rb(.24, .22, .24, Math.cos(a) * 1.4, 1.87 + Math.sin(a) * 1.4, 0, ['#e6b237', '#459e9b', '#e88f41'][k % 3], .05)); } for (const s of [1, -1]) for (const z of [.34, -.34]) o.push(Rb(.07, 2.05, .07, s * .42, 1, z, P.deep, .02, 0, 0, s * .42)); return o; });
ekind('stadium', 'Sân vận động', 'khổng lồ', 3, 1.3, () => { const o = [], ring = (r, rb, h, y, c) => { const g = new THREE.CylinderGeometry(r, rb, h, 24, 1, true); o.push(part(g, c, [0, y, 0], [0, 0, 0], [1, 1, .78])); const g2 = g.clone(); g2.scale(-1, 1, 1); o.push(part(g2, c, [0, y, 0], [0, 0, 0], [.995, 1, .775])); g.dispose(); g2.dispose(); }; ring(3, 2.8, 1.2, .6, P.white); ring(2.95, 1.85, 1, .7, '#e36338'); o.push(part(DISC, '#869f63', [0, .2, 0], [-HP, 0, 0], [2.1, 1.65, 1]), part(DISC, P.podium, [0, .02, 0], [-HP, 0, 0], [2.8, 2.18, 1]), Rb(1.8, .02, .04, 0, .23, 0, P.white, .01, HP), Rb(2.4, .02, .04, 0, .23, .85, P.white, .01), Rb(2.4, .02, .04, 0, .23, -.85, P.white, .01)); for (let k = 0; k < 4; k++) { const a = k * HP + .78; o.push(Cyl(.05, 1.7, Math.cos(a) * 2.8, .85, Math.sin(a) * 2.2, STEEL, 6), Rb(.4, .24, .08, Math.cos(a) * 2.8, 1.75, Math.sin(a) * 2.2, P.glow, .02, -a + HP)); } return o; });
ekind('block', 'Cả khu phố', 'nhà', 1.75, 1.5, () => [Rb(3, .1, 2.6, 0, .05, 0, P.lot, .15), MiniC('houseA', -.95, .08, -.65, .36), MiniC('houseB', 0, .08, -.7, .36), MiniC('dorm', .95, .08, -.65, .36), MiniC('shop', -.95, .08, .6, .36), MiniC('office', .1, .08, .6, .3), MiniC('cafe', 1, .08, .65, .34), ...[-.5, .5].map(x => MiniC('tree', x, .08, 0, .4))]);
ekind('cargo', 'Tàu container', 'tàu thuỷ', 2.5, 1.5, () => { const o = [Rb(4.4, .5, .95, -.1, .28, 0, P.pink, .12), Rb(4.42, .12, .97, -.1, .5, 0, P.white, .06), ConX(.44, .8, 2.45, .32, 0, P.pink, 1, 4), Rb(.5, .8, .8, -1.9, .95, 0, P.white, .06), Rb(.52, .13, .7, -1.88, 1.18, 0, P.glass, .03), Cyl(.12, .35, -2.1, 1.5, 0, P.orange, 10)]; const c = ['#459e9b', '#e6b237', '#e36338', '#55aac6', '#869f63']; for (let x = 0; x < 5; x++) for (let z = 0; z < 3; z++) for (let y = 0; y < 1 + (x * 5 + z * 3) % 3; y++) o.push(Rb(.58, .22, .27, -1.25 + x * .64, .66 + y * .23, -.29 + z * .29, c[(x + z * 2 + y) % 5], .02)); return o; });

// 4: the space port
ekind('dish', 'Ăng ten vũ trụ', 'vũ trụ', .85, 1.7, () => { const g = new THREE.SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, .95), g2 = g.clone(); g2.scale(.96, .96, -.96); const o = [Rb(1, .16, 1, 0, .08, 0, P.podium, .05), Cyl(.12, .8, 0, .5, 0, STEEL, 8, 0, 0, .26), part(g, HULL, [.59, 1.49, 0], [0, 0, 2.3], [.8, .8, .8]), part(g2, '#c4ccca', [.59, 1.49, 0], [0, 0, 2.3], [.8, .8, .8]), Cyl(.02, .7, .26, 1.18, 0, P.dark, 6, 0, -.84), Ball(.07, .07, .07, .52, 1.42, 0, P.red)]; g.dispose(); g2.dispose(); return o; });
ekind('shuttle', 'Tàu con thoi', 'tàu vũ trụ', 1.1, .95, () => [CylX(.24, 1.5, 0, .42, 0, P.white, 12), Ball(.42, .24, .24, .75, .42, 0, P.white), Rb(1.9, .1, .46, -.02, .22, 0, P.tire, .05), Rb(.16, .1, .3, .95, .54, 0, P.glass, .03), ...Wings([[.35, .2], [-.55, .85], [-.95, .85], [-.95, .2]], .06, .26, HULL), Fin([[-.4, .6], [-.8, 1.08], [-1.02, 1.08], [-.92, .6]], .06, 0, P.white), ...[[.56, 0], [.36, .13], [.36, -.13]].map(([y, z]) => part(coneGeo(8), P.dark, [-.86, y, z], [0, 0, -HP], [.11, .26, .11])), Rb(.5, .02, .3, -.1, .665, 0, P.pink, .01)]);
ekind('rocket', 'Tên lửa', 'tàu vũ trụ', 1.15, 5.9, () => { const o = [Rb(2, .24, 2, 0, .12, 0, P.podium, .08), Cyl(.38, 3.4, 0, 2.3, 0, P.white, 14), Cyl(.385, .5, 0, 1.5, 0, P.pink, 14), Cyl(.385, .2, 0, 3.4, 0, P.ink, 14), Cyl(.3, .7, 0, 4.3, 0, P.white, 14, 0, 0, .38), Co(.3, .9, 0, 5.05, 0, P.pink, 14), Cyl(.02, .4, 0, 5.6, 0, P.dark, 6), Cyl(.26, .3, 0, .45, 0, P.dark, 12, 0, 0, .36)]; for (const z of [.55, -.55]) o.push(Cyl(.19, 2.2, 0, 1.6, z, HULL, 10), Co(.19, .45, 0, 2.92, z, P.orange, 10), Cyl(.12, .2, 0, .42, z, P.dark, 8, 0, 0, .18)); for (let k = 0; k < 9; k++) o.push(Rb(.34, .05, .34, -.8, .4 + k * .48, 0, P.red, .01)); for (const [x, z] of [[-.95, .15], [-.65, .15], [-.95, -.15], [-.65, -.15]]) o.push(Rb(.05, 4.1, .05, x, 2.3, z, P.red, .01)); o.push(Rb(.5, .08, .16, -.45, 3.2, 0, P.red, .02)); return o; });
ekind('ufo', 'Đĩa bay', 'tàu vũ trụ', 1, .8, () => { const o = [Sp(1, .2, 1, 0, .34, 0, STEEL), Cyl(.75, .1, 0, .48, 0, HULL, 16, 0, 0, .95), Dome(.42, .4, 0, .5, 0, '#8fd0c6'), Ball(.12, .16, .12, 0, .62, 0, '#95af71'), Cyl(.4, .1, 0, .15, 0, P.yellow, 14, 0, 0, .3)]; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; o.push(Ball(.07, .07, .07, Math.cos(a) * .86, .4, Math.sin(a) * .86, k % 2 ? P.yellow : P.red)); } return o; });
ekind('pyramid', 'Kim tự tháp', 'khổng lồ', 2, 2.4, () => { const o = []; for (let k = 0; k < 8; k++) o.push(Rb(3.2 - k * .4, .3, 3.2 - k * .4, 0, .15 + k * .29, 0, k % 2 ? '#e4d2aa' : '#ebdab2', .03)); o.push(part(coneGeo(4), P.yellow, [0, 2.45, 0], [0, Math.PI / 4, 0], [.26, .3, .26]), Rb(.5, .5, .1, 0, .3, 1.6, P.dark, .03)); return o; });
ekind('carrier', 'Tàu sân bay', 'tàu thuỷ', 3.1, 1.5, () => { const o = [Rb(5.2, .5, 1.2, -.1, .27, 0, STEELD, .15), Wing([[2.9, .3], [2.4, .8], [-2.7, .85], [-2.8, -.7], [-.4, -1], [2.4, -.6], [2.9, -.3]], .12, .58, '#6b6f6d'), Rb(4.6, .012, .05, -.1, .65, .1, P.white, .001), Rb(3, .012, .05, -.9, .65, -.4, P.yellow, .001, .12), Rb(.7, .5, .26, .2, .9, .62, STEEL, .05), Rb(.72, .1, .28, .2, 1, .62, P.glass, .02), Cyl(.03, .6, .1, 1.4, .62, P.dark, 6), Tor(.12, .02, .1, 1.5, .62, P.white, 0, 10)]; [[-2.2, .45, .3], [-1.7, .5, .3], [-1.2, .5, .3], [1.5, -.2, 0], [.9, .45, 2.8]].forEach(([x, z, a]) => { const g = ek('jet').geo, p = part(g, '#ffffff', [x, .63, z], [0, a, 0], [.24, .24, .24]); p.setAttribute('color', g.attributes.color.clone()); o.push(p); }); return o; });

// 5: the alien fleet
ekind('fighter', 'Phi thuyền chiến đấu', 'tàu vũ trụ', .75, .5, () => [ConX(.16, 1.1, .3, .28, 0, P.white, 1, 8), CylX(.16, .5, -.48, .28, 0, STEEL, 8), Ball(.2, .1, .09, .1, .38, 0, P.glass), ...Wings([[.2, .1], [-.5, .72], [-.75, .72], [-.65, .1]], .05, .28, P.pink), ...[.72, -.72].map(z => CylX(.05, .75, -.35, .28, z, STEELD, 6)), ...[.12, -.12].map(z => CylX(.07, .1, -.76, .28, z, '#8fd0c6', 8))]);
ekind('ship', 'Tàu vũ trụ', 'tàu vũ trụ', 2.3, 1.4, () => [Rb(3, .42, .8, 0, .55, 0, HULL, .16), ConX(.42, 1.3, 2.05, .55, 0, HULL, 1, 6), Rb(1.6, .3, .5, -.4, .88, 0, STEEL, .08), Rb(.5, .3, .4, -.7, 1.16, 0, HULL, .06), Rb(.06, .1, .36, -.43, 1.2, 0, P.glass, .02), ...[.42, -.42].flatMap(z => [Rb(2.4, .07, .02, .1, .62, z * .97, P.pink, .01), Rb(2, .05, .02, 0, .48, z * .97, P.yellow, .01)]), ...[.85, -.85].flatMap(z => [CylX(.24, 1.9, -.85, .5, z, STEEL, 12), ConX(.24, .4, .3, .5, z, P.pink, 1, 12), CylX(.19, .1, -1.84, .5, z, '#8fd0c6', 12), Rb(.7, .08, .5, -.8, .5, z * .62, STEELD, .02)]), CylX(.26, .16, -1.55, .55, 0, '#8fd0c6', 12), Cyl(.02, .5, -.9, 1.45, 0, P.dark, 6)]);
ekind('station', 'Trạm vũ trụ', 'vũ trụ', 2.3, 1.7, () => { const o = [Tor(1.7, .2, 0, .8, 0, HULL, HP, 28), Cyl(.36, 1.3, 0, .8, 0, P.white, 12), Dome(.36, .3, 0, 1.45, 0, P.glass), Cyl(.2, .3, 0, .15, 0, STEELD, 10), Cyl(.39, .12, 0, 1.1, 0, P.pink, 12)]; for (let k = 0; k < 4; k++) { const a = k * HP; o.push(Rb(1.5, .12, .14, Math.cos(a) * .95, .8, Math.sin(a) * .95, STEEL, .03, -a), Rb(.5, .03, .9, Math.cos(a + .78) * 2, .8, Math.sin(a + .78) * 2, '#3f6d86', .01, -a - .78)); } for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; o.push(Ball(.06, .06, .06, Math.cos(a) * 1.9, .84, Math.sin(a) * 1.9, P.glow)); } return o; });
ekind('mother', 'Tàu mẹ', 'tàu vũ trụ', 3.3, 1.9, () => { const o = [Cyl(3, .3, 0, .75, 0, STEELD, 24, 0, 0, 3.25), Cyl(3.25, .16, 0, .52, 0, STEEL, 24, 0, 0, 2.6), Cyl(1.9, .36, 0, 1.05, 0, STEEL, 20, 0, 0, 2.5), Dome(1.1, .7, 0, 1.2, 0, '#8fd0c6', 16), Cyl(.9, .3, 0, .3, 0, P.yellow, 16, 0, 0, .6)]; for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; o.push(Rb(.9, .1, .16, Math.cos(a) * 2.45, .95, Math.sin(a) * 2.45, k % 4 ? HULL : P.pink, .02, -a), Ball(.09, .09, .09, Math.cos(a) * 3.12, .7, Math.sin(a) * 3.12, k % 2 ? P.yellow : P.red)); } return o; });
ekind('crystal', 'Tinh thể lạ', 'vũ trụ', .6, 1.6, () => [[0, 0, .28, 1.6, 0], [.26, .08, .18, 1, -.3], [-.24, .14, .17, .9, .32], [.05, -.26, .15, .7, .1]].flatMap(([x, z, r, h, tl], k) => [part(cyl(5), ['#459e9b', '#e88f41', '#8fd0c6', '#e6b237'][k], [x - tl * h * .35, h * .35, z], [0, k, tl], [r, h * .7, r]), part(coneGeo(5), P.white, [x - tl * h * .83, h * .83, z], [0, k, tl], [r, h * .3, r])]));
ekind('town', 'Cả thành phố', 'khổng lồ', 1.7, 1.2, () => { const o = [Rb(3, .16, 3, 0, .08, 0, '#a1a356', .2), Rb(2.9, .02, .16, 0, .17, 0, '#997d62', .01), Rb(.16, .02, 2.9, 0, .17, 0, '#997d62', .01), Bx(.3, .95, .3, 0, .63, 0, P.pink), Bx(.2, .18, .2, 0, 1.19, 0, P.pink)]; const wall = ['#ddeaee', P.white, '#f4e5d7', '#93bcca', '#f4dbd7'], hs = [.5, .2, .34, .18, .42, .24, .6]; for (let k = 0; k < 25; k++) { const gx = k % 5 - 2, gz = (k / 5 | 0) - 2; if (!gx && !gz) continue; const x = gx * .54 + (gx ? Math.sign(gx) * .06 : .28), z = gz * .54 + (gz ? Math.sign(gz) * .06 : .28), h = hs[(k * 3) % 7]; o.push(Bx(.26, h, .24, x, .16 + h / 2, z, wall[k % 5]), h < .3 ? Gb(.32, .12, .3, x, .16 + h, z, ROOFS[k % 6]) : Bx(.28, .03, .26, x, .17 + h, z, P.white), Bx(.27, .05, .25, x, .16 + h * .55, z, P.glass)); } return o; });
ekind('mount', 'Ngọn núi', 'thiên nhiên', 2.1, 3, () => [part(coneGeo(7), '#9aa5a9', [0, 1.4, 0], [0, 0, 0], [2.1, 2.8, 2.1]), part(coneGeo(7), P.white, [0, 2.42, 0], [0, 0, 0], [.62, .84, .62]), part(coneGeo(6), '#889498', [1.1, .7, .6], [0, 1, 0], [1, 1.4, 1]), part(coneGeo(6), '#7f8b8f', [-1, .85, -.5], [0, 2, 0], [1.1, 1.7, 1.1]), Co(.2, .6, .4, .5, 1.75, P.leafD, 6), Co(.2, .6, -.6, .4, 1.7, P.leaf, 6)]);

// 6: the asteroid belt
ekind('asteroid', 'Tiểu hành tinh', 'vũ trụ', 1, 1.7, () => [Sp(.95, .78, .85, 0, .85, 0, '#a58c72', true), Sp(.5, .45, .5, .5, 1.1, .3, '#957153', true), Sp(.45, .4, .5, -.55, .6, -.3, '#8f7a63', true), ...[[.2, 1.55, .25], [-.5, 1.2, .5], [.65, .75, -.5]].map(([x, y, z]) => Ball(.16, .1, .16, x, y, z, '#705c48'))]);
ekind('moonbase', 'Căn cứ Mặt Trăng', 'vũ trụ', 1.4, 1.1, () => [Cyl(1.35, .08, 0, .04, 0, '#c2bcad', 16), Dome(.72, .72, 0, .08, 0, P.glass), Tor(.72, .05, 0, .12, 0, P.pink), Dome(.4, .4, .92, .08, .35, HULL), Dome(.34, .34, -.85, .08, .5, HULL), CylX(.12, .5, .6, .2, .22, STEEL, 8), Rb(.7, .03, .4, -.6, .42, -.75, '#3f6d86', .01, 0, .5), Rb(.05, .4, .05, -.6, .24, -.75, P.dark, .01), Cyl(.02, .8, .5, .5, -.8, P.dark, 6), Rb(.3, .18, .02, .66, .8, -.8, P.pink, .01)]);
ekind('volcano', 'Núi lửa', 'thiên nhiên', 2.3, 2.2, () => [Cyl(.75, 1.9, 0, .95, 0, '#7a5a3a', 10, 0, 0, 2.3), Cyl(.6, .06, 0, 1.9, 0, P.orange, 10), Tor(.7, .12, 0, 1.9, 0, '#5c4028', HP, 10), Ball(.35, .3, .35, .1, 2.15, 0, '#e36338')]);
ekind('isle', 'Đảo bay', 'thiên nhiên', 2.2, 2.6, () => [Cyl(2.1, .3, 0, 1.35, 0, P.leaf, 12, 0, 0, 1.9), part(coneGeo(9), '#957153', [0, .62, 0], [Math.PI, 0, 0], [1.9, 1.24, 1.9]), part(coneGeo(6), '#9aa5a9', [-.7, 2, -.5], [0, 0, 0], [.75, 1.2, .75]), MiniC('houseA', .8, 1.5, .5, .32, .5), MiniC('tree', .1, 1.5, 1.1, .7), MiniC('tree', 1.3, 1.5, -.5, .8), MiniC('pine', -.9, 1.5, .9, .7), part(DISC, '#92bcca', [.3, 1.51, -.5], [-HP, 0, 0], [.5, .4, 1])]);

// 7: the solar system
const planet = (r, base, spots) => [Orb(r, 0, r + .1, 0, base), ...spots.map(([a, b, k, c, fl = .5]) => { const x = Math.cos(b) * Math.cos(a), y = Math.sin(b), z = Math.cos(b) * Math.sin(a); return Ball(r * k, r * k * fl, r * k, x * r * (1 - k * .62), r + .1 + y * r * (1 - k * .62), z * r * (1 - k * .62), c); })];
const belts = (r, list) => list.map(([y, h, c]) => { const w = Math.sqrt(Math.max(.01, 1 - y * y)) * r * 1.015; return Cyl(w, h * r, 0, r + .1 + y * r, 0, c, 20); });
ekind('moon', 'Mặt Trăng', 'hành tinh', .6, 1.3, () => planet(.6, '#d1cab9', [[0, .5, .4, '#ae9780', 1], [2, .1, .35, '#b9b2a2', 1], [4, .6, .3, '#ae9780', 1], [5, -.3, .4, '#b9b2a2', 1]]));
ekind('comet', 'Sao chổi', 'hành tinh', .75, .9, () => [Orb(.38, .5, .45, 0, '#a8ceda'), ConX(.36, 1.5, -.5, .45, 0, '#ddeaee', -1, 10), ConX(.2, 1.1, -.35, .62, .16, P.white, -1, 8)]);
ekind('mars', 'Sao Hoả', 'hành tinh', 1.1, 2.3, () => planet(1.1, '#b8431a', [[.4, .5, .45, '#7a2f10', 1], [2.4, .1, .5, '#e07a45', 1], [4.4, .3, .4, '#7a2f10', 1], [0, 1.5, .35, P.white, 1]]));
ekind('earth', 'Trái Đất', 'hành tinh', 1.6, 3.3, () => planet(1.6, '#4f97b5', [[.3, .45, .5, P.leaf, 1], [1, -.1, .42, P.leafD, 1], [2.5, .35, .52, P.leaf2, 1], [3.7, -.2, .45, P.leaf, 1], [5, .3, .5, P.leafD, 1], [0, 1.55, .42, P.white, 1], [1.6, .75, .3, P.white, 1], [4.3, .8, .3, P.white, 1]]));
ekind('saturn', 'Sao Thổ', 'hành tinh', 2.5, 3.2, () => { const o = [Orb(1.5, 0, 1.6, 0, '#e4c27e'), ...belts(1.5, [[.35, .14, '#d5a052'], [-.1, .16, '#f0d6a0'], [-.5, .12, '#d5a052']])]; [[2.1, .2, '#e6d5a8'], [2.5, .14, '#c28653']].forEach(([R, w, c]) => { const g = new THREE.TorusGeometry(R, w, 4, LITE ? 20 : 36); o.push(part(g, c, [0, 1.6, 0], [HP + .35, 0, 0], [1, 1, .25])); g.dispose(); }); return o; });
ekind('jupiter', 'Sao Mộc', 'hành tinh', 2.9, 5.9, () => [Orb(2.9, 0, 3, 0, '#e4b27a'), ...belts(2.9, [[.6, .14, '#c28653'], [.25, .16, '#f3dcb8'], [-.12, .16, '#a8643a'], [-.5, .14, '#c28653']]), ...planet(2.9, '#e4b27a', [[.9, .2, .3, '#b8431a', .6]]).slice(1)]);
ekind('sun', 'Mặt Trời', 'hành tinh', 3.2, 6.2, () => { const o = [Orb(2.7, 0, 3.1, 0, '#ffb000')]; for (let k = 0; k < 14; k++) { const a = k * Math.PI / 7; const p = part(coneGeo(5), k % 2 ? '#e88f41' : '#ffd36b', [Math.cos(a) * 3, 3.1 + Math.sin(a) * 3, 0], [0, 0, a - HP], [.5, .9, .5]); o.push(p); } return o; });

// 8: the galaxies
const spiral = (R, c1, c2) => { const o = [Ball(R * .28, R * .2, R * .28, 0, .7, 0, '#ffe7ae')]; for (let arm = 0; arm < 3; arm++) for (let k = 0; k < 11; k++) { const t = k / 10, a = arm * Math.PI * 2 / 3 + t * 3.6, r = R * (.22 + t * .74), q = R * (.13 - t * .075); o.push(Ball(q, q * .6, q, Math.cos(a) * r, .7, Math.sin(a) * r, k % 3 ? c1 : c2)); } return o; };
ekind('star', 'Ngôi sao', 'thiên hà', .5, 1.1, () => { const o = [Orb(.34, 0, .55, 0, '#ffd36b')]; [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(([x, y, z]) => o.push(part(coneGeo(4), P.white, [x * .4, .55 + y * .4, z * .4], [z * HP, 0, y ? (y > 0 ? 0 : Math.PI) : -x * HP], [.12, .34, .12]))); return o; });
ekind('galaxy', 'Thiên hà', 'thiên hà', 2.1, 1.2, () => spiral(2.2, '#8fd0c6', '#f8f1e2'));
ekind('galaxy2', 'Thiên hà đỏ', 'thiên hà', 3, 1.4, () => spiral(3.1, '#e88f41', '#ffd36b'));
ekind('hole', 'Lỗ đen', 'thiên hà', 1.6, 2, () => [Orb(.75, 0, 1, 0, '#140c08'), ...[[1.05, .1, '#ffd36b'], [1.35, .09, '#e88f41'], [1.6, .06, '#b8431a']].map(([R, t, c]) => Tor(R, t, 0, 1, 0, c, HP + .3, 32)), Tor(.84, .05, 0, 1, 0, '#ffe7ae', 0, 28)]);
ekind('nebula', 'Tinh vân', 'thiên hà', 1.3, 1.6, () => [[0, .8, 0, .7, '#c9688a'], [.6, .7, .3, .5, '#8a6fb0'], [-.6, .75, -.2, .52, '#e88f41'], [.1, 1.15, -.4, .45, '#e8a0b0'], [-.2, .6, .6, .45, '#6c9fb0']].flatMap(([x, y, z, r, c]) => [Sp(r, r * .75, r, x, y, z, c)]).concat([[.5, 1.3, .3], [-.5, 1.2, .3], [.2, .9, .8]].map(([x, y, z]) => Ball(.06, .06, .06, x, y, z, P.white))));

/* ---------------- the places ----------------
   what: [kind, how many, scale, how it moves]. 'roll' drives about on the ground and steers round things, 'fly' hovers and cruises.
   Sizes run from a mouthful for a ball that has just arrived (radius 1.8) to what only a ball about to leave can take (3.6) */
const EV_AT = [
  {name: 'Thành phố', sky: '#f0d6a0', land: '#ffffff'},
  {name: 'Căn cứ không quân', say: 'Có xe tăng, máy bay và đại bác Gustav', sky: '#f0cf9a', land: '#f7ecd8', plate: '#b9ad84', deco: 'base', what: [['crate', 40, 1], ['pine', 26, 1.1], ['tree', 22, 1.2], ['armyTent', 24, 1], ['armyTruck', 18, 1, 'roll'], ['tank', 26, 1, 'roll'], ['heli', 9, 1, 'fly'], ['jet', 14, 1], ['ctower', 5, 1], ['flats', 16, 1], ['hangar', 7, 1], ['airliner', 7, 1], ['gustav', 4, 1]]},
  {name: 'Siêu đô thị', say: 'Có nhà chọc trời, sân vận động, cả khu phố', sky: '#f3c48c', land: '#efdcc2', plate: '#a39a8a', deco: 'streets', what: [['flats', 34, .32], ['office', 26, .3], ['tank', 14, .6, 'roll'], ['airliner', 12, .34, 'fly'], ['sky1', 24, 1], ['sky2', 16, 1], ['block', 32, 1], ['twin', 9, 1], ['ferris', 7, 1], ['gustav', 7, .5], ['cargo', 7, 1], ['stadium', 5, 1]]},
  {name: 'Sân bay vũ trụ', say: 'Có tên lửa, tàu con thoi, tàu sân bay', sky: '#e9a873', land: '#e8b98f', plate: '#c59a66', deco: 'pads', what: [['sky1', 22, .42], ['block', 18, .3], ['gustav', 10, .2], ['airliner', 12, .2, 'fly'], ['dish', 18, 1], ['shuttle', 16, 1], ['ufo', 10, .8, 'fly'], ['rocket', 14, 1], ['pyramid', 8, 1], ['cargo', 7, .7], ['stadium', 5, .55], ['carrier', 6, 1]]},
  {name: 'Hạm đội ngoài hành tinh', say: 'Có phi thuyền, trạm vũ trụ, cả thành phố', sky: '#b98a9c', land: '#a08aa8', plate: '#7d6b80', deco: 'rings', what: [['crystal', 34, .8], ['rocket', 16, .4], ['shuttle', 12, .5, 'fly'], ['fighter', 24, 1, 'fly'], ['ufo', 16, 1.1, 'fly'], ['town', 12, .9], ['mount', 10, 1], ['ship', 11, 1, 'fly'], ['station', 6, 1], ['mother', 5, 1, 'fly']]},
  {name: 'Vành đai tiểu hành tinh', say: 'Có thiên thạch, căn cứ Mặt Trăng, đảo bay', sky: '#5d4a63', land: '#756a80', plate: '#8c8478', deco: 'craters', what: [['asteroid', 34, .45], ['crystal', 20, .9], ['fighter', 16, .6, 'fly'], ['ship', 14, .38, 'fly'], ['asteroid', 22, 1.1], ['moonbase', 14, 1], ['mother', 8, .5, 'fly'], ['station', 7, .8], ['volcano', 8, 1], ['isle', 8, 1.2]]},
  {name: 'Hệ Mặt Trời', say: 'Có Trái Đất, Sao Thổ, cả Mặt Trời', sky: '#33283f', land: '#4e4560', plate: '#453a52', deco: 'orbits', what: [['asteroid', 34, .4], ['comet', 18, .9, 'fly'], ['moon', 26, 1], ['ship', 12, .4, 'fly'], ['mars', 16, 1], ['earth', 10, 1], ['saturn', 8, 1], ['jupiter', 5, 1], ['sun', 3, 1]]},
  {name: 'Biển thiên hà', say: 'Có lỗ đen, tinh vân và cả thiên hà', sky: '#1f1a30', land: '#3a3450', plate: '#2c2540', deco: 'stars', what: [['star', 48, .9], ['earth', 12, .35], ['saturn', 12, .35], ['sun', 14, .3], ['nebula', 18, 1], ['hole', 12, 1], ['galaxy', 14, 1], ['galaxy2', 8, 1]]}
];
// past the last one the two space ones take turns, for ever: universe 2, 3, ...
const evAt = n => { if (n < EV_AT.length) return EV_AT[n]; const k = n - EV_AT.length, a = EV_AT[EV_AT.length - 2 + k % 2]; return {...a, name: `Vũ trụ ${k + 2}`}; };

// the ground of a new place: a slab like the city's, with something drawn on it
function everPlate(n) {
  const a = evAt(n), parts = [], y = .012, F = (x, z, w, d, c, ang = 0, up = 0) => parts.push(flat(x, z, w, d, y + up, c, ang));
  parts.push(flat(0, 0, L - .4, L - .4, 0, a.plate));
  const W = '#f8f1e2', ringAt = (x, z, r0, r1, c) => { const g = new THREE.RingGeometry(r0, r1, 40); parts.push(part(g, c, [x, y, z], [-HP, 0, 0], [1, 1, 1])); g.dispose(); };
  if (a.deco === 'base') { for (const s of [-1, 1]) { F(s * 42, 0, 9, 104, '#7f7768'); for (let z = -48; z <= 48; z += 6) F(s * 42, z, .5, 3, W, 0, .012); for (const e of [-1, 1]) for (let q = -3; q <= 3; q++) F(s * 42 + q * 1.1, e * 49.5, .6, 3, W, 0, .012); F(0, s * 40, 72, 5, '#8c8372'); for (let x = -33; x <= 33; x += 6) F(x, s * 40, 3, .3, P.yellow, 0, .012); F(0, s * 52, 116, .16, '#5c4a3a', 0, .02); F(0, s * 53.2, 116, .16, '#5c4a3a', 0, .02); for (let x = -57; x <= 57; x += 1.6) F(x, s * 52.6, .5, 2, '#805a38', 0, .01); } for (const [x, z] of [[-30, -30], [30, 30], [-30, 30], [30, -30]]) { parts.push(disc(x, z, 2.6, 2.6, y, '#8c8372')); ringAt(x, z, 2.1, 2.35, W); F(x - .7, z, .35, 2, W, 0, .012); F(x + .7, z, .35, 2, W, 0, .012); F(x, z, 1.4, .35, W, 0, .012); } }
  else if (a.deco === 'streets') for (let k = -55; k <= 55; k += 11) { F(k, 0, 2.4, L - .4, '#7d6f60'); F(0, k, L - .4, 2.4, '#7d6f60', 0, .004); for (let q = -57; q <= 57; q += 3) { F(k, q, .14, 1.3, W, 0, .014); F(q, k, 1.3, .14, W, 0, .014); } }
  else if (a.deco === 'pads') { for (const [x, z] of [[-42, -42], [42, 42], [-42, 42], [42, -42], [0, 44], [0, -44], [44, 0], [-44, 0]]) { parts.push(disc(x, z, 7, 7, y, '#a97c4f')); ringAt(x, z, 5.6, 6.1, W); ringAt(x, z, 2.6, 2.9, P.pink); } }
  else if (a.deco === 'rings') for (let r = 8; r < 58; r += 7) ringAt(0, 0, r, r + .35, r % 2 ? '#8fd0c6' : '#a58fb0');
  else if (a.deco === 'craters') for (let k = 0; k < 46; k++) { const x = rnd(-54, 54), z = rnd(-54, 54), r = rnd(.8, 4); parts.push(part(DISC, '#a39b8d', [x, y + k * .0004, z], [-HP, 0, 0], [r * 1.18, r * 1.18, 1]), part(DISC, '#777063', [x, y + .012 + k * .0004, z], [-HP, 0, 0], [r, r, 1])); }
  else if (a.deco === 'orbits') { for (let r = 12; r < 59; r += 9) ringAt(0, 0, r, r + .22, '#7a6a90'); for (let k = 0; k < 160; k++) F(rnd(-58, 58), rnd(-58, 58), .22, .22, k % 3 ? W : P.yellow, .78); }
  else if (a.deco === 'stars') for (let k = 0; k < 420; k++) { const q = rnd(.12, .36); F(rnd(-58, 58), rnd(-58, 58), q, q, k % 4 ? W : k % 8 ? '#8fd0c6' : '#ffb000', .78); }
  const g = new THREE.Group(), top = new THREE.Mesh(merge(parts), MAT), slab = new THREE.Mesh(rboxGeo(L + .8, 2.4, L + .8, 1.2).clone(), MAT);
  { const ge = slab.geometry, c = lin(a.plate).multiplyScalar(.72), col = new Float32Array(ge.attributes.position.count * 3); for (let k = 0; k < col.length; k += 3) { col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b; } ge.setAttribute('color', new THREE.BufferAttribute(col, 3)); ge.computeVertexNormals(); }
  top.receiveShadow = slab.receiveShadow = !LITE; slab.position.y = -1.22; g.add(top, slab); g.position.y = -.05; world.add(g); return {g, k: 1};
}
const everDropPlate = p => { world.remove(p.g); p.g.children.forEach(m => m.geometry.dispose()); };

// everything back to the city as it was (every new city starts here, whatever the mode)
function everReset() {
  $('#sz').classList.remove('long'); EV.n = 0; EV.t = 1; EV.wait = []; EV.melt = []; EV.meltIm = []; EV.plates.forEach(everDropPlate); EV.plates = []; EV.first.clear(); UNIT = 1; EDGE = H;
  if (EV.tint) { EV.tint.forEach(t => t.color.copy(t.base)); SCENERY.scale.setScalar(1); SCENERY.position.y = LAND_Y; everSky(EV_AT[0], EV_AT[0], 1); if (!LITE) { camera.near = .3; camera.updateProjectionMatrix(); } }
}
function everStart() { MS.deal = []; MS.list = []; EV.saveT = 0; EV.best = store.get('everBest', 0); }

/* ---------------- opening the next place ---------------- */
const everM = () => B.rT * M_PER_R * UNIT;            // your size in metres, as shown
const _ca = new THREE.Color(), _cb = new THREE.Color();
function everSky(a, b, t) {   // the sky and the land around fade from one place's colours to the next
  SKY.copy(_ca.set(a.sky).lerp(_cb.set(b.sky), t)); scene.fog.color.copy(SKY).convertSRGBToLinear();
  if (EV.tint) { _ca.copy(lin(a.land)).lerp(_cb.copy(lin(b.land)), t); EV.tint.forEach(m => m.color.copy(m.base).multiply(_ca)); }
}
// the countryside shares its material with everything else: give it its own, the first time, so it can be tinted
function everTintInit() {
  if (EV.tint) return; const seen = new Map();
  SCENERY.children.forEach(m => { let c = seen.get(m.material); if (!c) { c = m.material.clone(); c.onBeforeCompile = m.material.onBeforeCompile; seen.set(m.material, c); } m.material = c; });
  EV.tint = [...seen.values()].map(m => ({color: m.color, base: m.color.clone()}));
}
// everything f times smaller, in one frame: on screen nothing changes
function everShrink(f) {
  const q = 1 / f;
  city.pops.forEach(o => { o.sc = o.sc0; }); city.pops = []; floaters.clear(); wobbles.length = 0; THESEUS.length = 0; everMelt(1);
  city.debris = city.debris.filter(d => { if (d.dead || d.s * q < EV_DROP) { world.remove(d.m); return false; } d.s *= q; d.h *= q; for (const v of ['vx', 'vz', 'vy']) d[v] *= q; d.m.position.multiplyScalar(q); d.m.scale.multiplyScalar(q); return true; });
  EV.wait.forEach(o => { o.alive = true; }); EV.wait = [];
  const keep = new Set(), used = new Set(), melt = new Set();
  for (const o of city.objs) {
    o.x *= q; o.z *= q; o.sc *= q; o.s *= q; o.y = 0; o.tilt = 0; const m = o.mov; if (o.s < EV_DROP) { if (o.alive && !m) { o.alive = false; o.sc0 = o.sc; EV.melt.push(o); melt.add(o.im); setInst(o); } else { o.alive = false; hideInst(o); } continue; }
    if (m) { if (m.t === 'walk') { m.x0 *= q; m.z0 *= q; m.w *= q; m.d *= q; } else if (m.t === 'drive') m.k = (m.k || 1) * q; else { m.sp *= q; m.y *= q; } }
    keep.add(o); used.add(o.im); if (o.alive) setInst(o);
  }
  city.meshes = city.meshes.filter(im => { if (used.has(im) || melt.has(im)) return true; world.remove(im); im.dispose(); return false; }); EV.meltIm = [...melt].filter(im => !used.has(im));
  city.chunks = city.chunks.filter(c => used.has(c.im) || melt.has(c.im)); city.chunks.forEach(c => { c.h *= q; c.sphere.center.multiplyScalar(q); c.sphere.radius *= q; });
  city.objs = city.objs.filter(o => keep.has(o)); city.gone = city.gone.filter(o => keep.has(o)); city.movers = city.movers.filter(o => keep.has(o)); city.cars = city.cars.filter(o => keep.has(o)); city.landmarks = city.landmarks.filter(o => keep.has(o));
  city.hash.clear(); city.objs.forEach(o => { if (!o.mov) hashAdd(o); });
  if (city.ground) city.ground.scale.multiplyScalar(q);
  for (const p of EV.plates) { p.k *= q; p.g.scale.multiplyScalar(q); p.g.position.y *= q; }
  for (const e of [B, ...rivals]) {
    for (const v of ['x', 'z', 'vx', 'vz', 'r', 'rT']) e[v] *= q; if (e.r0) e.r0 *= q; if (e.biggest) e.biggest.s *= q; e.goal = null; e.think = 0;
    const busy = new Map(e.tweens.map(tw => [tw.m, tw])); e.tweens.forEach(tw => { tw.from.multiplyScalar(q); tw.to.multiplyScalar(q); tw.sc *= q; });
    e.rollG.children.forEach(m => { if (m === e.core) return; m.position.multiplyScalar(q); m.scale.multiplyScalar(q); });
    e.items.forEach(it => { it.s *= q; it.h *= q; });
  }
  G.camD *= q; if (G.prevR) G.prevR *= q; G.pGrow *= q; seek.x *= q; seek.z *= q; G.seek = null; UNIT *= f;
}
// what became a speck shrinks away over the first moments instead of blinking out
function everMelt(t) {
  if (!EV.melt.length) return;
  if (t < 1) { EV.melt.forEach(o => { o.sc = o.sc0 * (1 - t); setInst(o); }); return; }
  EV.melt.forEach(hideInst); EV.melt = []; const gone = new Set(EV.meltIm); EV.meltIm = [];
  gone.forEach(im => { world.remove(im); im.dispose(); }); city.meshes = city.meshes.filter(im => !gone.has(im)); city.chunks = city.chunks.filter(c => !gone.has(c.im));
}
function everOpen() {
  everTintInit(); everShrink(EV_F); EV.n++; EV.t = 0; EDGE = H / EV_F; B.tier = TIERS.length - 1;
  const a = evAt(EV.n);
  EV.plates.push(everPlate(EV.n)); everFill(a);
  // a place you left long ago is now small enough to swallow whole
  if (city.ground && city.ground.scale.x < .03) { world.remove(city.ground); city.ground.children.forEach(m => m.geometry.dispose()); city.ground = null; everAdd('town', [[0, 0, rnd(0, 6)]], 1); }
  else if (!city.ground) { const p = EV.plates.find(p => p.k < .03); if (p) { everDropPlate(p); EV.plates.splice(EV.plates.indexOf(p), 1); everAdd('town', [[0, 0, rnd(0, 6)]], 1); } }
  everLand(0); everSave(); sfx.level(); sfx.whoosh(); buzz([30, 40, 30, 40, 60]); G.punch = .3; sparkleAt3D(2.4);
  toast('THẾ GIỚI RỘNG RA', `${a.name}. ${a.say}`, 'lvl');
}
// the land opens up: the edge, the new ground and the mountains move outwards together, and new things pop up as it passes them
function everLand(t) {
  const k = 1 / EV_F + (1 - 1 / EV_F) * easeIO(Math.min(1, t)), p = EV.plates[EV.plates.length - 1];
  EDGE = H * k; p.g.scale.setScalar(k); SCENERY.scale.setScalar(k); SCENERY.position.y = LAND_Y * k; everSky(evAt(EV.n - 1), evAt(EV.n), Math.min(1, t));
  everMelt(Math.min(1, t * 3));
  EV.wait = EV.wait.filter(o => { if (t < 1 && Math.max(Math.abs(o.x), Math.abs(o.z)) > EDGE - o.s) return true; comeBack(o); if (!o.mov) hashAdd(o); return false; });
}
// put one kind of thing on the map: at = [[x, z, ry], ...]
function everAdd(id, at, sc, how) {
  if (!at.length) return; const k = ek(id), im = new THREE.InstancedMesh(k.geo, MAT, at.length);
  im.castShadow = im.receiveShadow = !LITE; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  at.forEach(([x, z, ry], n) => {
    const v = sc * rnd(.93, 1.07), o = {k, im, n, x0: x, z0: z, x, z, ry, sc: v, s: k.s * v, alive: false, mov: null};
    if (how) o.mov = {t: how, a: -ry, sp: how === 'fly' ? rnd(1.2, 2.4) : rnd(.7, 1.3), y: how === 'fly' ? rnd(.5, 1.3) : 0, wt: rnd(1, 5), ph: rnd(0, 6)};
    hideInst(o); city.objs.push(o); if (o.mov) city.movers.push(o); EV.wait.push(o);
  });
  world.add(im); city.meshes.push(im);
}
function everFill(a) {
  const inner = H / EV_F, took = [], list = a.what.map(([id, n, sc, how]) => ({id, n: Math.max(2, Math.round(n * (LITE ? 1.1 : 1.5) * Math.min(1, 1800 / (ek(id).geo.attributes.position.count / 3)))), sc, how, s: ek(id).s * sc})).sort((p, q) => q.s - p.s);
  for (const w of list) {   // the biggest first; nothing stands inside anything else, and a little room is left to roll between
    const at = [], lim = H - w.s - .6;
    for (let k = 0; k < w.n; k++) for (let t = 0; t < 30; t++) {
      const x = rnd(-lim, lim), z = rnd(-lim, lim); if (Math.max(Math.abs(x), Math.abs(z)) < inner + w.s + .4) continue;
      if (took.some(([a, b, s]) => Math.hypot(a - x, b - z) < s + w.s + .35)) continue;
      took.push([x, z, w.s]); at.push([x, z, w.id === 'gustav' ? pick([0, Math.PI]) : rnd(0, Math.PI * 2)]); break;
    }
    everAdd(w.id, at, w.sc, w.how);
  }
}
// tanks and trucks drive about, ships and planes cruise
function everMove(o, dt) {
  const m = o.mov, out = Math.max(Math.abs(o.x), Math.abs(o.z)) > EDGE - o.s - 1;
  m.wt -= dt; if (m.wt <= 0) { m.wt = rnd(2, 6); m.turn = rnd(-.5, .5); }
  if (out) { const want = Math.atan2(-o.z, -o.x); let d = (want - m.a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; m.a += Math.max(-1.6 * dt, Math.min(1.6 * dt, d)); } else m.a += (m.turn || 0) * dt;
  const nx = o.x + Math.cos(m.a) * m.sp * dt, nz = o.z + Math.sin(m.a) * m.sp * dt; let hit = false;
  if (m.t === 'roll') { const near = q => { if (hit || q === o || !q.alive || q.s < o.s * .4) return; const d = Math.hypot(q.x - nx, q.z - nz); if (d < (q.s + o.s) * .85 && d < Math.hypot(q.x - o.x, q.z - o.z)) hit = true; }; forNear(nx, nz, o.s + 3.4, near); if (!hit) for (const q of city.movers) if (q.mov.t === 'roll') near(q); }
  if (hit) m.a += dt * 1.8; else { const lim = EDGE - o.s * .6; o.x = Math.max(-lim, Math.min(lim, nx)); o.z = Math.max(-lim, Math.min(lim, nz)); }
  o.ry = -m.a; o.y = m.t === 'fly' ? m.y + Math.sin(G.clock * 1.5 + m.ph) * m.y * .15 : 0;
}
// somewhere to put a rival: the city's streets are only a corner of the map by now
function everSpot(away, minD) {
  let best = null, bd = -1; for (let k = 0; k < 40; k++) { const x = rnd(-EDGE + 3, EDGE - 3), z = rnd(-EDGE + 3, EDGE - 3), d = Math.min(...away.map(([a, b]) => Math.hypot(x - a, z - b))); if (d >= minD) return [x, z]; if (d > bd) { bd = d; best = [x, z]; } }
  return best;
}
// once a frame while playing
function everTick(dt) {
  if (EV.t < 1) { EV.t = Math.min(1, EV.t + dt / (CALM ? .4 : EV_GROW)); everLand(EV.t); if (EV.t >= 1) everPoint(); }
  else if (B.rT >= EV_TOP) everOpen();
  if (EV.n) B.rT = Math.max(EV_MIN, B.rT);
  EV.saveT += dt; if (EV.saveT > 5) { EV.saveT = 0; everSave(); }
}
function everPoint() {   // point at the nearest of the new things you can already eat
  let best = null, bd = 1e9; for (const o of city.objs) { if (!o.alive || o.s > B.rT * EAT || o.s < B.rT * .3 || !EK[o.k.id]) continue; const d = Math.hypot(o.x - B.x, o.z - B.z); if (d < bd) { bd = d; best = o; } }
  G.seek = best && bd > B.r * 2 + 2 ? {o: best, until: G.clock + 7} : null;
}
const everFirst = label => !EV.first.has(label) && !!EV.first.add(label);   // the big moment only comes the first time

/* ---------------- sizes, HUD, the end ---------------- */
function everFmt(m) {
  const f = (v, u) => v.toLocaleString('vi-VN', {maximumFractionDigits: v < 100 ? 1 : 0}) + ' ' + u, LY = 9.46e15;
  if (m < 1e3) return f(m, 'm'); if (m < 1e6) return f(m / 1e3, 'km'); if (m < 1e9) return f(m / 1e6, 'nghìn km'); if (m < 1e12) return f(m / 1e9, 'triệu km'); if (m < LY) return f(m / 1e12, 'tỉ km');
  const y = m / LY; if (y < 1e3) return f(y, 'năm ánh sáng'); if (y < 1e6) return f(y / 1e3, 'nghìn năm ánh sáng'); if (y < 1e9) return f(y / 1e6, 'triệu năm ánh sáng'); if (y < 1e12) return f(y / 1e9, 'tỉ năm ánh sáng');
  return `10^${Math.floor(Math.log10(y))} năm ánh sáng`;
}
function everSave() { const m = everM(); if (EVER && m > store.get('everBest', 0)) store.set('everBest', Math.round(m * 10) / 10); }
function everHud() {
  const t = infT(), key = Math.floor(t) + '|' + B.rT.toFixed(3) + '|' + EV.n + '|' + B.tier; if (key === hudKey) return; hudKey = key;
  $('#tmTxt').textContent = infFmt(t); $('#tmRing').setAttribute('stroke-dashoffset', (88 * (1 - (t % 60) / 60)).toFixed(1)); $('#tm').classList.remove('hurry');
  { const w = $('#tmW'); w.hidden = PH; w.textContent = 'Vùng ' + (EV.n + 1); }
  const sz = fmtM(B.rT); $('#szTxt').textContent = sz; $('#sz').classList.remove('low'); $('#sz').classList.toggle('long', sz.length > 7);   // (a phone: a long size takes the bar's room)
  $('#tierTxt').textContent = !EV.n && TIERS[B.tier + 1] && TIERS[B.tier + 1][0] < EV_TOP ? `${TIERS[B.tier][1]} → ${TIERS[B.tier + 1][2].split(',')[0]}` : `${evAt(EV.n).name} → ${evAt(EV.n + 1).name}`;
  const lo = EV.n ? EV_TOP / EV_F : R0; $('#szBar').style.width = Math.max(0, Math.min(100, (B.rT - lo) / (EV_TOP - lo) * 100)).toFixed(1) + '%';   // full: the world opens up
}
function everEnd() {
  const m = everM(), best = EV.best || 0; everSave();
  G.ever = {m, best, rec: m > best, s: Math.floor(infT()), n: EV.n + 1};
  toast('NGHỈ TAY', `Cache của bạn to ${everFmt(m)}`, 'lvl'); setTimeout(everResults, 1100);
}
function everResults() {
  $('#tags').hidden = true; const R = G.ever, line = R.rec && R.best ? 'Kỷ lục mới!' : R.best ? `Kỷ lục ${everFmt(R.best)}` : 'Lần đầu thử, tốt lắm!';
  panel(`<p class="ctx">Lăn vô tận</p><h2>To bằng ${everFmt(R.m)}</h2><p>Vùng ${R.n}, <b>${evAt(R.n - 1).name}</b>. ${line}</p>
    <div class="stats"><div><b>${B.eaten}</b><small>món đã nuốt</small></div><div><b>${infFmt(R.s)}</b><small>đã lăn</small></div><div><b>${G.rivalsEaten || 0}</b><small>bot đã nuốt</small></div></div>
    <button class="go" id="again">Chơi lại</button><button class="go alt" id="home">Màn chính</button>`);
  $('#again').onclick = startGame; $('#home').onclick = () => { buildCity(); resetBalls(); title(); };
}
