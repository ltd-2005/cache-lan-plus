/* ============================================================================================
   LĂN VÔ TẬN: the infinite mode, single player only. Inlined by tools/build.py.
   No clock and no way to lose: you roll until you have had enough. Each time the ball gets too big for the place it is in, the
   playground opens up to 2.5 times as wide and bigger things to eat stand on the new land: fifteen
   places (desert, sea, air base, the Moon, the solar system...) in a random order, starting in any of them, and round again for ever.

   How it can go on for ever: the ball never gets big in the engine. When it reaches EV_TOP everything (ball, city, camera)
   is made EV_F times smaller in one frame, which looks exactly the same on screen, and UNIT (how many metres one engine
   unit is worth) goes up by as much. The physics, the camera and the shadows always work at the size they were tuned for.
   ============================================================================================ */
let EVER = false;                                    // this run is the infinite mode (set by the title screen)
let UNIT = 1;                                        // sizes shown = engine metres x UNIT
const EV_F = 2.5, EV_TOP = 4.5, EV_MIN = 1.3;        // how much wider each time; the ball radius that opens the next place; the smallest you can be bitten down to
const EV_GAIN = 1.5, EV_SAFE = 6;                    // you grow a bit faster than in the 60-second game; seconds nobody can bite you again after a bite
const EV_DROP = .12, EV_GROW = 2.6;                  // things smaller than this (engine units) are specks: dropped. Seconds the land takes to open up
const EV = {n: 0, t: 1, plates: [], wait: [], melt: [], meltIm: [], first: new Set(), saveT: 0, tint: null, order: [], town: true, hello: false, water: null};

/* ---------------- the bigger things ----------------
   Same kit of parts as the city. s: footprint radius, h: height, in the engine units of the place they first turn up in.
   They stay out of KINDS on purpose: the 60-second game, the collection and the multiplayer server do not know them.
   Built the first time they are needed */
const EK_DEF = {}, EK = {};
const ek = id => KINDS[id] || EK[id] || (EK[id] = {...EK_DEF[id], geo: merge(EK_DEF[id].build())});
const ekind = (id, label, cat, s, h, build) => { EK_DEF[id] = {id, label, cat, s, h, build}; };
const HP = Math.PI / 2;
const CylX = (r, len, x, y, z, c, seg = 12, rb = r) => Cyl(r, len, x, y, z, c, seg, 0, HP, rb);                         // a cylinder lying along x
const ConX = (r, len, x, y, z, c, dir = 1, seg = 10) => part(coneGeo(HD ? hdSeg(r) : seg), c, [x, y, z], [0, 0, -dir * HP], [r, len, r]);   // a cone lying along x
const polyGeo = (pts, th) => { const s = new THREE.Shape(); pts.forEach(([a, b], k) => k ? s.lineTo(a, b) : s.moveTo(a, b)); const g = new THREE.ExtrudeGeometry(s, {depth: th, bevelEnabled: false}); g.translate(0, 0, -th / 2); return crease(g); };
const Wing = (pts, th, y, c) => { const g = polyGeo(pts, th), p = part(g, c, [0, y, 0], [-HP, 0, 0], [1, 1, 1]); g.dispose(); return p; };            // a flat plate, outline in x and z
const Wings = (pts, th, y, c) => [Wing(pts, th, y, c), Wing(pts.map(([a, b]) => [a, -b]), th, y, c)];
const Fin = (pts, th, z, c, tilt = 0) => { const g = polyGeo(pts, th), p = part(g, c, [0, 0, z], [tilt, 0, 0], [1, 1, 1]); g.dispose(); return p; };   // an upright plate, outline in x and y
const Tor = (R, t, x, y, z, c, rx = HP, seg = 20, arc = Math.PI * 2) => { const g = new THREE.TorusGeometry(R, t, hq(5), hq(LITE ? 12 : seg), arc), p = part(g, c, [x, y, z], [rx, 0, 0], [1, 1, 1]); g.dispose(); return p; };
const Dome = (r, h, x, y, z, c, seg = 14) => { const g = new THREE.SphereGeometry(1, hq(seg), hq(6), 0, Math.PI * 2, 0, HP), p = part(g, c, [x, y, z], [0, 0, 0], [r, h, r]); g.dispose(); return p; };
const Orb = (r, x, y, z, c) => part(HD ? ico(LITE ? 6 : r < 1 ? 7 : 12) : LITE ? PRIM.sph : SPH, c, [x, y, z], [0, 0, 0], [r, r, r]);
const Mini = (id, x, y, z, sc, ry = 0) => part(geoOf(KINDS[id]), '#ffffff', [x, y, z], [0, ry, 0], [sc, sc, sc]);   // a city model as a part of a bigger one...
const MiniC = (id, x, y, z, sc, ry = 0) => { const p = Mini(id, x, y, z, sc, ry); p.setAttribute('color', geoOf(KINDS[id]).attributes.color.clone()); return p; };   // ...in its own colours
const OLIVE = '#6d7340', OLIVED = '#4d5330', STEEL = '#8d989b', STEELD = '#5f6a6e', HULL = '#dfe3df';

// 2: the air base
ekind('crate', 'Ammo crate', 'army gear', .32, .4, () => [Rb(.5, .34, .4, 0, .17, 0, OLIVE, .04), Rb(.52, .05, .42, 0, .3, 0, OLIVED, .02), Rb(.16, .12, .01, 0, .17, .205, P.yellow, .01)]);
ekind('armyTent', 'Field tent', 'army gear', .55, .6, () => [Gb(1, .58, .8, 0, 0, 0, OLIVE), Rb(.02, .34, .26, .49, .17, 0, OLIVED, .01), Rb(.03, .03, .86, 0, .57, 0, OLIVED, .01)]);
ekind('armyTruck', 'Army truck', 'army gear', .65, .62, () => [Rb(.34, .3, .46, .46, .3, 0, OLIVE, .06), Rb(.04, .13, .38, .6, .38, 0, P.glass, .02), Rb(.8, .1, .46, -.18, .2, 0, OLIVED, .03), Gb(.78, .3, .48, -.18, .32, 0, '#8a8c55'), Rb(.78, .14, .47, -.18, .29, 0, '#8a8c55', .03), ...[.45, -.12, -.42].flatMap(x => [.22, -.22].map(z => Cyl(.12, .08, x, .12, z, P.tire, 10, HP)))]);
ekind('tank', 'Tank', 'tanks', .78, .75, () => [Rb(1.24, .2, .56, 0, .34, 0, OLIVE, .06), ...[.35, -.35].flatMap(z => [Rb(1.42, .26, .2, 0, .15, z, P.tire, .1), ...[-.5, -.25, 0, .25, .5].map(x => Cyl(.09, .22, x, .13, z, OLIVED, 8, HP)), Rb(1.4, .04, .24, 0, .31, z, OLIVED, .02)]),
  Rb(.66, .2, .5, -.1, .53, 0, '#7b8149', .09), Rb(.18, .15, .22, .26, .53, 0, OLIVED, .04), CylX(.045, .8, .72, .54, 0, OLIVED, 8), CylX(.07, .14, 1.08, .54, 0, OLIVED, 8), Cyl(.12, .05, -.18, .65, .1, OLIVED, 10), Cyl(.01, .4, -.38, .8, -.18, P.tire, 5), Rb(.13, .13, .01, -.12, .54, .255, P.white, .02)]);
ekind('heli', 'Helicopter', 'aircraft', 1, .95, () => [Ball(.5, .3, .29, .15, .42, 0, '#b8431a'), Ball(.26, .22, .24, .42, .46, 0, P.glass), CylX(.05, 1, -.75, .5, 0, '#7a2f10', 8, .1), Fin([[-1.3, .46], [-1.1, .46], [-1.25, .85], [-1.38, .85]], .04, 0, '#b8431a'), Cyl(.2, .02, -1.24, .6, .06, P.dark, 10, HP), Cyl(.04, .16, .1, .76, 0, P.dark, 8), Rb(2.3, .02, .11, .1, .85, 0, P.tire, .01), Rb(.11, .02, 2.3, .1, .85, 0, P.tire, .01), ...[.24, -.24].flatMap(z => [CylX(.022, 1, .15, .04, z, P.dark, 6), Rb(.03, .2, .03, .35, .13, z, P.dark, .01), Rb(.03, .2, .03, -.05, .13, z, P.dark, .01)])]);
ekind('jet', 'Fighter jet', 'aircraft', 1.15, .85, () => [CylX(.17, 1.5, -.1, .38, 0, STEEL, 10), ConX(.17, .65, .97, .38, 0, STEELD), Ball(.32, .12, .11, .42, .53, 0, P.glass), ...Wings([[.35, .1], [-.75, .95], [-.95, .95], [-.75, .1]], .05, .37, '#9aa5a9'), ...Wings([[-.7, .1], [-1.05, .48], [-1.18, .48], [-1.05, .1]], .04, .4, STEELD), Fin([[-.55, .5], [-.95, .98], [-1.12, .98], [-.98, .5]], .035, .13, STEELD, .15), Fin([[-.55, .5], [-.95, .98], [-1.12, .98], [-.98, .5]], .035, -.13, STEELD, -.15), CylX(.12, .16, -.92, .38, 0, P.tire, 10),
  ...[.55, -.55].map(z => CylX(.04, .5, -.4, .3, z, P.white, 6)), Cyl(.05, .12, .5, .1, 0, P.tire, 8, HP), Cyl(.05, .1, -.45, .1, .22, P.tire, 8, HP), Cyl(.05, .1, -.45, .1, -.22, P.tire, 8, HP), Rb(.03, .2, .03, .5, .2, 0, P.dark, .01)]);
ekind('ctower', 'Control tower', 'office blocks', .75, 3.1, () => [Rb(1.1, .4, 1.1, 0, .2, 0, P.cream, .08), Cyl(.24, 2, 0, 1.3, 0, P.white, 10, 0, 0, .34), Cyl(.62, .42, 0, 2.45, 0, P.glass, 10, 0, 0, .44), Cyl(.68, .1, 0, 2.7, 0, P.pink, 10), Cyl(.03, .5, .1, 2.95, 0, P.dark, 6), Ball(.06, .06, .06, .1, 3.2, 0, P.red)]);
ekind('flats', 'Apartment block', 'office blocks', 1.5, 3.6, () => { const o = [Rb(2.4, .14, 1.9, 0, .07, 0, P.podium, .1), Rb(2, 3.2, 1.3, 0, 1.74, 0, '#f4e5d7', .08), Rb(2.1, .12, 1.4, 0, 3.38, 0, P.pink, .05), Rb(.5, .3, .5, .5, 3.55, 0, P.grey, .05)]; for (let f = 0; f < 6; f++) o.push(Rb(1.86, .24, 1.34, 0, .52 + f * .5, 0, P.glass, .03), Rb(1.9, .09, 1.6, 0, .33 + f * .5, 0, f % 2 ? '#e6b237' : '#e88f41', .03)); return o; });
ekind('hangar', 'Aircraft hangar', 'army gear', 2, 1.6, () => { const g = new THREE.CylinderGeometry(1, 1, 1, hq(14), 1, false, 0, Math.PI), o = [part(g, STEEL, [0, .02, 0], [0, 0, HP], [1.5, 3, 1.5]), part(g, STEELD, [1.5, .02, 0], [0, 0, HP], [1.25, .05, 1.25])]; g.dispose(); [-1.1, -.4, .3, 1].forEach(x => { const t = new THREE.TorusGeometry(1.5, .04, hq(4), hq(14), Math.PI); o.push(part(t, STEELD, [x, .02, 0], [0, HP, 0], [1, 1, 1])); t.dispose(); }); o.push(Rb(.03, .3, .9, 1.53, 1.0, 0, P.yellow, .02)); return o; });
ekind('airliner', 'Airliner', 'aircraft', 2.9, 2, () => [CylX(.42, 4.6, 0, .85, 0, P.white, 14), Ball(.62, .42, .42, 2.3, .85, 0, P.white), ConX(.42, 1.5, -3.04, .92, 0, P.white, -1, 14), Rb(.3, .14, .5, 2.55, 1.02, 0, P.glass, .05), ...[.425, -.425].flatMap(z => [Rb(4, .1, .02, .1, .98, z, P.glass, .01), Rb(5, .09, .02, -.1, .8, z, P.pink, .01)]),
  ...Wings([[.9, .3], [-.9, 2.9], [-1.35, 2.9], [-.7, .3]], .09, .72, HULL), ...Wings([[-2.7, .15], [-3.35, 1.1], [-3.65, 1.1], [-3.4, .15]], .07, 1.0, HULL), Fin([[-2.5, 1.15], [-3.25, 2.05], [-3.7, 2.05], [-3.4, 1.05]], .08, 0, P.pink), ...[1.15, -1.15].flatMap(z => [CylX(.2, .75, .35, .48, z, STEEL, 12), CylX(.17, .05, .74, .48, z, P.tire, 12)]), ...[[1.7, 0], [-.4, .35], [-.4, -.35]].flatMap(([x, z]) => [Rb(.06, .4, .06, x, .3, z, P.dark, .01), Cyl(.13, .14, x, .13, z, P.tire, 10, HP)])]);
// Schwerer Gustav: the biggest gun ever built, an 80 cm railway gun as long as a train, on twin tracks
ekind('gustav', 'Gustav gun', 'tanks', 3, 3.1, () => { const G1 = '#6f7467', G2 = '#50554c', o = [];
  for (const z of [.55, -.55]) { for (let k = 0; k < 10; k++) o.push(Cyl(.15, .1, -2.7 + k * .6, .15, z + .12, P.tire, 10, HP), Cyl(.15, .1, -2.7 + k * .6, .15, z - .12, P.tire, 10, HP)); [-2.05, -.7, .7, 2.05].forEach(x => o.push(Rb(1.25, .24, .46, x, .36, z, G2, .05))); o.push(Rb(5.7, .16, .42, 0, .56, z, G1, .04)); }
  o.push(Rb(4.2, .5, .2, -.2, .88, .62, G1, .05), Rb(4.2, .5, .2, -.2, .88, -.62, G1, .05), Rb(1.3, .12, 1.7, -2.3, .7, 0, G2, .03), Rb(1, .12, 1.7, 2.3, .7, 0, G2, .03), Rb(1.1, .7, .24, -.3, 1.4, .62, G1, .08), Rb(1.1, .7, .24, -.3, 1.4, -.62, G1, .08));
  const a = .3, ca = Math.cos(a), sa = Math.sin(a), at = (d, up = 0) => [-.3 + ca * d - sa * up, 1.55 + sa * d + ca * up], tube = (r, len, d, c, rb = r, up = 0) => { const [x, y] = at(d, up); return Cyl(r, len, x, y, 0, c, 14, 0, a - HP, rb); };   // the barrel, raised
  o.push(tube(.4, 1.5, -.6, G2), tube(.3, 2, .9, G1, .38), tube(.21, 2.6, 2.9, G1, .28), tube(.25, .16, 4.2, G2), tube(.15, .04, 4.29, P.tire), tube(.12, 1.8, .7, G2, .12, .46));
  { const [x, y] = at(-1.35); o.push(Rb(.5, .85, .85, x, y, 0, G2, .08, 0, 0, a)); }
  for (const z of [.8, -.8]) { o.push(Rb(5.6, .03, .03, 0, 1.0, z, P.yellow, .01)); [-2.7, -1.6, 1.6, 2.7].forEach(x => o.push(Rb(.03, .32, .03, x, .85, z, P.yellow, .01))); }
  o.push(Rb(.6, .5, .5, -2.4, 1.0, .3, G1, .05), Rb(.5, .16, .02, -2.4, 1.08, .555, P.glass, .01)); return o; });

// 3: the giant city
ekind('sky1', 'Skyscraper', 'office blocks', 1.05, 5.4, () => { const o = [Rb(1.9, .2, 1.9, 0, .1, 0, P.podium, .1)]; [[1.5, 2.2, 1.3, '#93bcca'], [1.15, 1.5, 3.15, '#a8ceda'], [.8, .9, 4.35, '#ddeaee']].forEach(([w, h, y, c]) => { o.push(Rb(w, h, w, 0, y, 0, c, .08)); for (let q = y - h / 2 + .25; q < y + h / 2 - .1; q += .3) o.push(Rb(w + .04, .06, w + .04, 0, q, 0, P.white, .05)); }); o.push(Co(.12, .9, 0, 5.2, 0, P.pink, 8)); return o; });
ekind('sky2', 'Twisted tower', 'office blocks', .95, 4.8, () => { const o = [Cyl(.95, .2, 0, .1, 0, P.podium, 14)]; for (let k = 0; k < 12; k++) o.push(Rb(1.25 - k * .04, .36, 1.25 - k * .04, 0, .4 + k * .37, 0, k % 2 ? '#e68835' : '#f3c69f', .06, k * .13)); o.push(Cyl(.03, .5, 0, 4.9, 0, P.white, 6)); return o; });
ekind('twin', 'Twin towers', 'office blocks', 1.45, 4.9, () => { const o = [Rb(2.7, .2, 1.6, 0, .1, 0, P.podium, .1)]; for (const x of [.72, -.72]) { o.push(Cyl(.52, 3.6, x, 2, 0, '#9dcede', 10)); for (let q = .6; q < 3.7; q += .4) o.push(Cyl(.55, .08, x, q, 0, P.white, 10)); o.push(Cyl(.36, .5, x, 4, 0, '#ddeaee', 10), Co(.3, .8, x, 4.6, 0, STEEL, 10)); } o.push(Rb(1, .16, .3, 0, 2.3, 0, STEELD, .04)); return o; });
ekind('ferris', 'Ferris wheel', 'giants', 1.5, 3.5, () => { const o = [Rb(2, .1, 1, 0, .05, 0, P.podium, .06), Tor(1.4, .05, 0, 1.95, .16, P.pink, 0, 24), Tor(1.4, .05, 0, 1.95, -.16, P.pink, 0, 24), Cyl(.14, .5, 0, 1.95, 0, P.yellow, 12, HP)]; for (let k = 0; k < 5; k++) o.push(Rb(2.8, .03, .03, 0, 1.95, 0, P.white, .01, 0, 0, k * Math.PI / 5)); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; o.push(Rb(.24, .22, .24, Math.cos(a) * 1.4, 1.87 + Math.sin(a) * 1.4, 0, ['#e6b237', '#459e9b', '#e88f41'][k % 3], .05)); } for (const s of [1, -1]) for (const z of [.34, -.34]) o.push(Rb(.07, 2.05, .07, s * .42, 1, z, P.deep, .02, 0, 0, s * .42)); return o; });
ekind('stadium', 'Stadium', 'giants', 3, 1.3, () => { const o = [], ring = (r, rb, h, y, c) => { const g = new THREE.CylinderGeometry(r, rb, h, hq(24), 1, true); o.push(part(g, c, [0, y, 0], [0, 0, 0], [1, 1, .78])); const g2 = g.clone(); g2.scale(-1, 1, 1); o.push(part(g2, c, [0, y, 0], [0, 0, 0], [.995, 1, .775])); g.dispose(); g2.dispose(); }; ring(3, 2.8, 1.2, .6, P.white); ring(2.95, 1.85, 1, .7, '#e36338'); o.push(part(DISC, '#869f63', [0, .2, 0], [-HP, 0, 0], [2.1, 1.65, 1]), part(DISC, P.podium, [0, .02, 0], [-HP, 0, 0], [2.8, 2.18, 1]), Rb(1.8, .02, .04, 0, .23, 0, P.white, .01, HP), Rb(2.4, .02, .04, 0, .23, .85, P.white, .01), Rb(2.4, .02, .04, 0, .23, -.85, P.white, .01)); for (let k = 0; k < 4; k++) { const a = k * HP + .78; o.push(Cyl(.05, 1.7, Math.cos(a) * 2.8, .85, Math.sin(a) * 2.2, STEEL, 6), Rb(.4, .24, .08, Math.cos(a) * 2.8, 1.75, Math.sin(a) * 2.2, P.glow, .02, -a + HP)); } return o; });
ekind('block', 'City block', 'houses', 1.75, 1.5, () => [Rb(3, .1, 2.6, 0, .05, 0, P.lot, .15), MiniC('houseA', -.95, .08, -.65, .36), MiniC('houseB', 0, .08, -.7, .36), MiniC('dorm', .95, .08, -.65, .36), MiniC('shop', -.95, .08, .6, .36), MiniC('office', .1, .08, .6, .3), MiniC('cafe', 1, .08, .65, .34), ...[-.5, .5].map(x => MiniC('tree', x, .08, 0, .4))]);
ekind('cargo', 'Container ship', 'ships', 2.5, 1.5, () => { const o = [Rb(4.4, .5, .95, -.1, .28, 0, P.pink, .12), Rb(4.42, .12, .97, -.1, .5, 0, P.white, .06), ConX(.44, .8, 2.45, .32, 0, P.pink, 1, 4), Rb(.5, .8, .8, -1.9, .95, 0, P.white, .06), Rb(.52, .13, .7, -1.88, 1.18, 0, P.glass, .03), Cyl(.12, .35, -2.1, 1.5, 0, P.orange, 10)]; const c = ['#459e9b', '#e6b237', '#e36338', '#55aac6', '#869f63']; for (let x = 0; x < 5; x++) for (let z = 0; z < 3; z++) for (let y = 0; y < 1 + (x * 5 + z * 3) % 3; y++) o.push(Rb(.58, .22, .27, -1.25 + x * .64, .66 + y * .23, -.29 + z * .29, c[(x + z * 2 + y) % 5], .02)); return o; });

