/* ============================================================================================
   BOOSTS: grow past a milestone and the game stops for a moment so you can pick one of three. Inlined by tools/build.py.
   They last until the end of the run and stack up to level 5. Not in multiplayer: there the server keeps every ball to the
   same speed and growth.
   ============================================================================================ */
const BOOST_MAX = 5, BS = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`, BL = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
// n: name, d: what one level does, v: the number in it, max: fewer levels, on(): only offered where it makes sense
const BOOSTS = {
  speed: {n: 'Top speed', d: 'Roll {0}% faster', v: 12, ic: BS(`<path d="M4 6l6 6-6 6M12 6l6 6-6 6" ${BL}/>`)},
  magnet: {n: 'Magnet', d: 'Pulls small things in, from further away', ic: BS(`<path d="M6 4v8a6 6 0 0 0 12 0V4M6 8h4M14 8h4M10 4v8a2 2 0 0 0 4 0V4M6 4h4M14 4h4" ${BL}/>`)},
  charge: {n: 'Quick charge', d: 'Your dash recharges {0}% faster', v: 18, ic: BS('<path d="M13.5 2.5 5 13.5h6l-1.5 8 8.5-11h-6l1.5-8Z" fill="currentColor"/>')},
  grow: {n: 'Big appetite', d: 'Grow {0}% more from everything you swallow', v: 10, ic: BS(`<circle cx="12" cy="12" r="4.2" fill="currentColor"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" ${BL}/>`)},
  dash: {n: 'Long dash', d: 'Your dash goes {0}% further', v: 25, ic: BS(`<circle cx="17" cy="12" r="4.5" fill="currentColor"/><path d="M2.5 8h7M4.5 12h5M2.5 16h7" ${BL}/>`)},
  armor: {n: 'Tough shell', d: 'Lose {0}% less when bitten or crashing', v: 25, ic: BS(`<path d="M12 2.5 4.5 5.5v6c0 4.6 3.2 8.3 7.5 10 4.3-1.7 7.5-5.4 7.5-10v-6L12 2.5Z" ${BL}/>`)},
  fever: {n: 'Longer frenzy', d: 'Frenzy lasts {0} s longer', v: 1.5, ic: BS('<path d="M12 2.5c.5 3.6 4.5 5.6 4.5 10a4.5 4.5 0 0 1-9 0c0-2 .9-3.4 2-4.6.3 1.6 1 2.6 2 3.1-.6-3.2.3-6 .5-8.5Z" fill="currentColor"/>')},
  combo: {n: 'Steady combo', d: '{0}% more time to keep a combo going', v: 35, ic: BS(`<path d="M9.5 14.5l5-5M8 11l-2.2 2.2a3.5 3.5 0 0 0 5 5L13 16M16 13l2.2-2.2a3.5 3.5 0 0 0-5-5L11 8" ${BL}/>`)},
  time: {n: 'Extra time', d: '{0} more seconds, right now', v: 5, max: 3, on: () => !INF && !EVER, ic: BS(`<circle cx="12" cy="13" r="7.5" ${BL}/><path d="M12 13V9M10 2.5h4" ${BL}/>`), now: () => { G.t += 5; G.lastSec = 0; }},
  slow: {n: 'Slow shrink', d: 'Shrink {0}% slower', v: 12, on: () => INF, ic: BS(`<path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9" ${BL}/>`)}
};
const boost = k => (!MP.on && G.boosts && G.boosts[k]) || 0, boostN = () => MP.on ? 0 : Object.keys(G.boosts || {}).length;
const armor = () => Math.pow(.75, boost('armor'));   // what is left of a loss
// milestones, in metres: the 60-second game; Endless Roll goes on for ever, 2.5 times as big each time. Survival: every second wave
const BOOST_AT = [3, 8, 15, 24, 35], BOOST_EVER = [5, 12, 25];
const boostNext = () => INF ? 3 + G.boostI * 2 : EVER ? BOOST_EVER[G.boostI] ?? 25 * Math.pow(2.5, G.boostI - 2) : BOOST_AT[G.boostI] ?? Infinity;
function boostReset() { G.boosts = {}; G.boostI = 0; const el = $('#boostOv'); if (el) el.remove(); boostBar(); }
// once a frame while playing
function boostTick() {
  if (G.mode !== 'play' || G.tut || MP.on || G.slow > 0 || (INF ? G.infW : EVER ? everM() : B.rT * M_PER_R) < boostNext()) return;
  const passed = boostNext(); G.boostI++; if (EVER) while (everM() >= boostNext()) G.boostI++;   // (one card at a time, even after a giant leap)
  const can = Object.keys(BOOSTS).filter(k => (!BOOSTS[k].on || BOOSTS[k].on()) && boost(k) < (BOOSTS[k].max || BOOST_MAX)); if (!can.length) return;
  boostDeal(exShuf(can).slice(0, 3), INF ? T('Wave {0}', G.infW) : T('You passed {0}', EVER ? everFmt(passed) : fmtBig(passed) + ' m'));
}
function boostDeal(ids, why) {
  if (window.__autoDeal && !window.__boost) { boostTake(ids[0]); return; }   // (test builds: no stop)
  G.mode = 'boost'; joyOff(); input.keys.clear(); G.boostIds = ids; const ov = document.createElement('div'), t0 = performance.now(); ov.id = 'boostOv'; ov.className = 'boostOv';
  ov.innerHTML = `<div class="boostBox" role="dialog" aria-label="${T('Pick a boost')}"><p class="ctx">${why}</p><h2>${T('Pick a boost')}</h2>${ids.map((k, i) => { const b = BOOSTS[k], l = boost(k), m = b.max || BOOST_MAX;
    return `<button class="bcard" type="button" data-i="${i}" style="--i:${i}"><i>${b.ic}</i><span><b>${T(b.n)}</b><small>${T(b.d, b.v == null ? '' : fmtBig(b.v))}</small></span><em aria-label="${T('Level {0}', l + 1)}">${Array.from({length: m}, (_, q) => `<u class="${q < l ? 'on' : q === l ? 'nx' : ''}"></u>`).join('')}</em></button>`; }).join('')}</div>`;
  document.body.appendChild(ov); requestAnimationFrame(() => ov.classList.add('in')); sfx.level(); buzz([20, 30, 20]);
  const take = i => { if (G.mode !== 'boost' || performance.now() - t0 < 350) return; removeEventListener('keydown', key, true); ov.classList.add('out'); setTimeout(() => ov.remove(), 180); boostTake(ids[i], true); };   // (a thumb still steering must not pick a card by accident)
  const key = e => { if (!ov.isConnected) { removeEventListener('keydown', key, true); return; } if (e.key >= '1' && e.key <= String(ids.length)) { e.preventDefault(); take(+e.key - 1); } };
  addEventListener('keydown', key, true); ov.querySelectorAll('.bcard').forEach(b => { b.onclick = () => take(+b.dataset.i); });
}
function boostTake(k, resume) {
  G.boosts[k] = boost(k) + 1; if (BOOSTS[k].now) BOOSTS[k].now(); boostBar(k); hudKey = '';
  if (!resume) return; G.mode = 'play'; last = performance.now(); B.inv = Math.max(B.inv, 1); tone(988, .08, 'triangle', .08); tone(1319, .12, 'triangle', .08, 1, .08); sparkleAt3D(1.2);   // a moment to find your feet: nobody can bite you
}
// the boosts you have, in a row under the HUD
function boostBar(pop) {
  let bar = $('#boostBar'); if (!bar) { bar = document.createElement('div'); bar.id = 'boostBar'; bar.className = 'boostBar'; document.body.appendChild(bar); }
  const have = Object.keys(G.boosts || {}); bar.hidden = !boostN(); document.body.classList.toggle('hasBoost', !bar.hidden); room.at = -9;
  bar.innerHTML = have.map(k => `<span class="bpill${k === pop ? ' pop' : ''}" role="img" aria-label="${T(BOOSTS[k].n)}, ${T('Level {0}', G.boosts[k])}" title="${T(BOOSTS[k].n)}">${BOOSTS[k].ic}<b>${G.boosts[k]}</b></span>`).join('');
}
