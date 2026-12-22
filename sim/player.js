// a simulated phone player (joystick) playing one full 60 s game; returns the final size in metres
window.__play = (skill, seed) => {
  let s0 = seed; Math.random = () => { s0 = (s0 * 16807) % 2147483647; return (s0 - 1) / 2147483646; };
  buildCity(); resetBalls(); updateCamera(0, true);
  Object.assign(G, {dead: null, t: DUR, lastSec: DUR + 1, mode: 'play', tut: false, ended: 0, rivalsEaten: 0, slow: 0, touch: true});
  const P = {novice: {T: [1.2, 2.6], noise: 55, rand: .5, avoid: 0, dash: 0, R: 1.0, lapse: .12},
             average: {T: [.7, 1.3], noise: 28, rand: .15, avoid: .5, dash: .15, R: 1.3, lapse: .05},
             skilled: {T: [.35, .7], noise: 12, rand: 0, avoid: 1, dash: .6, R: 1.8, lapse: 0}}[skill];
  // where the player is heading: a thing or a spot on the ground; the joystick is pushed that way every frame
  const aim = {o: null, x: 0, z: 0, on: false}, head = () => { const x = aim.o ? aim.o.x : aim.x, z = aim.o ? aim.o.z : aim.z, dx = x - B.x, dz = z - B.z, d = Math.hypot(dx, dz); return d > .01 ? [dx / d, dz / d] : [0, 0]; };
  const push = () => { if (aim.on && (aim.o ? !aim.o.alive : Math.hypot(aim.x - B.x, aim.z - B.z) < B.r * .5 + .25)) aim.on = false; const [wx, wz] = aim.on ? head() : [0, 0], s = Math.sin(G.camYaw), c = Math.cos(G.camYaw); input.x = c * wx - s * wz; input.y = s * wx + c * wz; };
  const aimAt = (px, py, o) => { const g = exGround(px, py); if (g) Object.assign(aim, {o: o || null, x: g[0], z: g[1], on: true}); };
  let next = 0, lapse = 0, dt = 1 / 30, bitten0 = 0; const ob = bitten; let bites = 0; bitten = (rv, kind) => { if (B.inv <= 0 && B.fever <= 0 && B.dash <= 0 && kind !== 'light') bites++; ob(rv, kind); };
  const pickTarget = () => {
    const R = (B.r * 4 + 5) * P.R; let best = null, bs = -1;
    const danger = rivals.filter(rv => rv.alive && B.r <= rv.r * EAT);
    const look = o => { if (!o.alive || o.s > B.r * EAT) return; const d = Math.hypot(o.x - B.x, o.z - B.z); if (d > R) return;
      if (Math.random() < P.avoid && danger.some(rv => Math.hypot(rv.x - o.x, rv.z - o.z) < rv.r + B.r + 3)) return;
      const sc = (skill === 'novice' ? 1 : o.s * o.s + .01) / (d + .5); if (sc > bs) { bs = sc; best = o; } };
    forNear(B.x, B.z, R, look); city.movers.forEach(look); rivals.forEach(rv => { if (rv.alive && rv.r <= B.r * EAT && Math.hypot(rv.x - B.x, rv.z - B.z) < R) { best = rv; bs = 99; } });
    return best;
  };
  for (let k = 0; G.mode === 'play' && k < (DUR + 2) * 30; k++) {
    const t = k * dt;
    if (t >= next && t >= lapse) {
      next = t + P.T[0] + Math.random() * (P.T[1] - P.T[0]);
      if (Math.random() < P.lapse) lapse = t + 1 + Math.random() * 2;        // looked away for a moment
      updateCamera(dt); const [bx, by] = screenOf(B.x, 0, B.z);
      let sx, sy, food = null;
      // escape a bigger rival that is close
      const thr = rivals.find(rv => rv.alive && B.r <= rv.r * EAT && Math.hypot(rv.x - B.x, rv.z - B.z) < rv.r + B.r + 3);
      if (thr && Math.random() < P.avoid) { const [rx, ry] = screenOf(thr.x, 0, thr.z), a = Math.atan2(by - ry, bx - rx); sx = bx + Math.cos(a) * 140; sy = by + Math.sin(a) * 140; }
      else if (Math.random() < P.rand || !(aim.on && aim.o) && !pickTarget() && true) { const a = Math.random() * 6.28, r = 60 + Math.random() * 120; sx = bx + Math.cos(a) * r; sy = by + Math.sin(a) * r; }
      else { const o = pickTarget(); if (o) { food = o; [sx, sy] = screenOf(o.x, 0, o.z); } else { const a = Math.random() * 6.28; sx = bx + Math.cos(a) * 150; sy = by + Math.sin(a) * 150; } }
      if (!(aim.on && aim.o && skill === 'skilled' && Math.random() < .3)) aimAt(sx + (Math.random() - .5) * 2 * P.noise, sy + (Math.random() - .5) * 2 * P.noise, food);
      push(); if (aim.on && Math.random() < P.dash && B.dashCd <= 0) dash();
    }
    push(); update(dt);
  }
  bitten = ob; input.x = input.y = 0;
  return {dead: !!G.dead, m: +(B.rT * M_PER_R).toFixed(1), eaten: B.eaten, combo: B.maxCombo || 0, rivals: G.rivalsEaten, bites};
};