// 4: the space port
ekind('dish', 'Space antenna', 'space gear', .85, 1.7, () => { const g = new THREE.SphereGeometry(1, hq(14), hq(5), 0, Math.PI * 2, 0, .95), g2 = g.clone(); g2.scale(.96, .96, -.96); const o = [Rb(1, .16, 1, 0, .08, 0, P.podium, .05), Cyl(.12, .8, 0, .5, 0, STEEL, 8, 0, 0, .26), part(g, HULL, [.59, 1.49, 0], [0, 0, 2.3], [.8, .8, .8]), part(g2, '#c4ccca', [.59, 1.49, 0], [0, 0, 2.3], [.8, .8, .8]), Cyl(.02, .7, .26, 1.18, 0, P.dark, 6, 0, -.84), Ball(.07, .07, .07, .52, 1.42, 0, P.red)]; g.dispose(); g2.dispose(); return o; });
ekind('shuttle', 'Space shuttle', 'spaceships', 1.1, .95, () => [CylX(.24, 1.5, 0, .42, 0, P.white, 12), Ball(.42, .24, .24, .75, .42, 0, P.white), Rb(1.9, .1, .46, -.02, .22, 0, P.tire, .05), Rb(.16, .1, .3, .95, .54, 0, P.glass, .03), ...Wings([[.35, .2], [-.55, .85], [-.95, .85], [-.95, .2]], .06, .26, HULL), Fin([[-.4, .6], [-.8, 1.08], [-1.02, 1.08], [-.92, .6]], .06, 0, P.white), ...[[.56, 0], [.36, .13], [.36, -.13]].map(([y, z]) => part(coneGeo(8), P.dark, [-.86, y, z], [0, 0, -HP], [.11, .26, .11])), Rb(.5, .02, .3, -.1, .665, 0, P.pink, .01)]);
ekind('rocket', 'Rocket', 'spaceships', 1.15, 5.9, () => { const o = [Rb(2, .24, 2, 0, .12, 0, P.podium, .08), Cyl(.38, 3.4, 0, 2.3, 0, P.white, 14), Cyl(.385, .5, 0, 1.5, 0, P.pink, 14), Cyl(.385, .2, 0, 3.4, 0, P.ink, 14), Cyl(.3, .7, 0, 4.3, 0, P.white, 14, 0, 0, .38), Co(.3, .9, 0, 5.05, 0, P.pink, 14), Cyl(.02, .4, 0, 5.6, 0, P.dark, 6), Cyl(.26, .3, 0, .45, 0, P.dark, 12, 0, 0, .36)]; for (const z of [.55, -.55]) o.push(Cyl(.19, 2.2, 0, 1.6, z, HULL, 10), Co(.19, .45, 0, 2.92, z, P.orange, 10), Cyl(.12, .2, 0, .42, z, P.dark, 8, 0, 0, .18)); for (let k = 0; k < 9; k++) o.push(Rb(.34, .05, .34, -.8, .4 + k * .48, 0, P.red, .01)); for (const [x, z] of [[-.95, .15], [-.65, .15], [-.95, -.15], [-.65, -.15]]) o.push(Rb(.05, 4.1, .05, x, 2.3, z, P.red, .01)); o.push(Rb(.5, .08, .16, -.45, 3.2, 0, P.red, .02)); return o; });
ekind('ufo', 'Flying saucer', 'spaceships', 1, .8, () => { const o = [Sp(1, .2, 1, 0, .34, 0, STEEL), Cyl(.75, .1, 0, .48, 0, HULL, 16, 0, 0, .95), Dome(.42, .4, 0, .5, 0, '#8fd0c6'), Ball(.12, .16, .12, 0, .62, 0, '#95af71'), Cyl(.4, .1, 0, .15, 0, P.yellow, 14, 0, 0, .3)]; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; o.push(Ball(.07, .07, .07, Math.cos(a) * .86, .4, Math.sin(a) * .86, k % 2 ? P.yellow : P.red)); } return o; });
ekind('pyramid', 'Pyramid', 'giants', 2, 2.4, () => { const o = []; for (let k = 0; k < 8; k++) o.push(Rb(3.2 - k * .4, .3, 3.2 - k * .4, 0, .15 + k * .29, 0, k % 2 ? '#e4d2aa' : '#ebdab2', .03)); o.push(part(coneGeo(4), P.yellow, [0, 2.45, 0], [0, Math.PI / 4, 0], [.26, .3, .26]), Rb(.5, .5, .1, 0, .3, 1.6, P.dark, .03)); return o; });
ekind('carrier', 'Aircraft carrier', 'ships', 3.1, 1.5, () => { const o = [Rb(5.2, .5, 1.2, -.1, .27, 0, STEELD, .15), Wing([[2.9, .3], [2.4, .8], [-2.7, .85], [-2.8, -.7], [-.4, -1], [2.4, -.6], [2.9, -.3]], .12, .58, '#6b6f6d'), Rb(4.6, .012, .05, -.1, .65, .1, P.white, .001), Rb(3, .012, .05, -.9, .65, -.4, P.yellow, .001, .12), Rb(.7, .5, .26, .2, .9, .62, STEEL, .05), Rb(.72, .1, .28, .2, 1, .62, P.glass, .02), Cyl(.03, .6, .1, 1.4, .62, P.dark, 6), Tor(.12, .02, .1, 1.5, .62, P.white, 0, 10)]; [[-2.2, .45, .3], [-1.7, .5, .3], [-1.2, .5, .3], [1.5, -.2, 0], [.9, .45, 2.8]].forEach(([x, z, a]) => { const g = ek('jet').geo, p = part(g, '#ffffff', [x, .63, z], [0, a, 0], [.24, .24, .24]); p.setAttribute('color', g.attributes.color.clone()); o.push(p); }); return o; });

// 5: the alien fleet
ekind('fighter', 'Battle cruiser', 'spaceships', .75, .5, () => [ConX(.16, 1.1, .3, .28, 0, P.white, 1, 8), CylX(.16, .5, -.48, .28, 0, STEEL, 8), Ball(.2, .1, .09, .1, .38, 0, P.glass), ...Wings([[.2, .1], [-.5, .72], [-.75, .72], [-.65, .1]], .05, .28, P.pink), ...[.72, -.72].map(z => CylX(.05, .75, -.35, .28, z, STEELD, 6)), ...[.12, -.12].map(z => CylX(.07, .1, -.76, .28, z, '#8fd0c6', 8))]);
ekind('ship', 'Spaceship', 'spaceships', 2.3, 1.4, () => [Rb(3, .42, .8, 0, .55, 0, HULL, .16), ConX(.42, 1.3, 2.05, .55, 0, HULL, 1, 6), Rb(1.6, .3, .5, -.4, .88, 0, STEEL, .08), Rb(.5, .3, .4, -.7, 1.16, 0, HULL, .06), Rb(.06, .1, .36, -.43, 1.2, 0, P.glass, .02), ...[.42, -.42].flatMap(z => [Rb(2.4, .07, .02, .1, .62, z * .97, P.pink, .01), Rb(2, .05, .02, 0, .48, z * .97, P.yellow, .01)]), ...[.85, -.85].flatMap(z => [CylX(.24, 1.9, -.85, .5, z, STEEL, 12), ConX(.24, .4, .3, .5, z, P.pink, 1, 12), CylX(.19, .1, -1.84, .5, z, '#8fd0c6', 12), Rb(.7, .08, .5, -.8, .5, z * .62, STEELD, .02)]), CylX(.26, .16, -1.55, .55, 0, '#8fd0c6', 12), Cyl(.02, .5, -.9, 1.45, 0, P.dark, 6)]);
ekind('station', 'Space station', 'space gear', 2.3, 1.7, () => { const o = [Tor(1.7, .2, 0, .8, 0, HULL, HP, 28), Cyl(.36, 1.3, 0, .8, 0, P.white, 12), Dome(.36, .3, 0, 1.45, 0, P.glass), Cyl(.2, .3, 0, .15, 0, STEELD, 10), Cyl(.39, .12, 0, 1.1, 0, P.pink, 12)]; for (let k = 0; k < 4; k++) { const a = k * HP; o.push(Rb(1.5, .12, .14, Math.cos(a) * .95, .8, Math.sin(a) * .95, STEEL, .03, -a), Rb(.5, .03, .9, Math.cos(a + .78) * 2, .8, Math.sin(a + .78) * 2, '#3f6d86', .01, -a - .78)); } for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; o.push(Ball(.06, .06, .06, Math.cos(a) * 1.9, .84, Math.sin(a) * 1.9, P.glow)); } return o; });
ekind('mother', 'Mothership', 'spaceships', 3.3, 1.9, () => { const o = [Cyl(3, .3, 0, .75, 0, STEELD, 24, 0, 0, 3.25), Cyl(3.25, .16, 0, .52, 0, STEEL, 24, 0, 0, 2.6), Cyl(1.9, .36, 0, 1.05, 0, STEEL, 20, 0, 0, 2.5), Dome(1.1, .7, 0, 1.2, 0, '#8fd0c6', 16), Cyl(.9, .3, 0, .3, 0, P.yellow, 16, 0, 0, .6)]; for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; o.push(Rb(.9, .1, .16, Math.cos(a) * 2.45, .95, Math.sin(a) * 2.45, k % 4 ? HULL : P.pink, .02, -a), Ball(.09, .09, .09, Math.cos(a) * 3.12, .7, Math.sin(a) * 3.12, k % 2 ? P.yellow : P.red)); } return o; });
ekind('crystal', 'Strange crystal', 'space gear', .6, 1.6, () => [[0, 0, .28, 1.6, 0], [.26, .08, .18, 1, -.3], [-.24, .14, .17, .9, .32], [.05, -.26, .15, .7, .1]].flatMap(([x, z, r, h, tl], k) => [part(cyl(5), ['#459e9b', '#e88f41', '#8fd0c6', '#e6b237'][k], [x - tl * h * .35, h * .35, z], [0, k, tl], [r, h * .7, r]), part(coneGeo(5), P.white, [x - tl * h * .83, h * .83, z], [0, k, tl], [r, h * .3, r])]));
ekind('town', 'Whole city', 'giants', 1.7, 1.2, () => { const o = [Rb(3, .16, 3, 0, .08, 0, '#a1a356', .2), Rb(2.9, .02, .16, 0, .17, 0, '#997d62', .01), Rb(.16, .02, 2.9, 0, .17, 0, '#997d62', .01), Bx(.3, .95, .3, 0, .63, 0, P.pink), Bx(.2, .18, .2, 0, 1.19, 0, P.pink)]; const wall = ['#ddeaee', P.white, '#f4e5d7', '#93bcca', '#f4dbd7'], hs = [.5, .2, .34, .18, .42, .24, .6]; for (let k = 0; k < 25; k++) { const gx = k % 5 - 2, gz = (k / 5 | 0) - 2; if (!gx && !gz) continue; const x = gx * .54 + (gx ? Math.sign(gx) * .06 : .28), z = gz * .54 + (gz ? Math.sign(gz) * .06 : .28), h = hs[(k * 3) % 7]; o.push(Bx(.26, h, .24, x, .16 + h / 2, z, wall[k % 5]), h < .3 ? Gb(.32, .12, .3, x, .16 + h, z, ROOFS[k % 6]) : Bx(.28, .03, .26, x, .17 + h, z, P.white), Bx(.27, .05, .25, x, .16 + h * .55, z, P.glass)); } return o; });
ekind('mount', 'Mountain', 'nature', 2.1, 3, () => [part(coneGeo(7), '#9aa5a9', [0, 1.4, 0], [0, 0, 0], [2.1, 2.8, 2.1]), part(coneGeo(7), P.white, [0, 2.42, 0], [0, 0, 0], [.62, .84, .62]), part(coneGeo(6), '#889498', [1.1, .7, .6], [0, 1, 0], [1, 1.4, 1]), part(coneGeo(6), '#7f8b8f', [-1, .85, -.5], [0, 2, 0], [1.1, 1.7, 1.1]), Co(.2, .6, .4, .5, 1.75, P.leafD, 6), Co(.2, .6, -.6, .4, 1.7, P.leaf, 6)]);

// rocks and bases in space
ekind('asteroid', 'Asteroid', 'space gear', 1, 1.7, () => [Sp(.95, .78, .85, 0, .85, 0, '#a58c72', true), Sp(.5, .45, .5, .5, 1.1, .3, '#957153', true), Sp(.45, .4, .5, -.55, .6, -.3, '#8f7a63', true), ...[[.2, 1.55, .25], [-.5, 1.2, .5], [.65, .75, -.5]].map(([x, y, z]) => Ball(.16, .1, .16, x, y, z, '#705c48'))]);
ekind('moonbase', 'Moon base', 'space gear', 1.4, 1.1, () => [Cyl(1.35, .08, 0, .04, 0, '#c2bcad', 16), Dome(.72, .72, 0, .08, 0, P.glass), Tor(.72, .05, 0, .12, 0, P.pink), Dome(.4, .4, .92, .08, .35, HULL), Dome(.34, .34, -.85, .08, .5, HULL), CylX(.12, .5, .6, .2, .22, STEEL, 8), Rb(.7, .03, .4, -.6, .42, -.75, '#3f6d86', .01, 0, .5), Rb(.05, .4, .05, -.6, .24, -.75, P.dark, .01), Cyl(.02, .8, .5, .5, -.8, P.dark, 6), Rb(.3, .18, .02, .66, .8, -.8, P.pink, .01)]);
ekind('volcano', 'Volcano', 'nature', 2.3, 2.2, () => [Cyl(.75, 1.9, 0, .95, 0, '#7a5a3a', 10, 0, 0, 2.3), Cyl(.6, .06, 0, 1.9, 0, P.orange, 10), Tor(.7, .12, 0, 1.9, 0, '#5c4028', HP, 10), Ball(.35, .3, .35, .1, 2.15, 0, '#e36338')]);
ekind('isle', 'Floating island', 'nature', 2.2, 2.6, () => [Cyl(2.1, .3, 0, 1.35, 0, P.leaf, 12, 0, 0, 1.9), part(coneGeo(9), '#957153', [0, .62, 0], [Math.PI, 0, 0], [1.9, 1.24, 1.9]), part(coneGeo(6), '#9aa5a9', [-.7, 2, -.5], [0, 0, 0], [.75, 1.2, .75]), MiniC('houseA', .8, 1.5, .5, .32, .5), MiniC('tree', .1, 1.5, 1.1, .7), MiniC('tree', 1.3, 1.5, -.5, .8), MiniC('pine', -.9, 1.5, .9, .7), part(DISC, '#92bcca', [.3, 1.51, -.5], [-HP, 0, 0], [.5, .4, 1])]);

// 7: the solar system
const planet = (r, base, spots) => [Orb(r, 0, r + .1, 0, base), ...spots.map(([a, b, k, c, fl = .5]) => { const x = Math.cos(b) * Math.cos(a), y = Math.sin(b), z = Math.cos(b) * Math.sin(a); return Ball(r * k, r * k * fl, r * k, x * r * (1 - k * .62), r + .1 + y * r * (1 - k * .62), z * r * (1 - k * .62), c); })];
const belts = (r, list) => list.map(([y, h, c]) => { const w = Math.sqrt(Math.max(.01, 1 - y * y)) * r * 1.015; return Cyl(w, h * r, 0, r + .1 + y * r, 0, c, 20); });
ekind('moon', 'The Moon', 'planets', .6, 1.3, () => planet(.6, '#d1cab9', [[0, .5, .4, '#ae9780', 1], [2, .1, .35, '#b9b2a2', 1], [4, .6, .3, '#ae9780', 1], [5, -.3, .4, '#b9b2a2', 1]]));
ekind('comet', 'Comet', 'planets', .75, .9, () => [Orb(.38, .5, .45, 0, '#a8ceda'), ConX(.36, 1.5, -.5, .45, 0, '#ddeaee', -1, 10), ConX(.2, 1.1, -.35, .62, .16, P.white, -1, 8)]);
ekind('mars', 'Mars', 'planets', 1.1, 2.3, () => planet(1.1, '#b8431a', [[.4, .5, .45, '#7a2f10', 1], [2.4, .1, .5, '#e07a45', 1], [4.4, .3, .4, '#7a2f10', 1], [0, 1.5, .35, P.white, 1]]));
ekind('earth', 'The Earth', 'planets', 1.6, 3.3, () => planet(1.6, '#4f97b5', [[.3, .45, .5, P.leaf, 1], [1, -.1, .42, P.leafD, 1], [2.5, .35, .52, P.leaf2, 1], [3.7, -.2, .45, P.leaf, 1], [5, .3, .5, P.leafD, 1], [0, 1.55, .42, P.white, 1], [1.6, .75, .3, P.white, 1], [4.3, .8, .3, P.white, 1]]));
ekind('saturn', 'Saturn', 'planets', 2.5, 3.2, () => { const o = [Orb(1.5, 0, 1.6, 0, '#e4c27e'), ...belts(1.5, [[.35, .14, '#d5a052'], [-.1, .16, '#f0d6a0'], [-.5, .12, '#d5a052']])]; [[2.1, .2, '#e6d5a8'], [2.5, .14, '#c28653']].forEach(([R, w, c]) => { const g = new THREE.TorusGeometry(R, w, hq(4), hq(LITE ? 20 : 36)); o.push(part(g, c, [0, 1.6, 0], [HP + .35, 0, 0], [1, 1, .25])); g.dispose(); }); return o; });
ekind('jupiter', 'Jupiter', 'planets', 2.9, 5.9, () => [Orb(2.9, 0, 3, 0, '#e4b27a'), ...belts(2.9, [[.6, .14, '#c28653'], [.25, .16, '#f3dcb8'], [-.12, .16, '#a8643a'], [-.5, .14, '#c28653']]), ...planet(2.9, '#e4b27a', [[.9, .2, .3, '#b8431a', .6]]).slice(1)]);
ekind('sun', 'The Sun', 'planets', 3.2, 6.2, () => { const o = [Orb(2.7, 0, 3.1, 0, '#ffb000')]; for (let k = 0; k < 14; k++) { const a = k * Math.PI / 7; const p = part(coneGeo(5), k % 2 ? '#e88f41' : '#ffd36b', [Math.cos(a) * 3, 3.1 + Math.sin(a) * 3, 0], [0, 0, a - HP], [.5, .9, .5]); o.push(p); } return o; });

// 8: the galaxies
const spiral = (R, c1, c2) => { const o = [Ball(R * .28, R * .2, R * .28, 0, .7, 0, '#ffe7ae')]; for (let arm = 0; arm < 3; arm++) for (let k = 0; k < 11; k++) { const t = k / 10, a = arm * Math.PI * 2 / 3 + t * 3.6, r = R * (.22 + t * .74), q = R * (.13 - t * .075); o.push(Ball(q, q * .6, q, Math.cos(a) * r, .7, Math.sin(a) * r, k % 3 ? c1 : c2)); } return o; };
ekind('star', 'Star', 'galaxies', .5, 1.1, () => { const o = [Orb(.34, 0, .55, 0, '#ffd36b')]; [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(([x, y, z]) => o.push(part(coneGeo(4), P.white, [x * .4, .55 + y * .4, z * .4], [z * HP, 0, y ? (y > 0 ? 0 : Math.PI) : -x * HP], [.12, .34, .12]))); return o; });
ekind('galaxy', 'Galaxy', 'galaxies', 2.1, 1.2, () => spiral(2.2, '#8fd0c6', '#f8f1e2'));
ekind('galaxy2', 'Red galaxy', 'galaxies', 3, 1.4, () => spiral(3.1, '#e88f41', '#ffd36b'));
ekind('hole', 'Black hole', 'galaxies', 1.6, 2, () => [Orb(.75, 0, 1, 0, '#140c08'), ...[[1.05, .1, '#ffd36b'], [1.35, .09, '#e88f41'], [1.6, .06, '#b8431a']].map(([R, t, c]) => Tor(R, t, 0, 1, 0, c, HP + .3, 32)), Tor(.84, .05, 0, 1, 0, '#ffe7ae', 0, 28)]);
ekind('nebula', 'Nebula', 'galaxies', 1.3, 1.6, () => [[0, .8, 0, .7, '#c9688a'], [.6, .7, .3, .5, '#8a6fb0'], [-.6, .75, -.2, .52, '#e88f41'], [.1, 1.15, -.4, .45, '#e8a0b0'], [-.2, .6, .6, .45, '#6c9fb0']].flatMap(([x, y, z, r, c]) => [Sp(r, r * .75, r, x, y, z, c)]).concat([[.5, 1.3, .3], [-.5, 1.2, .3], [.2, .9, .8]].map(([x, y, z]) => Ball(.06, .06, .06, x, y, z, P.white))));

// the desert
const Legs = (xs, z, r, h, c) => xs.flatMap(x => [z, -z].map(q => Cyl(r, h, x, h / 2, q, c, 7, 0, 0, r * .85)));   // two or more pairs of legs
const TAN = '#c99a5b', TAND = '#a87842', ROCK = '#b98d62', BONE = '#f1e6cf';
ekind('rock', 'Rock', 'nature', .4, .5, () => [Sp(.38, .3, .34, 0, .22, 0, ROCK, true), Sp(.2, .17, .2, .2, .14, .2, '#a47a52', true)]);
ekind('vase', 'Clay pot', 'relics', .2, .46, () => [Cyl(.12, .22, 0, .14, 0, '#c4683a', 9, 0, 0, .08), Cyl(.07, .12, 0, .31, 0, '#c4683a', 9, 0, 0, .13), Cyl(.1, .04, 0, .4, 0, '#8f4423', 9), Cyl(.135, .04, 0, .22, 0, P.yellow, 9)]);
ekind('cactus', 'Cactus', 'plants', .38, 1.25, () => [Cyl(.13, 1, 0, .5, 0, '#6a8a4c', 8), Ball(.13, .13, .13, 0, 1, 0, '#6a8a4c'), Cyl(.075, .24, .2, .5, 0, '#7b9c58', 7, 0, HP), Cyl(.075, .4, .3, .68, 0, '#7b9c58', 7), Cyl(.07, .22, -.2, .36, 0, '#7b9c58', 7, 0, HP), Cyl(.07, .34, -.28, .5, 0, '#7b9c58', 7), Ball(.07, .06, .07, 0, 1.14, 0, '#e0607a'), Ball(.05, .05, .05, .3, .9, 0, '#e0607a')]);
ekind('camel', 'Camel', 'animals', .82, 1.35, () => [Ball(.5, .26, .24, -.08, .74, 0, TAN), Ball(.19, .22, .16, .1, .98, 0, TAND), Ball(.19, .22, .16, -.3, .98, 0, TAND), ...Legs([.24, -.4], .13, .055, .62, TAN), Cyl(.075, .62, .53, .92, 0, TAN, 8, 0, -.5, .11), Ball(.17, .1, .1, .76, 1.22, 0, TAN), Ball(.08, .07, .085, .88, 1.18, 0, TAND), Ball(.03, .06, .025, .64, 1.33, .06, TAND), Ball(.03, .06, .025, .64, 1.33, -.06, TAND), Ball(.02, .02, .02, .78, 1.26, .085, P.ink), Ball(.02, .02, .02, .78, 1.26, -.085, P.ink), Rb(.24, .05, .5, -.1, .95, 0, P.pink, .02), Rb(.2, .24, .05, -.1, .8, .25, P.yellow, .02), Rb(.2, .24, .05, -.1, .8, -.25, P.yellow, .02), Cyl(.02, .3, -.58, .66, 0, TAND, 5, 0, -.2)]);
ekind('palm', 'Palm tree', 'plants', .75, 1.9, () => { const o = []; for (let k = 0; k < 5; k++) o.push(Cyl(.07, .36, k * k * .012, .17 + k * .33, 0, k % 2 ? '#8f6a42' : P.trunk, 7, 0, -.05 * k, .09)); for (let k = 0; k < 7; k++) { const a = k * Math.PI * 2 / 7, c = k % 2 ? P.leafD : P.leaf; o.push(part(PRIM.box, c, [.2 + Math.cos(a) * .24, 1.76, Math.sin(a) * .24], [0, -a, .16], [.5, .03, .16]), part(PRIM.box, c, [.2 + Math.cos(a) * .56, 1.68, Math.sin(a) * .56], [0, -a, -.62], [.34, .03, .13])); } o.push(Ball(.07, .07, .07, .26, 1.62, .07, '#7a4a2a'), Ball(.07, .07, .07, .13, 1.62, -.05, '#7a4a2a')); return o; });
ekind('desertTent', 'Nomad tent', 'houses', .95, 1.05, () => [part(coneGeo(6), P.pink, [0, .74, 0], [0, 0, 0], [.95, .6, .95]), Cyl(.8, .46, 0, .23, 0, P.cream, 6), Cyl(.82, .08, 0, .4, 0, P.yellow, 6), Rb(.06, .36, .32, .69, .19, 0, P.dark, .02), Cyl(.02, .3, 0, 1.12, 0, P.trunk, 5), Rb(.9, .02, .5, 1.05, .015, 0, '#b8431a', .01)]);
ekind('oasis', 'Oasis', 'nature', 1.9, 2, () => { const palm = (x, z, s, ry) => { const g = geoOf(ek('palm')), p = part(g, '#ffffff', [x, .1, z], [0, ry, 0], [s, s, s]); p.setAttribute('color', g.attributes.color.clone()); return p; }; return [Cyl(1.8, .1, 0, .05, 0, '#8fa85a', 16, 0, 0, 1.9), Cyl(1.05, .04, .15, .11, .1, '#cdb680', 16), Cyl(.95, .04, .15, .13, .1, '#4fa3b0', 16), palm(-1.1, -.5, .9, 0), palm(-.5, 1.2, .8, 2), palm(1.2, -.9, 1, 4), Ball(.24, .2, .24, -1.2, .2, .5, P.leaf), Ball(.2, .16, .2, .9, .2, 1.2, P.leafD)]; });
ekind('sphinx', 'Sphinx', 'relics', 2.3, 2.5, () => [Rb(4, .24, 1.7, 0, .12, 0, '#cfae74', .05), Rb(2.6, .85, 1.1, -.5, .62, 0, '#dcbf87', .2), Ball(.75, .55, .62, -1.3, .82, 0, '#dcbf87'), ...[.38, -.38].map(z => Rb(1.6, .3, .32, 1.05, .4, z, '#e4cb98', .1)), Rb(.7, .8, .9, .62, 1.05, 0, '#dcbf87', .15), Rb(.5, .62, .52, .8, 1.78, 0, '#e4cb98', .14), Rb(.56, .74, .96, .6, 1.72, 0, '#c9974a', .12), Rb(.6, .1, .98, .6, 1.95, 0, '#3f7f94', .03), Rb(.6, .1, .98, .6, 1.62, 0, '#3f7f94', .03), Rb(.14, .3, .14, 1.02, 1.4, 0, '#c9974a', .03), Rb(.02, .05, .12, 1.06, 1.88, .13, P.ink, .01), Rb(.02, .05, .12, 1.06, 1.88, -.13, P.ink, .01), Rb(.03, .04, .2, 1.05, 1.64, 0, '#a8643a', .01)]);
ekind('mesa', 'Desert butte', 'nature', 2.1, 2.7, () => [Cyl(1.5, .8, 0, .4, 0, '#c97b45', 9, 0, 0, 2.1), Cyl(1.3, .7, 0, 1.12, 0, '#b8612f', 9, 0, 0, 1.45), Cyl(1.32, .24, 0, 1.56, 0, '#dda060', 9), Cyl(1.15, .8, 0, 2.05, 0, '#b8612f', 9, 0, 0, 1.25), Cyl(1.2, .2, 0, 2.52, 0, '#dda060', 9)]);

// the amusement park
ekind('balloons', 'Bunch of balloons', 'toys', .3, 1.1, () => [[0, .9, 0, P.red], [.17, .78, .08, P.yellow], [-.16, .8, .06, '#459e9b'], [.02, .74, -.17, P.orange], [-.03, .7, .18, '#e8a0b0']].flatMap(([x, y, z, c]) => [Ball(.13, .16, .13, x, y, z, c), Cyl(.006, y, x / 2, y / 2 - .05, z / 2, P.white, 4, z / y, -x / y)]).concat([Rb(.14, .1, .14, 0, .05, 0, P.pink, .02)]));
ekind('iceTruck', 'Ice cream truck', 'shops', .72, 1.05, () => [Rb(1, .52, .56, -.1, .42, 0, '#f3c4cc', .08), Rb(.36, .32, .52, .5, .32, 0, P.white, .08), Rb(.05, .16, .42, .58, .52, 0, P.glass, .02), Rb(.5, .24, .02, -.12, .5, .285, P.glass, .01), Rb(.62, .04, .2, -.12, .66, .36, P.pink, .01), Rb(1.02, .08, .58, -.1, .24, 0, P.pink, .02), ...[.42, -.4].flatMap(x => [.26, -.26].map(z => Cyl(.12, .08, x, .12, z, P.tire, 10, HP))), Cyl(.1, .22, -.12, .8, 0, '#e4a369', 8, 0, 0, .03), Ball(.13, .12, .13, -.12, .95, 0, P.white), Ball(.04, .04, .04, -.12, 1.08, 0, P.red)]);
ekind('teacup', 'Teacup ride', 'fairground rides', .95, .75, () => { const o = [Cyl(.92, .12, 0, .06, 0, P.podium, 18), Cyl(.94, .05, 0, .1, 0, P.pink, 18)]; [P.yellow, '#459e9b', '#e88f41', '#e8a0b0'].forEach((c, k) => { const a = k * HP + .4, x = Math.cos(a) * .54, z = Math.sin(a) * .54; o.push(Cyl(.32, .3, x, .3, z, c, 10, 0, 0, .19), Cyl(.27, .02, x, .45, z, P.white, 10), Cyl(.36, .03, x, .14, z, P.white, 10)); { const g = new THREE.TorusGeometry(.09, .025, hq(4), hq(8)); o.push(part(g, c, [x + Math.cos(a) * .32, .32, z + Math.sin(a) * .32], [0, -a, 0], [1, 1, 1])); g.dispose(); } }); o.push(Cyl(.1, .5, 0, .35, 0, P.white, 8), Ball(.13, .13, .13, 0, .66, 0, P.red)); return o; });
ekind('carousel', 'Merry-go-round', 'fairground rides', 1.2, 1.9, () => { const o = [Cyl(1.2, .16, 0, .08, 0, P.pink, 18), Cyl(1.12, .04, 0, .18, 0, P.cream, 18), Cyl(.24, 1.1, 0, .7, 0, P.yellow, 10), Cyl(1.2, .16, 0, 1.3, 0, P.white, 18)]; for (let k = 0; k < 12; k++) { const g = new THREE.ConeGeometry(1.25, .5, hq(2), 1, false, k * Math.PI / 6, Math.PI / 6); o.push(part(g, k % 2 ? P.pink : P.cream, [0, 1.62, 0], [0, 0, 0], [1, 1, 1])); g.dispose(); } o.push(Ball(.09, .09, .09, 0, 1.92, 0, P.yellow)); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, x = Math.cos(a) * .85, z = Math.sin(a) * .85, y = .5 + (k % 2) * .16, c = k % 3 ? P.white : TAN, f = [Math.cos(a + HP), Math.sin(a + HP)]; o.push(Cyl(.018, 1.05, x, .72, z, P.yellow, 5), part(ico(HD ? 3 : 0), c, [x, y, z], [0, -a - HP, 0], [.21, .11, .09]), part(PRIM.box, c, [x + f[0] * .19, y + .15, z + f[1] * .19], [0, -a - HP, -.4], [.09, .24, .08]), part(PRIM.box, P.red, [x, y + .1, z], [0, -a - HP, 0], [.14, .04, .16])); } return o; });
ekind('circus', 'Circus tent', 'giants', 1.9, 2.4, () => { const o = []; for (let k = 0; k < 16; k++) { const c = k % 2 ? P.white : P.red, g = new THREE.CylinderGeometry(1.6, 1.6, .75, HD ? 3 : 1, 1, true, k * Math.PI / 8, Math.PI / 8), g2 = new THREE.CylinderGeometry(.16, 1.85, 1.1, HD ? 3 : 1, 1, true, k * Math.PI / 8, Math.PI / 8); o.push(part(g, c, [0, .38, 0], [0, 0, 0], [1, 1, 1]), part(g2, c, [0, 1.28, 0], [0, 0, 0], [1, 1, 1])); g.dispose(); g2.dispose(); } o.push(Cyl(1.86, .06, 0, .73, 0, P.yellow, 16), Cyl(.18, .2, 0, 1.9, 0, P.yellow, 10), Cyl(.025, .5, 0, 2.2, 0, P.dark, 5), Rb(.32, .18, .02, .17, 2.38, 0, P.yellow, .01), Rb(.12, .62, .6, 1.56, .31, 0, P.dark, .05)); return o; });
ekind('coaster', 'Roller coaster', 'giants', 2.9, 2.6, () => {
  const o = [], N = hq(LITE ? 26 : 40), at = t => { const a = t * Math.PI * 2; return [Math.cos(a) * 2.6, 1.15 + Math.sin(a * 2 + .6) * .62 + Math.sin(a * 3) * .42, Math.sin(a) * 1.5]; };
  const beam = (p, q, w, c) => { const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), len = d.length(), yaw = Math.atan2(-d.z, d.x), up = Math.asin(d.y / len), g = new THREE.BoxGeometry(len + .03, w, w); g.rotateZ(up); g.rotateY(yaw); o.push(part(g, c, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], [0, 0, 0], [1, 1, 1])); g.dispose(); };
  for (let k = 0; k < N; k++) { const p = at(k / N), q = at((k + 1) / N), l = s => [p[0] * s, p[1], p[2] * s], r = s => [q[0] * s, q[1], q[2] * s]; beam(l(1.05), r(1.05), .07, P.red); beam(l(.95), r(.95), .07, P.red); if (HD ? k % 4 === 2 : k % 2) o.push(Bx(.06, p[1], .06, p[0], p[1] / 2, p[2], P.white)); }
  for (let k = 0; k < 4; k++) { const [x, y, z] = at(.36 + k * .035), [x2, , z2] = at(.37 + k * .035); o.push(Rb(.36, .24, .32, x, y + .17, z, [P.yellow, '#459e9b', P.orange, '#459e9b'][k], .06, Math.atan2(-(z2 - z), x2 - x))); }
  return o; });
ekind('hotAir', 'Hot-air balloon', 'aircraft', .95, 2.6, () => { const o = []; for (let k = 0; k < 10; k++) { const g = new THREE.SphereGeometry(.9, HD ? 4 : 1, hq(8), k * Math.PI / 5, Math.PI / 5); o.push(part(g, [P.red, P.yellow, P.white, '#459e9b', P.orange][k % 5], [0, 1.65, 0], [0, 0, 0], [1, 1.06, 1])); g.dispose(); } o.push(Cyl(.3, .2, 0, .72, 0, P.pink, 10, 0, 0, .2), Rb(.34, .26, .34, 0, .14, 0, '#a8713c', .04)); for (const x of [.14, -.14]) for (const z of [.14, -.14]) o.push(Cyl(.01, .42, x, .45, z, P.dark, 4)); return o; });
ekind('castle', 'Fairy-tale castle', 'giants', 2.3, 3.9, () => { const W = '#f3dfe0', R = '#7a8fc0', o = [Rb(3.3, .2, 3, 0, .1, 0, '#a9b571', .2), Rb(2, 1.1, 1.6, 0, .75, 0, W, .06), Rb(1.2, 1, 1, 0, 1.75, 0, W, .06), Rb(.06, .66, .5, 1, .52, 0, P.trunk, .05), Gb(1.3, .5, 1.1, 0, 2.24, 0, R)], tower = (x, z, r, h) => o.push(Cyl(r, h, x, .2 + h / 2, z, W, 10), Cyl(r * 1.2, .1, x, .2 + h, z, P.pink, 10), Co(r * 1.25, r * 3, x, .2 + h + r * 1.5, z, R, 10), Rb(.02, .2, .1, x + r, h * .7, z, P.ink, .01)); tower(1, .8, .3, 1.6); tower(1, -.8, .3, 1.6); tower(-1, .8, .28, 1.9); tower(-1, -.8, .28, 1.9); tower(0, 0, .3, 2.7); tower(.55, .42, .17, 2.1); tower(.55, -.42, .17, 2.1); return o; });

// the surface of the Moon
const ALIEN = '#8fbf5a', SUIT = '#eceae0';
ekind('moonrock', 'Moon rock', 'space gear', .4, .45, () => [Sp(.38, .27, .34, 0, .2, 0, '#a9a59b', true), Sp(.2, .15, .22, -.18, .13, .2, '#918d84', true)]);
ekind('alien', 'Alien', 'aliens', .3, .95, () => [Cyl(.04, .22, 0, .11, .07, ALIEN, 6), Cyl(.04, .22, 0, .11, -.07, ALIEN, 6), Ball(.12, .19, .13, 0, .36, 0, ALIEN), Cyl(.026, .28, .06, .4, .16, ALIEN, 5, .7, -.3), Cyl(.026, .28, .08, .5, -.17, ALIEN, 5, -2.2, 0), Ball(.17, .17, .21, .02, .67, 0, '#a5d46c'), ...[.09, -.09].flatMap(z => [Ball(.05, .075, .055, .15, .69, z, P.ink), Ball(.018, .02, .018, .19, .72, z, P.white), Cyl(.01, .18, 0, .88, z, ALIEN, 4, z * 3), Ball(.035, .035, .035, 0, .97, z * 1.35, P.yellow)])]);
ekind('alienBig', 'Alien leader', 'aliens', .85, 2.1, () => { const o = [Ball(.5, .58, .5, 0, .85, 0, '#9a79b8'), Ball(.36, .4, .38, .16, .74, 0, '#c3a6d6')]; for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; o.push(Cyl(.07, .5, Math.cos(a) * .42, .26, Math.sin(a) * .42, '#9a79b8', 6, Math.sin(a) * -.5, Math.cos(a) * .5, .12), Ball(.12, .07, .12, Math.cos(a) * .6, .07, Math.sin(a) * .6, '#7d5f9c')); } [[0, 1.75, .06], [.34, 1.5, 0], [-.34, 1.5, 0]].forEach(([z, y, x]) => o.push(Cyl(.035, .5, x, y - .25, z * .8, '#9a79b8', 6, z * .8), Ball(.16, .16, .16, x, y, z, P.white), Ball(.07, .07, .07, x + .12, y, z, P.ink))); o.push(Rb(.04, .08, .34, .46, .92, 0, P.ink, .02), Cyl(.2, .12, .04, 1.98, 0, P.yellow, 6, 0, 0, .15)); return o; });
ekind('astro', 'Astronaut', 'astronauts', .28, .9, () => [Cyl(.065, .24, 0, .12, .08, SUIT, 7), Cyl(.065, .24, 0, .12, -.08, SUIT, 7), Rb(.2, .3, .28, 0, .39, 0, SUIT, .07), Rb(.13, .32, .26, -.15, .42, 0, STEEL, .03), Ball(.16, .16, .16, .01, .68, 0, SUIT), Ball(.1, .1, .12, .09, .68, 0, '#d9992f'), Cyl(.05, .26, .05, .42, .19, SUIT, 6, .4, -.3), Cyl(.05, .28, .02, .58, -.2, SUIT, 6, -2.6), Rb(.02, .07, .12, .11, .42, 0, P.pink, .01)]);
ekind('moonFlag', 'Flag', 'space gear', .3, 1, () => [Cyl(.018, 1, -.18, .5, 0, STEEL, 5), Rb(.44, .28, .02, .05, .84, 0, P.red, .01), Ball(.06, .06, .02, .05, .84, 0, P.yellow), Ball(.12, .05, .12, -.18, .02, 0, '#a9a59b')]);
ekind('rover', 'Rover', 'bikes', .72, .85, () => [Rb(.95, .12, .5, 0, .34, 0, HULL, .04), Rb(.4, .16, .4, -.24, .47, 0, P.yellow, .03), Rb(.6, .02, .7, -.12, .6, 0, '#3f6d86', .01, 0, 0, .08), ...[.42, 0, -.42].flatMap(x => [.34, -.34].map(z => Cyl(.15, .12, x, .15, z, P.dark, 9, HP))), Cyl(.025, .5, .36, .62, 0, STEEL, 6), Rb(.12, .1, .2, .38, .86, 0, P.white, .03), Cyl(.025, .03, .45, .86, .05, P.ink, 6, 0, HP), Cyl(.025, .03, .45, .86, -.05, P.ink, 6, 0, HP), Rb(.4, .04, .05, .6, .4, .14, STEEL, .01)]);
ekind('lander', 'Lunar lander', 'spaceships', 1.25, 1.9, () => { const o = [Cyl(.72, .5, 0, .72, 0, '#d9a441', 8), Cyl(.74, .06, 0, .96, 0, P.dark, 8), Rb(.8, .62, .85, 0, 1.3, 0, HULL, .16), Cyl(.24, .26, .4, 1.36, 0, STEEL, 8, 0, HP), Rb(.04, .16, .2, .42, 1.62, .22, P.ink, .01, 0, 0, .3), Rb(.04, .16, .2, .42, 1.62, -.22, P.ink, .01, 0, 0, .3), Cyl(.24, .26, 0, .36, 0, P.dark, 8, 0, 0, .34), Cyl(.02, .4, -.2, 1.76, .2, P.dark, 5), Ball(.14, .06, .14, -.2, 1.95, .2, P.white)]; for (let k = 0; k < 4; k++) { const a = k * HP + Math.PI / 4, c = Math.cos(a), s = Math.sin(a); o.push(part(PRIM.box, STEEL, [c * .88, .44, s * .88], [0, -a, -.95], [.92, .06, .06]), Cyl(.17, .05, c * 1.13, .03, s * 1.13, '#d9a441', 8)); } return o; });

// the pine forest
const FUR = '#7d5434', FURD = '#5c3c24';
ekind('mushroom', 'Red mushroom', 'plants', .32, .55, () => [Cyl(.09, .3, 0, .15, 0, P.cream, 8, 0, 0, .12), Dome(.32, .26, 0, .28, 0, P.red, 10), ...[[.17, .44, .1], [-.12, .47, .13], [.02, .54, -.02], [-.14, .44, -.14], [.14, .43, -.15]].map(([x, y, z]) => Ball(.045, .03, .045, x, y, z, P.white))]);
ekind('logs', 'Woodpile', 'clutter', .62, .55, () => [[-.26, .13], [0, .13], [.26, .13], [-.13, .35], [.13, .35]].flatMap(([z, y]) => [CylX(.13, 1.05, 0, y, z, P.trunk, 8), CylX(.105, 1.07, 0, y, z, '#dfb984', 8)]));
ekind('campfire', 'Campfire', 'clutter', .45, .6, () => { const o = []; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; o.push(Sp(.1, .08, .1, Math.cos(a) * .35, .06, Math.sin(a) * .35, '#9a948a', true)); } for (let k = 0; k < 3; k++) o.push(Rb(.5, .08, .08, 0, .1, 0, P.trunk, .02, k * Math.PI / 3)); o.push(Co(.18, .48, 0, .34, 0, P.orange, 6), Co(.11, .34, .06, .32, .06, '#ffd36b', 5), Co(.1, .3, -.1, .24, -.04, P.red, 5)); return o; });
ekind('deer', 'Deer', 'animals', .55, 1.25, () => [Ball(.34, .17, .15, 0, .58, 0, '#b57a45'), Ball(.16, .1, .13, -.2, .53, 0, '#e4c39a'), ...Legs([.2, -.22], .08, .03, .48, '#a06a3a'), Cyl(.055, .4, .33, .8, 0, '#b57a45', 7, 0, -.4, .09), Ball(.14, .075, .075, .47, 1, 0, '#b57a45'), Ball(.03, .03, .03, .6, .98, 0, P.ink), Ball(.05, .05, .04, -.34, .66, 0, P.white), ...[1, -1].flatMap(q => [Cyl(.013, .28, .38, 1.17, q * .1, P.cream, 4, q * .45), Cyl(.012, .15, .42, 1.24, q * .17, P.cream, 4, q * -.3, -.6), Cyl(.012, .14, .34, 1.27, q * .18, P.cream, 4, q * .8, .4), Ball(.025, .05, .04, .36, 1.05, q * .1, '#a06a3a')])]);
const bear = (c, d) => [Ball(.46, .3, .3, -.04, .46, 0, c), Ball(.27, .27, .27, -.28, .5, 0, c), ...Legs([.24, -.3], .17, .1, .34, d), Ball(.21, .2, .2, .46, .66, 0, c), Ball(.11, .08, .1, .64, .6, 0, d), Ball(.035, .03, .04, .74, .63, 0, P.ink), ...[.13, -.13].flatMap(z => [Ball(.06, .07, .05, .4, .85, z, d), Ball(.022, .025, .022, .63, .73, z * .7, P.ink)]), Ball(.06, .06, .06, -.55, .6, 0, d)];
ekind('bear', 'Brown bear', 'animals', .68, .92, () => bear(FUR, FURD));
ekind('cabin', 'Log cabin', 'houses', 1.3, 1.95, () => { const o = [Rb(2, .1, 1.8, .05, .05, 0, '#8f7a58', .04), Gb(2, .75, 1.75, -.1, 1.05, 0, '#5b6b45'), Rb(.3, .8, .3, -.55, 1.6, .4, '#9a948a', .04), Rb(.04, .62, .36, .74, .42, -.2, P.ink, .02), Rb(.04, .3, .34, .74, .62, .36, P.glow, .02), Rb(.4, .3, .04, -.1, .62, .72, P.glow, .02), Rb(.4, .3, .04, -.1, .62, -.72, P.glow, .02)]; for (let k = 0; k < 6; k++) o.push(CylX(.1, 1.66, -.1, .2 + k * .17, .62, k % 2 ? '#a06f42' : '#8f6038', 7), CylX(.1, 1.66, -.1, .2 + k * .17, -.62, k % 2 ? '#a06f42' : '#8f6038', 7)); o.push(Rb(1.6, .98, 1.16, -.1, .59, 0, '#97683d', .02)); return o; });
ekind('lookout', 'Forest lookout', 'towers', 1, 3.6, () => { const o = [Rb(1.5, .1, 1.5, 0, 2.3, 0, '#8f6038', .03), Rb(1, .7, 1, 0, 2.7, 0, '#a06f42', .04), Rb(1.03, .26, 1.03, 0, 2.78, 0, P.glass, .02), part(coneGeo(4), '#5b6b45', [0, 3.33, 0], [0, Math.PI / 4, 0], [1.1, .6, 1.1])]; for (const x of [1, -1]) for (const z of [1, -1]) o.push(Rb(.1, 2.4, .1, x * .62, 1.15, z * .62, P.trunk, .02, 0, z * -.06, x * .06)); [.6, 1.35].forEach((y, k) => { for (const q of [.66 - k * .04, k * .04 - .66]) o.push(Rb(1.35, .06, .06, 0, y, q, P.trunk, .01, 0, 0, .4), Rb(.06, .06, 1.35, q, y, 0, P.trunk, .01, 0, .4)); }); for (const q of [.72, -.72]) o.push(Rb(1.5, .05, .05, 0, 2.6, q, P.cream, .01), Rb(.05, .05, 1.5, q, 2.6, 0, P.cream, .01)); return o; });
ekind('giantPine', 'Ancient pine', 'plants', 1.3, 4.6, () => [Cyl(.2, 1.2, 0, .6, 0, P.trunk, 8, 0, 0, .32), Co(1.3, 1.5, 0, 1.6, 0, '#4f6142', 9), Co(1.08, 1.35, 0, 2.35, 0, '#5d6b4b', 9, .3), Co(.82, 1.2, 0, 3.05, 0, '#667a50', 9, .6), Co(.55, 1.1, 0, 3.8, 0, '#738060', 9, .9)]);

// the sea and its islands
ekind('fish', 'Fish', 'animals', .22, .3, () => [Ball(.18, .1, .07, .02, .14, 0, P.orange), Fin([[-.12, .14], [-.26, .26], [-.26, .02]], .03, 0, '#c9632c'), Fin([[.06, .22], [-.06, .29], [-.08, .2]], .02, 0, '#c9632c'), Rb(.03, .16, .13, .05, .14, 0, P.white, .01), Ball(.018, .018, .018, .13, .17, .055, P.ink), Ball(.018, .018, .018, .13, .17, -.055, P.ink)]);
ekind('buoy', 'Sea buoy', 'clutter', .3, .85, () => [Cyl(.28, .16, 0, .08, 0, P.red, 10), Cyl(.16, .4, 0, .34, 0, P.red, 8, 0, 0, .24), Cyl(.19, .12, 0, .38, 0, P.white, 8, 0, 0, .215), Cyl(.02, .24, 0, .62, 0, P.dark, 5), Ball(.07, .07, .07, 0, .78, 0, P.yellow)]);
ekind('turtle', 'Sea turtle', 'animals', .5, .4, () => [Dome(.36, .26, 0, .1, 0, '#6a7d3f', 9), Cyl(.38, .05, 0, .1, 0, '#c2b878', 9), Ball(.12, .09, .09, .42, .16, 0, '#95af71'), ...[1, -1].flatMap(z => [Rb(.16, .04, .34, .2, .07, z * .4, '#95af71', .02, z * -.5), Rb(.13, .04, .2, -.26, .07, z * .32, '#95af71', .02, z * .5), Ball(.016, .016, .016, .49, .2, z * .06, P.ink)])]);
ekind('shark', 'Shark', 'animals', .95, .85, () => [ConX(.24, 1.15, -.36, .32, 0, '#6f8792', -1, 9), ConX(.24, .7, .52, .32, 0, '#7d95a0', 1, 9), Ball(.5, .16, .2, .08, .24, 0, '#dfe5e4'), Fin([[.12, .5], [-.18, .88], [-.26, .46]], .05, 0, '#5d7480'), Fin([[-.78, .34], [-1.05, .68], [-.95, .32], [-1.03, .08]], .04, 0, '#5d7480'), ...Wings([[.26, .16], [-.1, .55], [-.06, .14]], .04, .24, '#5d7480'), Rb(.14, .03, .2, .56, .2, 0, P.white, .01), Ball(.025, .025, .025, .56, .4, .11, P.ink), Ball(.025, .025, .025, .56, .4, -.11, P.ink)]);
ekind('sail', 'Sailboat', 'ships', .85, 1.9, () => [Rb(1.1, .2, .46, -.08, .15, 0, P.white, .08), ConX(.23, .4, .64, .16, 0, P.white, 1, 6), Rb(1.12, .05, .48, -.08, .25, 0, P.pink, .02), Cyl(.025, 1.6, .06, 1.05, 0, P.trunk, 6), Fin([[0, .42], [0, 1.8], [-.62, .42]], .025, 0, P.cream), Fin([[.12, .42], [.12, 1.6], [.66, .36]], .025, 0, P.orange)]);
ekind('subm', 'Submarine', 'ships', 1.45, 1.35, () => [CylX(.4, 1.7, 0, .45, 0, P.yellow, 14), Ball(.52, .4, .4, .85, .45, 0, P.yellow), ConX(.4, .65, -1.17, .45, 0, '#d59b2a', -1, 14), Rb(.6, .36, .36, .1, .95, 0, '#d59b2a', .1), Cyl(.03, .36, .2, 1.24, 0, STEELD, 6), CylX(.035, .14, .25, 1.42, 0, STEELD, 6), ...[-.35, .1, .55].flatMap(x => [.395, -.395].flatMap(z => [Cyl(.13, .04, x, .5, z, P.white, 10, HP), Cyl(.09, .06, x, .5, z, P.glass, 10, HP)])), Rb(.05, .56, .1, -1.38, .45, 0, STEEL, .01), Rb(.05, .1, .56, -1.38, .45, 0, STEEL, .01), Rb(.3, .05, 1, -.95, .45, 0, P.pink, .02)]);
ekind('beacon', 'Lighthouse', 'towers', 1.3, 3.7, () => { const o = [Sp(1.25, .4, 1.15, 0, .12, 0, '#9a8c78', true), Sp(.5, .3, .5, .7, .25, .5, '#83766a', true)]; for (let k = 0; k < 5; k++) o.push(Cyl(.5 - k * .045, .5, 0, .6 + k * .5, 0, k % 2 ? P.white : P.red, 12, 0, 0, .545 - k * .045)); o.push(Cyl(.48, .08, 0, 2.88, 0, P.dark, 12), Cyl(.25, .36, 0, 3.08, 0, '#ffd36b', 10), Co(.4, .36, 0, 3.44, 0, P.red, 12), Rb(.05, .36, .24, .54, .56, 0, P.trunk, .02)); return o; });
ekind('whale', 'Whale', 'animals', 2.1, 1.7, () => [Ball(1.35, .62, .68, .35, .62, 0, '#4f7f96'), Ball(1.15, .4, .58, .5, .42, 0, '#dfe5e4'), ConX(.5, 1.6, -1.2, .7, 0, '#4f7f96', -1, 10), ...Wings([[-1.75, .02], [-2.15, .72], [-2.35, .62], [-1.98, .02]], .09, .82, '#416b80'), ...Wings([[.7, .5], [.1, 1.15], [-.05, 1], [.25, .48]], .08, .36, '#416b80'), Ball(.05, .06, .04, 1.3, .7, .47, P.ink), Ball(.05, .06, .04, 1.3, .7, -.47, P.ink), Cyl(.06, .34, .55, 1.36, 0, '#a8d5e0', 6), ...[[.2, 0], [-.2, 0], [0, .2], [0, -.2]].map(([x, z]) => Ball(.13, .1, .13, .55 + x, 1.55, z, '#cfe8ec'))]);
ekind('pirate', 'Pirate ship', 'ships', 2.2, 3.1, () => { const o = [Rb(2.7, .6, .95, -.1, .42, 0, '#7d4f2c', .16), ConX(.44, .8, 1.6, .48, 0, '#7d4f2c', 1, 6), Rb(.8, .5, .95, -1.2, .92, 0, '#8f5d35', .08), Rb(2.75, .08, .98, -.1, .7, 0, P.yellow, .03), Rb(.82, .08, .98, -1.2, 1.18, 0, P.yellow, .03), Rb(.02, .18, .6, -1.61, .95, 0, P.glow, .01), part(PRIM.box, P.trunk, [2.05, .84, 0], [0, 0, .4], [.8, .06, .06])]; [[.7, 2.3], [-.35, 2.8]].forEach(([x, h]) => { o.push(Cyl(.05, h - .5, x, .6 + (h - .5) / 2, 0, P.trunk, 6), Rb(.08, .75, 1.35, x + .1, h * .6 - .1, 0, '#f0e4cc', .04), Rb(.07, .5, 1, x + .1, h * .6 + .66, 0, '#f0e4cc', .04), Rb(.05, .05, 1.5, x, h * .6 + .3, 0, P.trunk, .01)); }); o.push(Rb(.42, .28, .02, -.12, 2.98, 0, P.ink, .01), Ball(.07, .07, .03, -.12, 3, 0, P.white)); for (const z of [.49, -.49]) for (let k = 0; k < 4; k++) o.push(Cyl(.07, .14, -.7 + k * .45, .46, z, P.ink, 7, HP)); return o; });
ekind('palmIsle', 'Tropical island', 'nature', 2.3, 2.3, () => { const palm = (x, y, z, s, ry) => { const g = geoOf(ek('palm')), p = part(g, '#ffffff', [x, y, z], [0, ry, 0], [s, s, s]); p.setAttribute('color', g.attributes.color.clone()); return p; }; return [Cyl(1.9, .2, 0, .1, 0, P.sand, 14, 0, 0, 2.3), Dome(1.4, .75, -.2, .16, -.1, P.leaf, 12), palm(.9, .2, .7, .9, 0), palm(-.2, .85, 0, .8, 2), palm(-1.2, .3, .9, .8, 4), Gb(.7, .36, .6, .9, .56, -.7, '#c9a35f'), Rb(.52, .4, .46, .9, .38, -.7, '#a8713c', .03), Rb(.5, .1, .16, 1.75, .2, .25, P.red, .03, .5), Sp(.2, .16, .2, -1.4, .24, -.8, ROCK, true)]; });

// the Arctic
const ICE = '#cfe6ec', ICED = '#a4cddb', SNOW = '#f4f7f5';
ekind('iceCube', 'Ice block', 'nature', .32, .4, () => [Rb(.42, .34, .4, 0, .17, 0, ICED, .05, .3), Rb(.26, .2, .22, .1, .4, .04, ICE, .03, .9)]);
ekind('penguin', 'Penguin', 'animals', .24, .72, () => [Ball(.18, .26, .18, 0, .3, 0, '#33404a'), Ball(.13, .21, .13, .08, .28, 0, SNOW), Ball(.13, .13, .13, .02, .58, 0, '#33404a'), Rb(.1, .04, .06, .17, .57, 0, P.orange, .01), Ball(.05, .05, .08, .09, .55, 0, SNOW), Rb(.13, .04, .09, .08, .02, .08, P.orange, .01), Rb(.13, .04, .09, .08, .02, -.08, P.orange, .01), Rb(.1, .28, .03, 0, .33, .19, '#33404a', .01, 0, -.35), Rb(.1, .28, .03, 0, .33, -.19, '#33404a', .01, 0, .35), Ball(.018, .018, .018, .12, .63, .06, P.ink), Ball(.018, .018, .018, .12, .63, -.06, P.ink)]);
ekind('snowman', 'Snowman', 'toys', .4, 1.25, () => [Orb(.38, 0, .34, 0, SNOW), Orb(.28, 0, .78, 0, SNOW), Orb(.2, 0, 1.1, 0, SNOW), part(coneGeo(6), P.orange, [.27, 1.1, 0], [0, 0, -HP], [.045, .22, .045]), Cyl(.23, .08, 0, .95, 0, P.pink, 10), Cyl(.22, .03, 0, 1.25, 0, P.ink, 10), Cyl(.15, .22, 0, 1.37, 0, P.ink, 10), ...[.07, -.07].map(z => Ball(.025, .025, .025, .18, 1.16, z, P.ink)), ...[.88, .72].map(y => Ball(.03, .03, .03, .27, y, 0, P.ink)), Cyl(.02, .4, 0, .9, .4, P.trunk, 4, 1.1), Cyl(.02, .4, 0, .9, -.4, P.trunk, 4, -1.1)]);
ekind('snowPine', 'Snowy pine', 'plants', .55, 1.7, () => [Cyl(.08, .4, 0, .2, 0, P.trunk, 7), ...[[.54, .7, .65], [.42, .6, 1.02], [.28, .5, 1.36]].flatMap(([r, h, y]) => [Co(r, h, 0, y, 0, '#55705f', 8), Co(r * .72, h * .68, 0, y + h * .175, 0, SNOW, 8)])]);
ekind('seal', 'Seal', 'animals', .55, .6, () => [Ball(.42, .2, .2, -.06, .2, 0, '#8c9aa0'), Ball(.18, .24, .17, .26, .34, 0, '#8c9aa0'), Ball(.14, .13, .13, .34, .54, 0, '#9daab0'), Ball(.07, .05, .08, .46, .5, 0, SNOW), Ball(.025, .025, .025, .52, .53, 0, P.ink), ...[1, -1].flatMap(z => [Rb(.16, .04, .26, .16, .06, z * .26, '#74838a', .02, z * .4), Rb(.24, .04, .12, -.5, .1, z * .1, '#74838a', .02, z * .4), Ball(.02, .02, .02, .45, .59, z * .06, P.ink)])]);
ekind('polar', 'Polar bear', 'animals', .68, .92, () => bear('#f3f0e4', '#dcd6c4'));
ekind('sled', 'Sled', 'bikes', .72, .62, () => [Rb(1.05, .06, .08, 0, .05, .22, P.red, .02), Rb(1.05, .06, .08, 0, .05, -.22, P.red, .02), Rb(.12, .24, .5, .56, .15, 0, P.red, .02, 0, 0, .5), Rb(.95, .08, .54, -.05, .22, 0, P.trunk, .02), Rb(.4, .26, .4, -.25, .38, 0, P.yellow, .04), Rb(.3, .2, .34, .15, .35, 0, '#459e9b', .04), Rb(.06, .44, .5, -.52, .4, 0, P.trunk, .02)]);
ekind('igloo', 'Igloo', 'houses', 1.05, .95, () => { const o = [Dome(.9, .85, -.12, 0, 0, SNOW, 14), CylX(.34, .5, .82, .12, 0, ICE, 12), CylX(.25, .04, 1.07, .13, 0, '#5b7c8c', 12)]; [.24, .46, .65].forEach(y => { const r = Math.sqrt(1 - (y / .85) ** 2) * .905; o.push(part(cyl(14), ICED, [-.12, y, 0], [0, 0, 0], [r, .025, r])); }); return o; });
ekind('iceberg', 'Iceberg', 'nature', 2, 2.6, () => [part(coneGeo(6), ICE, [0, 1.2, 0], [0, 0, .06], [1.5, 2.6, 1.4]), part(coneGeo(5), SNOW, [.8, .8, .5], [0, 1, -.08], [1, 1.7, .95]), part(coneGeo(5), ICED, [-.9, .65, -.4], [0, 2, .1], [1, 1.4, 1]), Cyl(1.9, .16, 0, .08, 0, ICED, 9, 0, 0, 2)]);
ekind('icebreaker', 'Icebreaker', 'ships', 2.5, 2, () => [Rb(3.6, .62, 1.05, -.3, .36, 0, P.red, .15), ConX(.5, 1, 1.95, .42, 0, P.red, 1, 5), Rb(3.62, .1, 1.07, -.3, .66, 0, P.white, .04), Rb(1.1, .6, .85, .2, .98, 0, P.white, .06), Rb(.8, .4, .75, .25, 1.44, 0, P.white, .06), Rb(.82, .16, .77, .26, 1.5, 0, P.glass, .03), Cyl(.17, .6, -.65, 1.25, 0, P.yellow, 10), Cyl(.18, .1, -.65, 1.46, 0, P.ink, 10), Cyl(.03, .7, .1, 1.95, 0, P.dark, 5), Cyl(.42, .04, -1.6, .73, 0, STEELD, 14), Rb(.3, .01, .05, -1.6, .76, 0, P.white, .002), Rb(.05, .5, .05, 1.2, .95, 0, P.yellow, .01), Rb(.7, .05, .05, 1.45, 1.2, 0, P.yellow, .01, 0, 0, .3)]);

// the age of the dinosaurs
ekind('egg', 'Dinosaur egg', 'dinosaurs', .28, .5, () => [Ball(.21, .28, .21, 0, .29, 0, BONE), ...[[.15, .36, .1], [-.13, .4, .1], [.04, .24, -.19], [-.16, .2, -.05], [.1, .2, .17]].map(([x, y, z]) => Ball(.06, .06, .06, x, y, z, '#8fae5d')), Cyl(.27, .06, 0, .03, 0, '#a8834e', 9)]);
ekind('fern', 'Giant fern', 'plants', .55, .6, () => { const o = []; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, c = k % 2 ? '#5f8a45' : '#79a352'; o.push(part(PRIM.box, c, [Math.cos(a) * .16, .26, Math.sin(a) * .16], [0, -a, .95], [.44, .03, .13]), part(PRIM.box, c, [Math.cos(a) * .4, .4, Math.sin(a) * .4], [0, -a, -.25], [.3, .03, .1])); } return o; });
ekind('bones', 'Skeleton', 'dinosaurs', .75, .6, () => [CylX(.045, 1.15, -.1, .42, 0, BONE, 6), ...[-.4, -.15, .1, .35].map(x => Tor(.22, .03, x, .24, 0, BONE, 0, 10)).map((g, k) => g.rotateY(0)), Ball(.2, .13, .13, .62, .42, 0, BONE), Ball(.04, .05, .04, .68, .48, .11, P.ink), Ball(.04, .05, .04, .68, .48, -.11, P.ink)]);
ekind('raptor', 'Raptor', 'dinosaurs', .7, .95, () => [Ball(.28, .17, .15, 0, .5, 0, '#c9763c'), ConX(.12, .72, -.52, .55, 0, '#c9763c', -1, 7), Cyl(.07, .32, .27, .7, 0, '#c9763c', 7, 0, -.5, .11), Rb(.32, .13, .14, .46, .87, 0, '#d98a4c', .04), Rb(.2, .03, .12, .54, .82, 0, P.white, .01), ...[.09, -.09].flatMap(z => [Cyl(.05, .42, .02, .22, z, '#a85c2c', 6), Rb(.18, .04, .08, .07, .02, z, '#a85c2c', .01), Cyl(.02, .18, .28, .46, z, '#a85c2c', 5, 0, .7), Ball(.022, .022, .022, .45, .92, z * .8, P.ink)]), Rb(.4, .03, .05, -.02, .67, 0, P.deep, .01)]);
ekind('trice', 'Triceratops', 'dinosaurs', 1.2, 1.3, () => [Ball(.72, .42, .44, -.15, .66, 0, '#7f8f5a'), ConX(.24, .7, -1, .6, 0, '#7f8f5a', -1, 8), ...Legs([.25, -.55], .26, .13, .46, '#6b7a4a'), Cyl(.52, .08, .5, .98, 0, '#c98a4c', 12, 0, HP - .3), Cyl(.4, .1, .52, .96, 0, '#7f8f5a', 12, 0, HP - .3), Ball(.34, .24, .25, .78, .74, 0, '#8c9d64'), ConX(.12, .26, 1.13, .66, 0, '#c9b98a', 1, 6), part(coneGeo(6), BONE, [1.03, .98, 0], [0, 0, -.4], [.06, .24, .06]), ...[.16, -.16].flatMap(z => [part(coneGeo(6), BONE, [1.02, 1.12, z], [0, 0, -1], [.06, .52, .06]), Ball(.035, .035, .035, .96, .84, z * 1.4, P.ink)])]);
ekind('stego', 'Stegosaurus', 'dinosaurs', 1.25, 1.35, () => [Ball(.75, .42, .36, 0, .7, 0, '#5f8f86'), ConX(.2, .8, -.98, .6, 0, '#5f8f86', -1, 8), Cyl(.11, .4, .74, .58, 0, '#5f8f86', 7, 0, -1.2, .18), Ball(.2, .12, .12, .98, .5, 0, '#75a59b'), ...Legs([.38, -.42], .22, .1, .46, '#4b756d'), ...[[-.75, .3], [-.45, .42], [-.12, .5], [.2, .44], [.48, .3]].map(([x, h], k) => Fin([[x - h * .4, .68 + (2 - Math.abs(k - 2)) * .16], [x, .78 + (2 - Math.abs(k - 2)) * .16 + h * .8], [x + h * .4, .68 + (2 - Math.abs(k - 2)) * .16]], .06, 0, P.orange)), ...[.12, -.12].flatMap(z => [part(coneGeo(5), BONE, [-1.2, .74, z], [z * 6, 0, .5], [.04, .26, .04]), Ball(.025, .025, .025, 1.06, .56, z * .8, P.ink)])]);
ekind('trex', 'T. rex', 'dinosaurs', 1.55, 2.25, () => [Ball(.62, .45, .38, -.05, 1.15, 0, '#6f8a45'), ConX(.3, 1.35, -1, 1.12, 0, '#6f8a45', -1, 9), Ball(.36, .4, .29, .42, 1.42, 0, '#6f8a45'), Rb(.85, .34, .44, .88, 1.94, 0, '#7e9a50', .1), Rb(.68, .13, .38, .88, 1.63, 0, '#5c7438', .04), Rb(.62, .07, .36, .94, 1.75, 0, P.white, .01), ...[.26, -.26].flatMap(z => [Ball(.24, .32, .14, -.08, .86, z, '#5c7438'), Cyl(.09, .55, -.05, .34, z, '#5c7438', 7), Rb(.4, .1, .22, .1, .05, z, '#5c7438', .03), Cyl(.045, .3, .7, 1.24, z * .8, '#5c7438', 5, 0, .8), Ball(.06, .06, .04, .76, 2.02, z * .85, P.yellow), Ball(.03, .03, .03, .79, 2.02, z * .98, P.ink)]), ...[-.5, -.2, .1].map((x, k) => part(coneGeo(4), P.deep, [x, 1.56 + k * .06, 0], [0, 0, 0], [.09, .18, .05]))]);
ekind('ptero', 'Pterosaur', 'dinosaurs', 1.35, .7, () => [Ball(.36, .13, .13, 0, .4, 0, '#a5654a'), ...Wings([[.24, .08], [.3, .6], [.05, 1.35], [-.18, .7], [-.28, .08]], .035, .42, '#c98566'), Cyl(.05, .3, .36, .5, 0, '#a5654a', 6, 0, -.9), ConX(.09, .55, .76, .58, 0, P.yellow, 1, 6), ConX(.07, .4, .32, .68, 0, P.pink, -1, 5), Ball(.1, .09, .08, .5, .6, 0, '#a5654a'), Ball(.02, .02, .02, .55, .63, .07, P.ink), Ball(.02, .02, .02, .55, .63, -.07, P.ink), Rb(.3, .03, .04, -.42, .36, .06, '#a5654a', .01), Rb(.3, .03, .04, -.42, .36, -.06, '#a5654a', .01)]);
ekind('longneck', 'Long-necked dinosaur', 'dinosaurs', 2.5, 3.4, () => { const c = '#6e93a3', d = '#587a89', o = [Ball(1.1, .7, .66, -.3, 1.25, 0, c), ConX(.4, 1.7, -1.75, 1.15, 0, c, -1, 9), ...Legs([.35, -.95], .38, .2, .9, d)]; for (let k = 0; k < 6; k++) { const t = k / 5; o.push(Cyl(.2 - t * .07, .5, .7 + t * .85 - t * t * .15, 1.55 + t * 1.55, 0, c, 8, 0, -.62 + t * .3, .27 - t * .08)); } o.push(Ball(.3, .17, .18, 1.6, 3.3, 0, c), Ball(.14, .1, .14, 1.82, 3.24, 0, '#86a9b8'), Ball(.035, .035, .035, 1.7, 3.38, .14, P.ink), Ball(.035, .035, .035, 1.7, 3.38, -.14, P.ink), Ball(.75, .3, .5, -.25, .92, 0, '#a9c3cc')); return o; });

// the swamp
const CROC = '#5f7a3a', CROCD = '#435a2a';
ekind('reed', 'Reeds', 'plants', .26, 1, () => [[0, 0, .9], [.1, .06, .75], [-.09, .08, .8], [.04, -.11, .68], [-.08, -.07, .6]].flatMap(([x, z, h], k) => [Cyl(.012, h, x, h / 2, z, '#7f9a4a', 4), ...(k < 3 ? [Cyl(.032, .2, x, h - .06, z, '#7a4a2a', 6)] : [])]).concat([0, 1, 2, 3].map(k => part(PRIM.box, '#8fab55', [Math.cos(k * 1.6) * .11, .22, Math.sin(k * 1.6) * .11], [0, -k * 1.6, 1.1], [.44, .012, .05]))));
ekind('lily', 'Lily pad', 'plants', .45, .2, () => [Cyl(.42, .03, 0, .02, 0, '#6f9a4c', 10), Rb(.36, .034, .1, .26, .022, 0, '#4f6f3a', .01), Cyl(.1, .08, -.1, .08, .08, '#e8a0b0', 7, 0, 0, .04), Ball(.045, .05, .045, -.1, .13, .08, P.yellow)]);
ekind('frog', 'Frog', 'animals', .26, .32, () => [Ball(.18, .11, .14, 0, .12, 0, '#7dab45'), Ball(.12, .09, .13, .1, .18, 0, '#8dbb52'), ...[1, -1].flatMap(z => [Ball(.1, .06, .05, -.08, .07, z * .15, '#62893a'), Rb(.12, .02, .07, .02, .01, z * .19, '#62893a', .005), Rb(.09, .02, .06, .17, .01, z * .11, '#62893a', .005), Ball(.04, .045, .04, .12, .27, z * .07, P.white), Ball(.02, .025, .02, .15, .28, z * .075, P.ink)])]);
ekind('dragonfly', 'Dragonfly', 'animals', .4, .2, () => [CylX(.025, .5, -.12, .12, 0, '#c9402c', 5), Ball(.06, .05, .05, .16, .13, 0, '#c9402c'), Ball(.04, .04, .07, .22, .14, 0, P.ink), ...Wings([[.1, .02], [.16, .4], [.04, .4], [.02, .02]], .008, .15, '#dff0ee'), ...Wings([[-.02, .02], [-.04, .36], [-.15, .34], [-.1, .02]], .008, .14, '#dff0ee')]);
ekind('snake', 'Water snake', 'animals', .7, .3, () => { const o = []; for (let k = 0; k < 11; k++) { const x = -.62 + k * .11, r = .05 + .035 * Math.sin((k + 1) / 12 * Math.PI); o.push(Ball(.09, r, r, x, r, Math.sin(k * .95) * .13, k % 2 ? '#c9a23c' : '#55703a')); } o.push(Ball(.11, .055, .075, .62, .12, Math.sin(10 * .95) * .13, '#55703a'), Rb(.1, .01, .02, .74, .11, Math.sin(9.5) * .13, P.red, .002)); return o; });
ekind('heron', 'White egret', 'animals', .42, 1.2, () => [Ball(.26, .15, .13, 0, .66, 0, P.white), ConX(.08, .28, -.3, .64, 0, '#d9d3c4', -1, 5), ...[.05, -.05].map(z => Cyl(.014, .56, 0, .28, z, '#d98a2c', 4)), Cyl(.035, .34, .25, .86, 0, P.white, 6, 0, -.35), Cyl(.032, .2, .26, 1.06, 0, P.white, 6, 0, .35), Ball(.08, .06, .055, .26, 1.16, 0, P.white), ConX(.025, .26, .45, 1.15, 0, P.orange, 1, 5), Ball(.014, .014, .014, .3, 1.18, .045, P.ink), Ball(.014, .014, .014, .3, 1.18, -.045, P.ink)]);
ekind('capy', 'Capybara', 'animals', .55, .7, () => [Ball(.4, .24, .23, -.05, .38, 0, '#a9713f'), ...Legs([.18, -.26], .12, .05, .24, '#7d5230'), Rb(.32, .24, .24, .38, .54, 0, '#b57d49', .08), Rb(.05, .12, .16, .54, .52, 0, '#7d5230', .02), ...[1, -1].flatMap(z => [Ball(.03, .04, .025, .28, .69, z * .09, '#7d5230'), Ball(.018, .018, .018, .44, .6, z * .125, P.ink)])]);
ekind('deadLog', 'Driftwood', 'clutter', .75, .4, () => [CylX(.16, 1.35, 0, .16, 0, '#7a5a3c', 8, .19), CylX(.13, 1.37, 0, .16, 0, '#c9a273', 8), Cyl(.05, .3, .2, .38, .04, '#7a5a3c', 6, .3), Ball(.2, .05, .12, -.3, .33, 0, '#7f9a4a')]);
ekind('croc', 'Crocodile', 'animals', 1.15, .6, () => [Rb(1, .26, .44, -.05, .24, 0, CROC, .1), Rb(.86, .1, .4, -.05, .12, 0, '#b9b77a', .04), ConX(.2, 1, -1, .25, 0, CROC, -1, 7), Rb(.36, .24, .34, .55, .3, 0, CROC, .07), Rb(.56, .1, .26, .92, .32, 0, CROC, .04), Rb(.54, .06, .24, .9, .2, 0, CROCD, .03), ...[1, -1].flatMap(z => [Rb(.5, .05, .012, .92, .26, z * .125, P.white, .002), Ball(.07, .08, .06, .56, .44, z * .11, CROC), Ball(.03, .04, .03, .6, .46, z * .135, P.yellow), Ball(.03, .025, .03, 1.16, .38, z * .06, CROCD), Rb(.14, .16, .26, .32, .1, z * .28, CROCD, .03, z * -.4), Rb(.14, .16, .26, -.4, .1, z * .28, CROCD, .03, z * .4)]), ...[-1.2, -.95, -.7, -.45, -.2, .05, .28].flatMap((x, k) => (k < 3 ? [0] : [.1, -.1]).map(z => part(coneGeo(4), CROCD, [x, (k < 3 ? .32 + k * .03 : .4), z], [0, 0, 0], [.07, .12, .05])))]);
ekind('hippo', 'Hippo', 'animals', 1.05, 1.05, () => [Ball(.72, .42, .44, -.18, .56, 0, '#8d7788'), ...Legs([.2, -.56], .24, .13, .3, '#75616f'), Ball(.32, .28, .3, .52, .68, 0, '#8d7788'), Rb(.4, .3, .46, .8, .56, 0, '#a58d9c', .12), Rb(.03, .03, .3, 1, .5, 0, P.ink, .01), ...[1, -1].flatMap(z => [Ball(.05, .06, .04, .42, .97, z * .17, '#75616f'), Ball(.05, .05, .05, .62, .88, z * .17, '#8d7788'), Ball(.024, .024, .024, .66, .9, z * .18, P.ink), Ball(.035, .03, .035, .94, .72, z * .12, '#75616f'), Rb(.04, .1, .04, .98, .43, z * .14, P.white, .01)])]);
ekind('airboat', 'Airboat', 'ships', 1.15, 1.35, () => [Rb(2, .16, .9, 0, .12, 0, '#459e9b', .06), Rb(1.9, .03, .8, 0, .21, 0, P.cream, .01), Rb(.3, .3, .5, .2, .4, 0, P.pink, .05), Rb(.08, .36, .5, .04, .62, 0, P.pink, .03), Cyl(.05, .6, -.6, .5, 0, P.dark, 6), Tor(.45, .03, -.75, .78, 0, STEEL, 0, 14).rotateY(0), Rb(.3, .24, .24, -.5, .78, 0, STEELD, .03), Rb(.03, .8, .1, -.78, .78, 0, P.trunk, .01), Rb(.03, .1, .8, -.78, .78, 0, P.trunk, .01), Rb(.3, .5, .03, -.98, .78, .16, P.yellow, .01), Rb(.3, .5, .03, -.98, .78, -.16, P.yellow, .01)]);
ekind('mangrove', 'Mangrove', 'plants', 1.05, 2.2, () => { const o = [Cyl(.12, .9, 0, 1, 0, '#7a5a3c', 7, 0, 0, .15)]; for (let k = 0; k < 7; k++) { const a = k * Math.PI * 2 / 7; o.push(part(cyl(5), '#8a6846', [Math.cos(a) * .3, .33, Math.sin(a) * .3], [0, -a, .72], [.035, .8, .035])); } o.push(Ball(.75, .42, .7, 0, 1.65, 0, '#5f7f43'), Ball(.5, .32, .5, .4, 1.9, .2, '#6f9150'), Ball(.45, .3, .45, -.4, 1.85, -.25, '#7a9d58')); return o; });
ekind('stiltHut', 'Stilt house', 'houses', 1.45, 2.4, () => { const o = [Rb(2.1, .1, 1.7, 0, .8, 0, '#a8794a', .03), Rb(1.4, .8, 1.1, -.15, 1.25, 0, '#c29a62', .03), Gb(1.85, .7, 1.6, -.15, 1.62, 0, '#b98f45'), Rb(.03, .6, .36, .56, 1.15, 0, P.ink, .01), Rb(.4, .3, .03, -.2, 1.3, .56, P.glow, .01), Rb(.4, .3, .03, -.2, 1.3, -.56, P.glow, .01)]; for (const x of [.9, 0, -.9]) for (const z of [.7, -.7]) o.push(Cyl(.05, .8, x, .4, z, P.trunk, 6)); for (const z of [.12, -.12]) o.push(Rb(.05, 1.05, .04, 1.2, .42, z, P.trunk, .01, 0, 0, .5)); for (let k = 0; k < 4; k++) o.push(Rb(.04, .04, .28, 1.38 - k * .11, .14 + k * .2, 0, P.trunk, .01)); return o; });
ekind('willow', 'Ancient swamp tree', 'plants', 2, 4, () => { const o = [Cyl(.34, 2.2, 0, 1.1, 0, '#6b5139', 9, 0, 0, .62)]; for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; o.push(part(coneGeo(5), '#5c4530', [Math.cos(a) * .6, .24, Math.sin(a) * .6], [0, -a, .9], [.18, .9, .18])); } o.push(Ball(1.5, .75, 1.45, 0, 2.85, 0, '#5d7a45'), Ball(1, .6, 1, .6, 3.35, .3, '#6d8c50'), Ball(.9, .55, .9, -.7, 3.25, -.4, '#7a9a58')); for (let k = 0; k < 14; k++) { const a = k * Math.PI / 7, r = 1.3 + (k % 2) * .25, h = .8 + (k * 7 % 5) * .16; o.push(Rb(.12, h, .04, Math.cos(a) * r, 2.75 - h / 2, Math.sin(a) * r, k % 2 ? '#87a55e' : '#6d8c50', .01, -a)); } return o; });

// a place left long ago, small enough to swallow whole ('town' is the city's)
ekind('land', 'Whole region', 'giants', 1.7, 1.1, () => [Rb(3, .2, 3, 0, .1, 0, '#a89a6a', .2), part(coneGeo(6), '#9aa5a9', [-.7, .62, -.6], [0, 0, 0], [.62, .9, .62]), part(coneGeo(6), P.white, [-.7, .96, -.6], [0, 0, 0], [.21, .3, .21]), part(coneGeo(6), '#889498', [-.1, .46, -.9], [0, 1, 0], [.42, .6, .42]), part(DISC, '#4f97b5', [.6, .215, .5], [-HP, 0, .4], [.6, .4, 1]), ...[[-.9, .5], [-.5, .9], [-.2, .4], [-1, 1], [.8, -.6], [1.1, -.2], [.5, -.9]].map(([x, z]) => Co(.15, .42, x, .4, z, P.leafD, 6)), Bx(.24, .2, .2, .2, .3, 1.1, P.cream), Gb(.3, .14, .26, .2, .4, 1.1, P.pink), Bx(.24, .2, .2, 1.05, .3, .95, P.cream), Gb(.3, .14, .26, 1.05, .4, .95, P.pink)]);

/* ---------------- the places ----------------
   what: [kind, how many, scale, how it moves]. 'roll' drives (or walks) about on the ground and steers round things, 'fly' hovers and cruises.
   Sizes run from a mouthful for a ball that has just arrived (radius 1.8) to what only a ball about to leave can take (3.6).
   tiny: what a ball that starts here (radius .3) finds to eat, scaled down to fit it: light models only.
   A run can start in any of them. The city is the only one with a plan of its own; when it turns up later it is a place like the rest */
const EV_AT = [
  {name: 'City', say: 'Scooters, shophouses, even the Central Tower', sky: '#f0d6a0', land: '#ffffff', plate: '#b3b65d', deco: 'streets', what: [['tree', 34, 1], ['bush', 20, 1.4], ['scooter', 22, 1, 'roll'], ['taxi', 12, 1, 'roll'], ['carR', 12, 1, 'roll'], ['carW', 10, 1, 'roll'], ['bus', 8, 1, 'roll'], ['houseA', 14, 1], ['houseB', 14, 1], ['houseC', 12, 1], ['shop', 12, 1], ['dorm', 9, 1], ['cafe', 8, 1], ['office', 9, 1], ['office2', 8, 1], ['water', 4, 1], ['primary', 3, 1], ['central', 2, 1]]},
  {name: 'Air base', say: 'Tanks, planes and the Gustav gun', sky: '#f0cf9a', land: '#f7ecd8', plate: '#b9ad84', deco: 'base', tiny: ['crate', 'cone', 'can', 'bush'], what: [['crate', 40, 1], ['pine', 26, 1.1], ['tree', 22, 1.2], ['armyTent', 24, 1], ['armyTruck', 18, 1, 'roll'], ['tank', 26, 1, 'roll'], ['heli', 9, 1, 'fly'], ['jet', 14, 1], ['ctower', 5, 1], ['flats', 16, 1], ['hangar', 7, 1], ['airliner', 7, 1], ['gustav', 4, 1]]},
  {name: 'Megacity', say: 'Skyscrapers, stadiums, whole city blocks', sky: '#f3c48c', land: '#efdcc2', plate: '#a39a8a', deco: 'streets', tiny: ['cone', 'coin', 'cup', 'bin', 'bush'], what: [['flats', 34, .32], ['office', 26, .3], ['bus', 14, .7, 'roll'], ['airliner', 12, .34, 'fly'], ['sky1', 26, 1], ['sky2', 18, 1], ['block', 34, 1], ['twin', 11, 1], ['cargo', 7, 1], ['stadium', 6, 1]]},
  {name: 'Spaceport', say: 'Rockets, space shuttles, aircraft carriers', sky: '#e9a873', land: '#e8b98f', plate: '#c59a66', deco: 'pads', tiny: ['cone', 'can', 'crate'], what: [['sky1', 22, .42], ['block', 18, .3], ['gustav', 10, .2], ['airliner', 12, .2, 'fly'], ['dish', 20, 1], ['shuttle', 18, 1], ['rover', 14, 1, 'roll'], ['rocket', 18, 1], ['cargo', 7, .7], ['stadium', 5, .55], ['carrier', 7, 1]]},
  {name: 'Alien fleet', say: 'Spaceships, floating islands, space stations, a mothership', sky: '#b98a9c', land: '#a08aa8', plate: '#7d6b80', deco: 'rings', tiny: ['crystal', 'fighter', 'alien'], what: [['crystal', 34, .8], ['rocket', 16, .4], ['shuttle', 12, .5, 'fly'], ['fighter', 26, 1, 'fly'], ['ufo', 18, 1.1, 'fly'], ['town', 12, .9], ['ship', 14, 1, 'fly'], ['isle', 8, 1], ['station', 8, 1], ['mother', 6, 1, 'fly']]},
  {name: 'Swamp', say: 'Crocodiles, hippos, and ponds to roll into', sky: '#c9d0a0', land: '#b3bf86', plate: '#8b9150', deco: 'swamp', tiny: ['frog', 'reed', 'mushroom', 'flowerY'], what: [['lily', 34, .4, 'float'], ['lily', 30, 1.1, 'float'], ['duck', 14, 3, 'swim'], ['turtle', 12, 1, 'swim'], ['deadLog', 14, 1, 'float'], ['croc', 30, 1, 'swim'], ['croc', 9, 2, 'swim'], ['hippo', 16, 1.2, 'swim'], ['airboat', 8, 1, 'swim'], ['reed', 44, 1.3], ['frog', 26, 1.6], ['snake', 16, 1, 'roll'], ['heron', 20, 1.1], ['capy', 20, 1, 'roll'], ['dragonfly', 16, 1.2, 'fly'], ['croc', 12, 1.2, 'roll'], ['mangrove', 34, 1], ['stiltHut', 12, 1], ['willow', 16, 1], ['willow', 6, 1.5]]},
  {name: 'Solar System', say: 'Asteroids, the Earth, Saturn, even the Sun', sky: '#33283f', land: '#4e4560', plate: '#453a52', deco: 'orbits', tiny: ['asteroid', 'star', 'comet'], what: [['asteroid', 34, .4], ['asteroid', 22, 1.1], ['comet', 18, .9, 'fly'], ['moon', 26, 1], ['ship', 12, .4, 'fly'], ['mars', 16, 1], ['earth', 10, 1], ['saturn', 8, 1], ['jupiter', 5, 1], ['sun', 3, 1]]},
  {name: 'Sea of galaxies', say: 'Black holes, nebulas and whole galaxies', sky: '#1f1a30', land: '#3a3450', plate: '#2c2540', deco: 'stars', tiny: ['star', 'nebula', 'comet'], what: [['star', 48, .9], ['earth', 12, .35], ['saturn', 12, .35], ['sun', 14, .3], ['nebula', 18, 1], ['hole', 12, 1], ['galaxy', 14, 1], ['galaxy2', 8, 1]]},
  {name: 'Desert', say: 'Camels, oases, pyramids and the Sphinx', sky: '#f4cf8e', land: '#f3cf8c', plate: '#dcb670', deco: 'blots', blots: [[46, 3, 9, .35, '#e6c583'], [30, 2, 6, .3, '#cfa65e']], tiny: ['cactus', 'vase', 'rock', 'bones'], what: [['cactus', 40, 1.1], ['rock', 24, 1.2], ['vase', 14, 1.8], ['palm', 24, 1], ['bones', 12, 1], ['camel', 36, 1, 'roll'], ['desertTent', 20, 1], ['oasis', 9, 1], ['mesa', 9, 1], ['pyramid', 12, 1], ['pyramid', 5, 1.6], ['sphinx', 7, 1.1]]},
  {name: 'Theme park', say: 'Ferris wheels, roller coasters, circus tents', sky: '#f6c7b0', land: '#dfe6b4', plate: '#a9b96a', deco: 'park', tiny: ['balloons', 'cup', 'gift', 'flowerY', 'coin'], what: [['balloons', 40, 1.2], ['tree', 26, 1], ['iceTruck', 16, 1, 'roll'], ['cart', 12, 1.2], ['teacup', 16, 1], ['carousel', 14, 1], ['hotAir', 14, 1, 'fly'], ['circus', 12, 1], ['ferris', 13, 1], ['ferris', 5, 1.9], ['castle', 7, 1.1], ['coaster', 8, 1.1]]},
  {name: 'Surface of the Moon', say: 'Aliens, rovers, lunar landers', sky: '#2c2a3c', land: '#8f8c93', plate: '#b5b1a8', deco: 'craters', holes: ['#c8c4bb', '#97938b'], tiny: ['moonrock', 'moonFlag', 'alien', 'astro'], what: [['moonrock', 32, 1.2], ['alien', 44, 1.2, 'roll'], ['astro', 18, 1.3, 'roll'], ['moonFlag', 12, 1.3], ['rover', 16, 1, 'roll'], ['alienBig', 18, 1, 'roll'], ['ufo', 14, 1, 'fly'], ['lander', 16, 1], ['moonbase', 14, 1], ['dish', 8, 1.2], ['moonbase', 6, 2], ['ufo', 5, 2.6, 'fly']]},
  {name: 'Pine forest', say: 'Bears, deer, log cabins, ancient pines', sky: '#dfe0b4', land: '#c3d3a0', plate: '#8a9a55', deco: 'blots', blots: [[40, 3, 9, .8, '#7d8f4c'], [24, 1.5, 4, .7, '#9caa64'], [7, 2.5, 5, .7, '#6fa3ae']], tiny: ['mushroom', 'flowerY', 'bush', 'pine'], what: [['mushroom', 30, 1.3], ['pine', 40, 1.2], ['pine2', 30, 1.6], ['logs', 14, 1], ['campfire', 12, 1], ['deer', 24, 1.1, 'roll'], ['bear', 24, 1.1, 'roll'], ['cabin', 18, 1], ['lookout', 10, 1], ['giantPine', 26, 1], ['giantPine', 10, 1.8], ['mount', 7, 1.4]]},
  {name: 'Sea and islands', say: 'Whales, pirate ships, lighthouses', sky: '#bfe0dc', land: '#a9d3d0', plate: '#4f9fb0', deco: 'blots', blots: [[26, 4, 10, .6, '#5dacba'], [16, 3, 7, .5, '#4692a5']], dash: [230, .9, .1, '#a8d8dd'], tiny: ['fish', 'duck', 'buoy', 'turtle'], what: [['fish', 34, 2], ['buoy', 20, 1.2], ['turtle', 22, 1, 'roll'], ['shark', 24, 1, 'roll'], ['sail', 24, 1, 'roll'], ['subm', 12, 1, 'roll'], ['beacon', 10, 1], ['whale', 14, 1, 'roll'], ['pirate', 12, 1, 'roll'], ['palmIsle', 13, 1], ['cargo', 6, 1.2, 'roll']]},
  {name: 'Arctic', say: 'Penguins, polar bears, icebreakers', sky: '#d5e8ec', land: '#e2f0f4', plate: '#e8f1f0', deco: 'blots', blots: [[34, 3, 9, .6, '#f6faf8'], [18, 2, 5, .6, '#c9e2e8'], [8, 2.5, 5, .7, '#8ec0cf']], dash: [90, 5, .07, '#bcd9e1'], tiny: ['iceCube', 'penguin', 'snowPine'], what: [['iceCube', 26, 1.3], ['penguin', 46, 1.5, 'roll'], ['snowman', 18, 1.1], ['snowPine', 34, 1], ['seal', 18, 1], ['sled', 12, 1, 'roll'], ['polar', 24, 1.1, 'roll'], ['igloo', 24, 1], ['mount', 6, 1], ['iceberg', 16, 1], ['iceberg', 5, 1.7], ['icebreaker', 7, 1.1]]},
  {name: 'Age of dinosaurs', say: 'T. rexes, long-necked dinosaurs, volcanoes', sky: '#e8b488', land: '#c9b583', plate: '#8f9a4f', deco: 'blots', blots: [[34, 3, 8, .7, '#a08f55'], [24, 2, 6, .7, '#7a8a45'], [6, 3, 6, .6, '#5f98a0'], [5, 2, 4, .7, '#d9713a']], tiny: ['egg', 'fern', 'rock', 'flowerY'], what: [['egg', 34, 1.4], ['fern', 34, 1.1], ['palm', 24, 1.1], ['bones', 12, 1.1], ['raptor', 26, 1, 'roll'], ['trice', 18, 1, 'roll'], ['stego', 16, 1, 'roll'], ['ptero', 14, 1, 'fly'], ['trex', 16, 1, 'roll'], ['volcano', 9, 1], ['longneck', 11, 1, 'roll'], ['volcano', 4, 1.6]]}
];
/* The order is a shuffled bag: all fifteen once in any order, then the bag is shuffled again, so a place only comes back
   once every other one has been seen. EV.order holds what has been drawn so far; EV.force fixes the first few (tests) */
const everDraw = () => { const bag = EV_AT.map((_, k) => k); for (let k = bag.length - 1; k > 0; k--) { const j = Math.random() * (k + 1) | 0; [bag[k], bag[j]] = [bag[j], bag[k]]; } return bag; };
function evAt(n) {
  while (EV.order.length <= n) { const bag = everDraw(), last = EV.order[EV.order.length - 1]; if (bag[0] === last) { bag[0] = bag[7]; bag[7] = last; } EV.order.push(...bag); }   // never the same one twice running
  return EV_AT[EV.order[n]];
}
const everWild = () => EVER && (EV.n > 0 || !EV.town);   // anywhere but in the streets of the city a run can start in
// before the city is built: draw the order; a run that starts anywhere else needs no city at all
function everPlan() {
  const f = EV.force || []; EV.order = f.length ? [...f, ...everDraw().filter(k => !f.includes(k))] : everDraw();
  return EV.order[0] ? {bare: true, lay: genLayout(), kept: [], start: [0, 0], startCell: 0, ponds: [], plazas: [], primaryCells: []} : undefined;
}
// after it: the ground and the things of the place the run starts in
function everBegin() {
  EV.town = EV.order[0] === 0; if (EV.town) return;
  const a = evAt(0); everTintInit(); everSky(a, a, 1); EV.plates.push(everPlate(0)); everFill(a, true);
}

/* ---------------- water ----------------
   The swamp has real lakes: basins dug into its ground, and a water surface that is a small simulation. The surface is a grid
   of columns that pull on their neighbours (the wave equation), so whatever moves in it makes waves that spread, meet and come
   back from the banks. A ball pushes aside as much water as the part of it below the surface takes up, and is carried by
   just that much (Archimedes): it dives in, bobs up, floats, and rolls out over the bank. Drops of a splash fly, fall and make
   rings of their own. All of it is worked out in the plate's own units, so a swamp left behind (scaled down) goes on as it was */
const WT_D = 1.7, WT_Y = -.12, WT_C = 5.5, WT_G = 16, WT_RHO = .58;   // how deep, the level at rest, how fast waves run, gravity, the ball's density (water = 1)
const WT_COL = ['#4f7f66', '#a9cfae'], WT_DROPS = LITE ? 40 : 90;
const wetBed = (lakes, x, z) => { let t = 0; for (const [cx, cz, r, p] of lakes) { const d = Math.hypot(x - cx, z - cz); if (d > r * 1.2) continue; const a = Math.atan2(z - cz, x - cx), u = Math.min(1, (r * (1 + .1 * Math.sin(3 * a + p) + .06 * Math.sin(5 * a + 2 * p)) - d) / 4); if (u > 0) t = Math.max(t, u * u * (3 - 2 * u)); } return -WT_D * t; };
// where the lakes are: each is two or three rounds run together. A run that starts here gets one a short roll away
function everLakes(start) {
  const lakes = [], inner = H / EV_F + 2, ok = (x, z, r) => { const far = Math.max(Math.abs(x), Math.abs(z)); return far + r * 1.2 < H - 1.5 && (start ? Math.hypot(x, z) - r * 1.2 > 2.6 : far - r * 1.2 > inner); };
  const add = (x, z, r) => { if (!ok(x, z, r)) return false; lakes.push([x, z, r, rnd(0, 6)]); return true; };
  if (start) { const a = rnd(0, 6.28); add(Math.cos(a) * 10, Math.sin(a) * 10, 6); add(Math.cos(a) * 16, Math.sin(a) * 16, 7); }
  for (let t = 0, n = 0; t < 400 && n < (start ? 9 : 10); t++) {
    const r = rnd(6, 11), x = rnd(-H, H), z = rnd(-H, H); if (lakes.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + r + 5) || !add(x, z, r)) continue; n++;
    for (let k = 0; k < 2; k++) { const a = rnd(0, 6.28); add(x + Math.cos(a) * r * .9, z + Math.sin(a) * r * .9, r * rnd(.6, .85)); }
  }
  return lakes;
}
// the ground with its basins, and the surface: added to the plate's group g
function everWater(g, start) {
  const lakes = everLakes(start), dx = LITE ? 1 : .6, N = Math.round(L / dx) + 1, bed = new Float32Array(N * N), at = k => -H + k * dx;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) bed[j * N + i] = wetBed(lakes, at(i), at(j));
  { const st = LITE ? 1.6 : 1, M = Math.round(L / st), ce = L / M, pos = [], col = [], nor = [], tri = [], C = ['#7f8849', '#949657'].map(lin), mud = lin('#6b5a3a'), deep = lin('#3d4a35'), c = new THREE.Color(), P0 = k => -H + k * ce;
    for (let j = 0; j <= M; j++) for (let i = 0; i <= M; i++) {
      const x = P0(i), z = P0(j), y = wetBed(lakes, x, z), gx = (wetBed(lakes, x + .4, z) - wetBed(lakes, x - .4, z)) / .8, gz = (wetBed(lakes, x, z + .4) - wetBed(lakes, x, z - .4)) / .8, l = Math.hypot(gx, 1, gz);
      c.copy(C[0]).lerp(C[1], .5 + .3 * Math.sin(x * .23 + 1) * Math.sin(z * .19) + .15 * Math.sin(x * .9 + z * .4) * Math.sin(z * .8)).lerp(mud, Math.min(1, -y / .35)).lerp(deep, Math.max(0, Math.min(1, (-y - .3) / 1.2)));
      pos.push(x, y, z); nor.push(-gx / l, 1 / l, -gz / l); col.push(c.r, c.g, c.b); if (i < M && j < M) { const a = j * (M + 1) + i, b = a + M + 1; tri.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ge.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); ge.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); ge.setIndex(tri); const m = new THREE.Mesh(ge, MAT); m.receiveShadow = !LITE; g.add(m);
    g.add(new THREE.Mesh(merge([[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => Bx(b ? L + .4 : .4, 2.4, a ? L + .4 : .4, a * H, -1.21, b * H, '#6f6a42'))), MAT)); }
  // the surface: only the squares that have water in them (one more all round goes under the bank)
  const vid = new Int32Array(N * N).fill(-1), nodes = [], idx = [], wet = [], node = i => vid[i] < 0 ? (vid[i] = nodes.push(i) - 1) : vid[i];
  for (let j = 1; j < N - 2; j++) for (let i = 1; i < N - 2; i++) { const a = j * N + i; let near = false; for (const q of [a, a + 1, a + N, a + N + 1, a - 1, a - N, a + 2, a + 2 * N]) if (bed[q] < -.001) near = true; if (near) { const [p, q, r, s] = [a, a + N, a + 1, a + N + 1].map(node); idx.push(p, q, r, r, q, s); } }
  for (const i of nodes) if (bed[i] < WT_Y) wet.push(i);
  const n = nodes.length, geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  nodes.forEach((i, k) => { pos[k * 3] = at(i % N); pos[k * 3 + 1] = WT_Y; pos[k * 3 + 2] = at(i / N | 0); nor[k * 3 + 1] = 1; });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(idx);
  const mat = stdMat({vertexColors: true, transparent: true, opacity: .8, roughness: .32}), mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = !LITE; mesh.renderOrder = 1; g.add(mesh);
  const isWet = new Uint8Array(N * N); wet.forEach(i => { isWet[i] = 1; });
  const drops = new THREE.InstancedMesh(PRIM.ico, stdMat({color: lin('#cfe6d4')}), WT_DROPS); drops.frustumCulled = false; drops.count = 0; world.add(drops);
  const W = {g, lakes, dx, N, bed, wet, isWet, nodes, mesh, h: new Float32Array(N * N), v: new Float32Array(N * N), was: new Float32Array(N * N), now: new Float32Array(N * N), wasL: [], nowL: [], drops, fly: []};
  everWaterDraw(W); return W;
}
function everDry() { const W = EV.water; if (!W) return; world.remove(W.drops); W.drops.material.dispose(); W.drops.dispose(); W.mesh.material.dispose(); EV.water = null; }
// a value of one of the grids at a place on the map (0 off the plate)
function wetAt(W, grid, x, z) {
  const k = W.g.scale.x, fx = (x / k + H) / W.dx, fz = (z / k + H) / W.dx, i = Math.floor(fx), j = Math.floor(fz), N = W.N; if (!(i >= 0 && j >= 0 && i < N - 1 && j < N - 1)) return 0;
  const a = j * N + i, u = fx - i, w = fz - j; return (grid[a] * (1 - u) + grid[a + 1] * u) * (1 - w) + (grid[a + N] * (1 - u) + grid[a + N + 1] * u) * w;
}
const wetDepth = (x, z) => EV.water ? -wetAt(EV.water, EV.water.bed, x, z) * EV.water.g.scale.x : 0;   // 0 on dry land
const wetTop = (x, z) => (WT_Y + wetAt(EV.water, EV.water.h, x, z)) * EV.water.g.scale.x;                // the height of the surface
// water pushed down at one column comes up at another: none is lost
const wetPush = (W, a, b, p) => { if (W.isWet[a] && W.isWet[b]) { W.v[a] -= p; W.v[b] += p; } };
// something hits the surface: a ring, and drops thrown up. p: how hard, about 0 to 2
function everSplash(x, z, r, p, drops = true) {
  const W = EV.water, k = W.g.scale.x, i = Math.round((x / k + H) / W.dx), j = Math.round((z / k + H) / W.dx), a = j * W.N + i; for (const q of [a + 2, a - 2, a + 2 * W.N, a - 2 * W.N]) wetPush(W, a, q, p * .5);
  if (drops && !CALM) for (let q = Math.round(4 + p * (LITE ? 6 : 12)); q > 0 && W.fly.length < WT_DROPS; q--) { const t = rnd(0, 6.28), s = rnd(.5, 1.6) * (.6 + p) * Math.sqrt(.4 + r); W.fly.push({x: x + Math.cos(t) * r * .8, z: z + Math.sin(t) * r * .8, y: .05, vx: Math.cos(t) * s, vz: Math.sin(t) * s, vy: rnd(2, 4.2) * (.5 + p * .5) * Math.sqrt(.4 + r), s: rnd(.03, .08) * (.7 + r)}); }
}
// a ball over a lake (or its banks): how high it rides. lift: how far its underside is from the flat ground
function everSwim(e, dt, playing) {
  const W = EV.water, r = e.r, bed = (x, z) => -wetDepth(x, z); let floor = bed(e.x, e.z) + r; const on = floor < r - 1e-4;
  if (!on && !e.wet && Math.abs(e.lift || 0) < .01) { e.lift = e.vy = 0; return; }
  for (let k = 0; k < 8; k++) { const c = Math.cos(k * Math.PI / 4) * r, s = Math.sin(k * Math.PI / 4) * r; floor = Math.max(floor, bed(e.x + c * .6, e.z + s * .6) + r * .8, bed(e.x + c * .95, e.z + s * .95) + r * .31); }   // a big ball rests on the banks
  const top = wetTop(e.x, e.z), d = on ? Math.max(0, Math.min(1, (top - (e.lift || 0)) / (2 * r))) : 0, sub = d * d * (3 - 2 * d);   // the share of a sphere below the surface
  e.vy = (e.vy || 0) + (WT_G * (sub / WT_RHO - 1) - e.vy * sub * 3.2) * dt; let y = (e.lift || 0) + r + e.vy * dt;
  const eps = Math.max(.3, r * .4), gx = (bed(e.x + eps, e.z) - bed(e.x - eps, e.z)) / (2 * eps), gz = (bed(e.x, e.z + eps) - bed(e.x, e.z - eps)) / (2 * eps);
  if (y <= floor) { y = floor; if (e.vy < 0) e.vy *= -.15; if (r < 2) { e.vx -= WT_G * .22 * gx * dt; e.vz -= WT_G * .22 * gz * dt; } }   // on the bottom: down the bank it goes
  if (sub > 0) {   // the water holds you back, and the waves push
    const f = Math.min(.5, sub * 1.1 * dt); e.vx -= e.vx * f; e.vz -= e.vz * f;
    const wx = (wetTop(e.x + eps, e.z) - wetTop(e.x - eps, e.z)) / (2 * eps), wz = (wetTop(e.x, e.z + eps) - wetTop(e.x, e.z - eps)) / (2 * eps); e.vx -= WT_G * .5 * sub * wx * dt; e.vz -= WT_G * .5 * sub * wz * dt;
  }
  const sp = Math.hypot(e.vx, e.vz);
  if (sub > .04 && !e.wet) { e.wet = true; const p = Math.min(1.6, (sp + Math.abs(e.vy)) * .22); everSplash(e.x, e.z, r, p); if (e.isPlayer && playing) { sfx.splash(p); buzz(15); } }
  else if (sub <= 0 && e.wet) e.wet = false;
  if (e.wet && sp > 1.6 && Math.random() < dt * sp * 2) everSplash(e.x + e.vx / sp * r * .8, e.z + e.vz / sp * r * .8, r * .3, .12);   // spray off the bow
  e.lift = y - r;
}
// once a frame
function everWaves(dt) {
  const W = EV.water; if (!W) return; const {h, v, N, dx, wet, isWet, was, now} = W, k = W.g.scale.x; if (k < .12) { if (W.fly.length) W.fly = []; W.drops.count = 0; return; }
  // water pushed aside by the balls: what is below the surface over each column, against the frame before
  W.nowL.length = 0;
  for (const e of [B, ...rivals]) {
    if (!e.wet || e.alive === false) continue; const r = e.r / k, cx = (e.x / k + H) / dx, cz = (e.z / k + H) / dx, cy = ((e.lift || 0) + e.r) / k, R = r / dx, put = (a, b) => { if (!isWet[a] || b <= 0) return; if (!now[a]) W.nowL.push(a); now[a] = Math.max(now[a], b); };
    if (R < 1) { const top = WT_Y + wetAt(W, h, e.x, e.z), d = Math.max(0, Math.min(1, (top - cy + r) / (2 * r))); const vol = 10 * r * r * r * d * d * (3 - 2 * d) / (dx * dx), i = Math.floor(cx), j = Math.floor(cz), u = cx - i, w = cz - j; put(j * N + i, vol * (1 - u) * (1 - w)); put(j * N + i + 1, vol * u * (1 - w)); put((j + 1) * N + i, vol * (1 - u) * w); put((j + 1) * N + i + 1, vol * u * w); continue; }
    for (let j = Math.max(0, Math.ceil(cz - R)); j <= Math.min(N - 1, cz + R); j++) for (let i = Math.max(0, Math.ceil(cx - R)); i <= Math.min(N - 1, cx + R); i++) { const q = r * r - ((i - cx) ** 2 + (j - cz) ** 2) * dx * dx; if (q <= 0) continue; const half = Math.sqrt(q), a = j * N + i; put(a, Math.min(2 * half, WT_Y + h[a] - (cy - half), WT_D)); }
  }
  const lim = x => Math.max(-.7, Math.min(.7, x));
  for (const a of W.nowL) h[a] = lim(h[a] + (now[a] - was[a]) * .5);
  for (const a of W.wasL) if (!now[a]) h[a] = lim(h[a] - was[a] * .5);
  for (const a of W.wasL) was[a] = 0; for (const a of W.nowL) { was[a] = now[a]; now[a] = 0; } [W.wasL, W.nowL] = [W.nowL, W.wasL];
  if (Math.random() < dt * 5) { const a = wet[Math.random() * wet.length | 0]; if (a !== undefined) wetPush(W, a, a + 1, rnd(.3, .9)); }   // something always stirs down there
  const n = Math.max(1, Math.min(4, Math.ceil(dt * 60))), t = Math.min(dt, 1 / 15) / n, c2 = WT_C * WT_C / (dx * dx) * t, dampV = 1 - .55 * t, dampH = 1 - .3 * t;
  for (let s = 0; s < n; s++) {
    for (let q = 0; q < wet.length; q++) { const a = wet[q], y = h[a]; v[a] = (v[a] + c2 * ((isWet[a - 1] ? h[a - 1] : y) + (isWet[a + 1] ? h[a + 1] : y) + (isWet[a - N] ? h[a - N] : y) + (isWet[a + N] ? h[a + N] : y) - 4 * y)) * dampV; }
    for (let q = 0; q < wet.length; q++) { const a = wet[q]; h[a] = lim((h[a] + v[a] * t) * dampH); }
  }
  W.fly = W.fly.filter(d => { d.vy -= WT_G * dt; d.x += d.vx * dt; d.z += d.vz * dt; d.y += d.vy * dt; if (d.y > -.1) return true; if (wetDepth(d.x, d.z) > .1) everSplash(d.x, d.z, 0, .25, false); return false; });
  W.fly.forEach((d, i) => { _m4.makeScale(d.s, d.s, d.s); _m4.setPosition(d.x, d.y, d.z); W.drops.setMatrixAt(i, _m4); }); W.drops.count = W.fly.length; W.drops.instanceMatrix.needsUpdate = true;
  everWaterDraw(W);
}
const WT_A = lin(WT_COL[0]), WT_B = lin(WT_COL[1]);
function everWaterDraw({nodes, h, N, dx, isWet, mesh}) {
  const {position: p, color: c, normal: m} = mesh.geometry.attributes;
  for (let k = 0; k < nodes.length; k++) {
    const a = nodes[k], y = isWet[a] ? h[a] : (isWet[a - 1] ? h[a - 1] : isWet[a + 1] ? h[a + 1] : isWet[a - N] ? h[a - N] : isWet[a + N] ? h[a + N] : 0), gx = (h[a + 1] - h[a - 1]) / (2 * dx), gz = (h[a + N] - h[a - N]) / (2 * dx), f = Math.min(1, Math.max(0, y * 2 + Math.hypot(gx, gz) * 2)), j = k * 3;
    p.array[j + 1] = WT_Y + y; c.array[j] = WT_A.r + (WT_B.r - WT_A.r) * f; c.array[j + 1] = WT_A.g + (WT_B.g - WT_A.g) * f; c.array[j + 2] = WT_A.b + (WT_B.b - WT_A.b) * f;   // crests and slopes catch the light
    const l = 1 / Math.hypot(gx, 1, gz); m.array[j] = -gx * l; m.array[j + 1] = l; m.array[j + 2] = -gz * l;
  }
  p.needsUpdate = c.needsUpdate = m.needsUpdate = true;
}
// the ground of the places after a swamp has a hole where the swamp is, or it would lie over the lakes
const WT_CUT = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => new THREE.Plane(new THREE.Vector3(a, 0, b), 0)); let cutMat = null;
function everCut() { const w = EV.water && EV.water.g.scale.x > .1 ? H * EV.water.g.scale.x - .1 : -1; WT_CUT.forEach(p => { p.constant = -w; }); }
function everCutMat() { if (!cutMat) { cutMat = MAT.clone(); cutMat.clippingPlanes = WT_CUT; cutMat.clipIntersection = true; } renderer.localClippingEnabled = true; return cutMat; }
const SINK = {croc: .2, hippo: .3, turtle: .1, airboat: .06, deadLog: .14, duck: .02, fish: .1};   // how deep swimmers lie, at scale 1

// the ground of a new place: a slab like the city's, with something drawn on it. The drawings in the middle stay below .03: the
// place before lies there, on top, and nothing may show through it
function everPlate(n) {
  const a = evAt(n), parts = [], y = .012, F = (x, z, w, d, c, ang = 0, up = 0) => parts.push(flat(x, z, w, d, y + up, c, ang));
  parts.push(flat(0, 0, L - .4, L - .4, 0, a.plate));
  const W = '#f8f1e2', ringAt = (x, z, r0, r1, c) => { const g = new THREE.RingGeometry(r0, r1, 40); parts.push(part(g, c, [x, y, z], [-HP, 0, 0], [1, 1, 1])); g.dispose(); };
  if (a.deco === 'base') { for (const s of [-1, 1]) { F(s * 42, 0, 9, 104, '#7f7768'); for (let z = -48; z <= 48; z += 6) F(s * 42, z, .5, 3, W, 0, .012); for (const e of [-1, 1]) for (let q = -3; q <= 3; q++) F(s * 42 + q * 1.1, e * 49.5, .6, 3, W, 0, .012); F(0, s * 40, 72, 5, '#8c8372'); for (let x = -33; x <= 33; x += 6) F(x, s * 40, 3, .3, P.yellow, 0, .012); F(0, s * 52, 116, .16, '#5c4a3a', 0, .02); F(0, s * 53.2, 116, .16, '#5c4a3a', 0, .02); for (let x = -57; x <= 57; x += 1.6) F(x, s * 52.6, .5, 2, '#805a38', 0, .01); } for (const [x, z] of [[-30, -30], [30, 30], [-30, 30], [30, -30]]) { parts.push(disc(x, z, 2.6, 2.6, y, '#8c8372')); ringAt(x, z, 2.1, 2.35, W); F(x - .7, z, .35, 2, W, 0, .012); F(x + .7, z, .35, 2, W, 0, .012); F(x, z, 1.4, .35, W, 0, .012); } }
  else if (a.deco === 'streets') for (let k = -55; k <= 55; k += 11) { F(k, 0, 2.4, L - .4, '#7d6f60'); F(0, k, L - .4, 2.4, '#7d6f60', 0, .004); for (let q = -57; q <= 57; q += 3) { F(k, q, .14, 1.3, W, 0, .014); F(q, k, 1.3, .14, W, 0, .014); } }
  else if (a.deco === 'pads') { for (const [x, z] of [[-42, -42], [42, 42], [-42, 42], [42, -42], [0, 44], [0, -44], [44, 0], [-44, 0]]) { parts.push(disc(x, z, 7, 7, y, '#a97c4f')); ringAt(x, z, 5.6, 6.1, W); ringAt(x, z, 2.6, 2.9, P.pink); } }
  else if (a.deco === 'rings') for (let r = 8; r < 58; r += 7) ringAt(0, 0, r, r + .35, r % 2 ? '#8fd0c6' : '#a58fb0');
  else if (a.deco === 'craters') for (let k = 0; k < 46; k++) { const x = rnd(-54, 54), z = rnd(-54, 54), r = rnd(.8, 4); parts.push(part(DISC, a.holes[0], [x, y + k * .0001, z], [-HP, 0, 0], [r * 1.18, r * 1.18, 1]), part(DISC, a.holes[1], [x, y + .012 + k * .0001, z], [-HP, 0, 0], [r, r, 1])); }
  else if (a.deco === 'orbits') { for (let r = 12; r < 59; r += 9) ringAt(0, 0, r, r + .22, '#7a6a90'); for (let k = 0; k < 160; k++) F(rnd(-58, 58), rnd(-58, 58), .22, .22, k % 3 ? W : P.yellow, .78); }
  else if (a.deco === 'stars') for (let k = 0; k < 420; k++) { const q = rnd(.12, .36); F(rnd(-58, 58), rnd(-58, 58), q, q, k % 4 ? W : k % 8 ? '#8fd0c6' : '#ffb000', .78); }
  else if (a.deco === 'park') { for (const r of [15, 36]) { const g = new THREE.RingGeometry(r - 1.3, r + 1.3, 48); parts.push(part(g, '#ecd9b4', [0, y, 0], [-HP, 0, 0], [1, 1, 1])); g.dispose(); } for (let k = 0; k < 8; k++) { const q = k * Math.PI / 4; F(Math.cos(q) * 36, Math.sin(q) * 36, 46, 2.2, '#ecd9b4', -q, .006); } if (!n) parts.push(disc(0, 0, 5, 5, y + .012, '#ecd9b4'), disc(0, 0, 3.6, 3.6, y + .024, '#d98a6a')); for (let k = 0; k < 60; k++) { const q = rnd(0, 6.28), r = pick(n ? [40, 42, 46, 49, 52] : [24, 26, 28, 46, 49, 52]) + rnd(-1, 1), x = Math.cos(q) * r, z = Math.sin(q) * r; parts.push(disc(x, z, 1.1, .8, y + .02 + k * .0003, ['#e36338', '#e6b237', '#e8a0b0', '#f8f1e2'][k % 4], q)); } }
  else if (a.deco === 'blots') { let k = 0; for (const [n, r0, r1, flatness, c] of a.blots) for (let q = 0; q < n; q++) { const r = rnd(r0, r1), lim = H - r - 1; parts.push(disc(rnd(-lim, lim), rnd(-lim, lim), r, r * flatness * rnd(.8, 1.2), .008 + k++ * .00015, c, a.name === 'Desert' ? rnd(-.25, .25) : rnd(0, 3))); } if (a.dash) { const [n, w, d, c] = a.dash; for (let q = 0; q < n; q++) F(rnd(-54, 54), rnd(-54, 54), w * rnd(.6, 1.4), d, c, w > 2 ? rnd(0, 3) : rnd(-.2, .2), .014); } }
  const g = new THREE.Group(), swamp = a.deco === 'swamp', mat = EV.water && !swamp ? everCutMat() : MAT, top = new THREE.Mesh(merge(parts), mat), slab = new THREE.Mesh(rboxGeo(L + .8, 2.4, L + .8, 1.2).clone(), mat);
  { const ge = slab.geometry, c = lin(a.plate).multiplyScalar(.72), col = new Float32Array(ge.attributes.position.count * 3); for (let k = 0; k < col.length; k += 3) { col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b; } ge.setAttribute('color', new THREE.BufferAttribute(col, 3)); ge.computeVertexNormals(); }
  top.receiveShadow = slab.receiveShadow = !LITE; slab.position.y = -1.22 - (swamp ? 1.9 : 0); if (swamp) { everDry(); EV.water = everWater(g, !n); top.geometry.dispose(); g.add(slab); } else g.add(top, slab); g.position.y = -.05; world.add(g); return {g, k: 1, a};
}
const everDropPlate = p => { if (EV.water && EV.water.g === p.g) everDry(); world.remove(p.g); p.g.children.forEach(m => m.geometry.dispose()); };

// everything back to the city as it was (every new city starts here, whatever the mode)
function everReset() {
  $('#sz').classList.remove('long'); EV.n = 0; EV.t = 1; EV.town = true; EV.wait = []; EV.melt = []; EV.meltIm = []; everDry(); EV.plates.forEach(everDropPlate); EV.plates = []; EV.first.clear(); UNIT = 1; EDGE = H;
  if (EV.tint) { EV.tint.forEach(t => t.color.copy(t.base)); SCENERY.scale.setScalar(1); SCENERY.position.y = LAND_Y; everSky(EV_AT[0], EV_AT[0], 1); if (!LITE) { camera.near = .3; camera.updateProjectionMatrix(); } }
}
function everStart() { EV.saveT = 0; EV.hello = true; if (!EV.town) B.tier = TIERS.length - 1; EV.best = store.get('everBest', 0); }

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
  for (const p of EV.plates) { p.k *= q; p.g.scale.multiplyScalar(q); p.g.position.y *= q; } everCut(); if (EV.water) { EV.water.fly = []; EV.water.wasL.forEach(a => { EV.water.was[a] = 0; }); EV.water.wasL = []; }
  for (const e of [B, ...rivals]) {
    for (const v of ['x', 'z', 'vx', 'vz', 'r', 'rT']) e[v] *= q; if (e.r0) e.r0 *= q; if (e.lift) e.lift *= q; if (e.vy) e.vy *= q; if (e.biggest) e.biggest.s *= q; e.goal = null; e.think = 0;
    const busy = new Map(e.tweens.map(tw => [tw.m, tw])); e.tweens.forEach(tw => { tw.from.multiplyScalar(q); tw.to.multiplyScalar(q); tw.sc *= q; });
    e.rollG.children.forEach(m => { if (m === e.core) return; m.position.multiplyScalar(q); m.scale.multiplyScalar(q); });
    e.items.forEach(it => { it.s *= q; it.h *= q; });
  }
  G.camD *= q; if (G.prevR) G.prevR *= q; G.pGrow *= q; G.seek = null; UNIT *= f;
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
  else if (!city.ground) { const p = EV.plates.find(p => p.k < .03); if (p) { everDropPlate(p); EV.plates.splice(EV.plates.indexOf(p), 1); everAdd(p.a === EV_AT[0] ? 'town' : 'land', [[0, 0, rnd(0, 6)]], 1); } }
  everLand(0); everSave(); sfx.level(); sfx.whoosh(); buzz([30, 40, 30, 40, 60]); G.punch = .3; sparkleAt3D(2.4);
  toast('THE WORLD OPENS UP', `${T(a.name)}. ${T(a.say)}`, 'lvl');
}
// the land opens up: the edge, the new ground and the mountains move outwards together, and new things pop up as it passes them
function everLand(t) {
  const k = 1 / EV_F + (1 - 1 / EV_F) * easeIO(Math.min(1, t)), p = EV.plates[EV.plates.length - 1];
  EDGE = H * k; p.g.scale.setScalar(k); SCENERY.scale.setScalar(k); SCENERY.position.y = LAND_Y * k; everSky(evAt(EV.n - 1), evAt(EV.n), Math.min(1, t));
  everMelt(Math.min(1, t * 3));
  EV.wait = EV.wait.filter(o => { if (t < 1 && Math.max(Math.abs(o.x), Math.abs(o.z)) > EDGE - o.s) return true; comeBack(o); if (!o.mov) hashAdd(o); return false; });
}
// put one kind of thing on the map: at = [[x, z, ry, its own scale if any], ...]
function everAdd(id, at, sc, how) {
  if (!at.length) return; const k = ek(id), im = new THREE.InstancedMesh(k.geo, MAT, at.length);
  im.castShadow = im.receiveShadow = !LITE; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  at.forEach(([x, z, ry, own], n) => {
    const v = own || sc * rnd(.93, 1.07), o = {k, im, n, x0: x, z0: z, x, z, ry, sc: v, s: k.s * v, alive: false, mov: null};
    if (how) o.mov = {t: how, a: -ry, sp: how === 'fly' ? rnd(1.2, 2.4) : rnd(.7, 1.3), y: how === 'fly' ? rnd(.5, 1.3) : 0, wt: rnd(1, 5), ph: rnd(0, 6)}; if (how === 'swim' || how === 'float') { o.mov.y = -(SINK[id] || 0) * v; if (how === 'float') o.mov.sp = 0; }
    hideInst(o); city.objs.push(o); if (o.mov) city.movers.push(o); EV.wait.push(o);
  });
  world.add(im); city.meshes.push(im);
}
// start: the run begins here, so the whole map is filled, all at once, with a ring of small things round the ball
const EV_TINY = [[680, .07, .22, 20], [260, .25, .5, 38], [110, .5, 1, 52]];   // how many, footprints from and to, how far out
function everFill(a, start) {
  const inner = start ? 0 : H / EV_F, took = start ? [[0, 0, 3]] : [], list = a.what.map(([id, n, sc, how]) => ({id, n: Math.max(2, Math.round(n * (LITE ? 1.1 : 1.5) * Math.min(1, 1800 / (ek(id).geo.attributes.position.count / 3)))), sc, how, s: ek(id).s * sc})).sort((p, q) => q.s - p.s);
  for (const w of list) {   // the biggest first; nothing stands inside anything else, and a little room is left to roll between
    const at = [], lim = H - w.s - .6;
    for (let k = 0; k < w.n; k++) for (let t = 0; t < 30; t++) {
      let x = rnd(-lim, lim), z = rnd(-lim, lim); if (EV.water) { const swims = w.how === 'swim' || w.how === 'float', [a, b, c] = pick(EV.water.lakes); if (swims) { x = a + rnd(-c, c); z = b + rnd(-c, c); } if (swims ? wetDepth(x, z) < (w.how === 'swim' ? .8 : .4) : w.how !== 'fly' && [0, 1, 2, 3, 4].some(q => wetDepth(x + [0, 1, -1, 0, 0][q] * w.s * .7, z + [0, 0, 0, 1, -1][q] * w.s * .7) > .05)) continue; }
      if (Math.max(Math.abs(x), Math.abs(z)) < inner + w.s + .4) continue;
      if (took.some(([a, b, s]) => Math.hypot(a - x, b - z) < s + w.s + .35)) continue;
      took.push([x, z, w.s]); at.push([x, z, w.id === 'gustav' ? pick([0, Math.PI]) : rnd(0, Math.PI * 2)]); break;
    }
    everAdd(w.id, at, w.sc, w.how);
  }
  if (!start) return;
  for (const [n, s0, s1, far] of EV_TINY) for (const id of a.tiny) {
    const at = [], k = ek(id), near = s0 < .1 ? .8 : 3.4;
    for (let q = 0; q < n / a.tiny.length * (LITE ? .6 : 1); q++) for (let t = 0; t < 12; t++) {
      const s = rnd(s0, s1), r = near + Math.sqrt(Math.random()) * (far - near), g = rnd(0, Math.PI * 2), x = Math.cos(g) * r, z = Math.sin(g) * r; if (wetDepth(x, z) > .02 || took.some(([a, b, c], j) => (j || s > .24) && Math.hypot(a - x, b - z) < c + s + .1)) continue;
      took.push([x, z, s]); at.push([x, z, rnd(0, Math.PI * 2), s / k.s]); break;
    }
    everAdd(id, at, 1);
  }
  EV.wait.forEach(o => { o.alive = true; setInst(o); if (!o.mov) hashAdd(o); }); EV.wait = [];
}
// tanks and trucks drive about, ships and planes cruise
function everMove(o, dt) {
  const m = o.mov, out = Math.max(Math.abs(o.x), Math.abs(o.z)) > EDGE - o.s - 1;
  m.wt -= dt; if (m.wt <= 0) { m.wt = rnd(2, 6); m.turn = rnd(-.5, .5); }
  if (out) { const want = Math.atan2(-o.z, -o.x); let d = (want - m.a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; m.a += Math.max(-1.6 * dt, Math.min(1.6 * dt, d)); } else m.a += (m.turn || 0) * dt;
  if (m.t === 'float') {   // rides the waves and slides off them
    const e = .4, gx = (wetTop(o.x + e, o.z) - wetTop(o.x - e, o.z)) / (2 * e), gz = (wetTop(o.x, o.z + e) - wetTop(o.x, o.z - e)) / (2 * e); m.vx = ((m.vx || 0) - gx * 9 * dt) * (1 - .9 * dt); m.vz = ((m.vz || 0) - gz * 9 * dt) * (1 - .9 * dt);
    const x = o.x + m.vx * dt, z = o.z + m.vz * dt; if (wetDepth(x, z) > .3 * EV.water.g.scale.x) { o.x = x; o.z = z; } else { m.vx *= -.4; m.vz *= -.4; } o.y = wetTop(o.x, o.z) + m.y; o.tilt = Math.max(-.35, Math.min(.35, gz)); return;
  }
  const nx = o.x + Math.cos(m.a) * m.sp * dt, nz = o.z + Math.sin(m.a) * m.sp * dt; let hit = false, deep = EV.water && m.t !== 'fly' ? wetDepth(nx, nz) / EV.water.g.scale.x : 0;
  if (m.t === 'swim') { if (deep < .75 && deep <= wetDepth(o.x, o.z) / EV.water.g.scale.x) hit = true; else if (deep) { const W = EV.water, k = W.g.scale.x, i = Math.round((nz / k + H) / W.dx) * W.N + Math.round((nx / k + H) / W.dx); wetPush(W, i, Math.round((o.z / k + H) / W.dx - Math.sin(m.a) * 2) * W.N + Math.round((o.x / k + H) / W.dx - Math.cos(m.a) * 2), -dt * 3 * Math.min(1, o.s / k)); } }   // swimmers keep to the deep and leave a wake
  else if (deep > .05 && deep >= wetDepth(o.x, o.z) / EV.water.g.scale.x) hit = true;                 // walkers keep out of it
  if (m.t === 'roll') { const near = q => { if (hit || q === o || !q.alive || q.s < o.s * .4) return; const d = Math.hypot(q.x - nx, q.z - nz); if (d < (q.s + o.s) * .85 && d < Math.hypot(q.x - o.x, q.z - o.z)) hit = true; }; forNear(nx, nz, o.s + 3.4, near); if (!hit) for (const q of city.movers) if (q.mov.t === 'roll') near(q); }
  if (hit) m.a += dt * 1.8; else { const lim = EDGE - o.s * .6; o.x = Math.max(-lim, Math.min(lim, nx)); o.z = Math.max(-lim, Math.min(lim, nz)); }
  o.ry = -m.a; o.y = m.t === 'swim' ? wetTop(o.x, o.z) + m.y : m.t === 'fly' ? m.y + Math.sin(G.clock * 1.5 + m.ph) * m.y * .15 : 0;
}
// somewhere to put a rival: the city's streets are only a corner of the map by now
function everSpot(away, minD) {
  let best = null, bd = -1; for (let k = 0; k < 40; k++) { const x = rnd(-EDGE + 3, EDGE - 3), z = rnd(-EDGE + 3, EDGE - 3), d = Math.min(...away.map(([a, b]) => Math.hypot(x - a, z - b))); if (d >= minD) return [x, z]; if (d > bd) { bd = d; best = [x, z]; } }
  return best;
}
// once a frame while playing
function everTick(dt) {
  if (EV.hello) { EV.hello = false; const a = evAt(0); toast(T('ZONE {0}', 1), `${T(a.name)}. ${T(a.say)}`, 'lvl'); }
  if (EV.t < 1) { EV.t = Math.min(1, EV.t + dt / (CALM ? .4 : EV_GROW)); everLand(EV.t); if (EV.t >= 1) everPoint(); }
  else if (B.rT >= EV_TOP) everOpen();
  everWaves(dt); if (EV.n) B.rT = Math.max(EV_MIN, B.rT);
  EV.saveT += dt; if (EV.saveT > 5) { EV.saveT = 0; everSave(); }
}
function everPoint() {   // point at the nearest of the new things you can already eat
  let best = null, bd = 1e9; for (const o of city.objs) { if (!o.alive || o.s > B.rT * EAT || o.s < B.rT * .3 || !EK[o.k.id]) continue; const d = Math.hypot(o.x - B.x, o.z - B.z); if (d < bd) { bd = d; best = o; } }
  G.seek = best && bd > B.r * 2 + 2 ? {o: best, until: G.clock + 7} : null;
}
const everFirst = label => !EV.first.has(label) && !!EV.first.add(label);   // the big moment only comes the first time

/* ---------------- sizes, HUD, the end ---------------- */
function everFmt(m) {
  const f = (v, u) => v.toLocaleString(LOCALE(), {maximumFractionDigits: v < 100 ? 1 : 0}) + ' ' + T(u), LY = 9.46e15;
  if (m < 1e3) return f(m, 'm'); if (m < 1e6) return f(m / 1e3, 'km'); if (m < 1e9) return f(m / 1e6, 'thousand km'); if (m < 1e12) return f(m / 1e9, 'million km'); if (m < LY) return f(m / 1e12, 'billion km');
  const y = m / LY; if (y < 1e3) return f(y, 'light-years'); if (y < 1e6) return f(y / 1e3, 'thousand light-years'); if (y < 1e9) return f(y / 1e6, 'million light-years'); if (y < 1e12) return f(y / 1e9, 'billion light-years');
  return `10^${Math.floor(Math.log10(y))} ${T('light-years')}`;
}
function everSave() { const m = everM(); if (EVER && m > store.get('everBest', 0)) store.set('everBest', Math.round(m * 10) / 10); }
function everHud() {
  const t = infT(), key = Math.floor(t) + '|' + B.rT.toFixed(3) + '|' + EV.n + '|' + B.tier; if (key === hudKey) return; hudKey = key;
  $('#tmTxt').textContent = infFmt(t); $('#tmRing').setAttribute('stroke-dashoffset', (88 * (1 - (t % 60) / 60)).toFixed(1)); $('#tm').classList.remove('hurry');
  { const w = $('#tmW'); w.hidden = PH; w.textContent = T('Zone {0}', EV.n + 1); }
  const sz = fmtM(B.rT); $('#szTxt').textContent = sz; $('#sz').classList.remove('low'); $('#sz').classList.toggle('long', sz.length > 7);   // (a phone: a long size takes the bar's room)
  $('#tierTxt').textContent = !everWild() && TIERS[B.tier + 1] && TIERS[B.tier + 1][0] < EV_TOP ? `${T(TIERS[B.tier][1])} → ${T(TIERS[B.tier + 1][3])}` : `${T(evAt(EV.n).name)} → ${T(evAt(EV.n + 1).name)}`;
  const lo = EV.n ? EV_TOP / EV_F : R0; $('#szBar').style.width = Math.max(0, Math.min(100, (B.rT - lo) / (EV_TOP - lo) * 100)).toFixed(1) + '%';   // full: the world opens up
}
function everEnd() {
  const m = everM(), best = EV.best || 0; everSave();
  G.ever = {m, best, rec: m > best, s: Math.floor(infT()), n: EV.n + 1};
  toast('TAKING A BREAK', T('Your ball is {0} wide', everFmt(m)), 'lvl'); setTimeout(everResults, 1100);
}
function everResults() {
  $('#tags').hidden = true; const R = G.ever, line = R.rec && R.best ? T('New record!') : R.best ? T('Best: {0}', everFmt(R.best)) : T('Not bad for a first try!');
  panel(`<p class="ctx">${T('Endless Roll')}</p><h2>${T('{0} wide', everFmt(R.m))}</h2><p>${T('Zone {0}', R.n)}, <b>${T(evAt(R.n - 1).name)}</b>. ${line}</p>
    ${ballsWon()}
    <div class="stats"><div><b>${B.eaten}</b><small>${T('things swallowed')}</small></div><div><b>${infFmt(R.s)}</b><small>${T('time rolled')}</small></div><div><b>${G.rivalsEaten || 0}</b><small>${T('rivals swallowed')}</small></div></div>
    <button class="go" id="again">${T('Play again')}</button><button class="go alt" id="home">${T('Home')}</button>`);
  ballsWonWire(); $('#again').onclick = startGame; $('#home').onclick = () => { buildCity(); resetBalls(); title(); };
}
