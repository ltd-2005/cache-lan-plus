/* ============================================================================================
   THE GLOBAL LEADERBOARD, single player only (the database side is db/leaderboard.sql, on Supabase). Inlined by tools/build.py.
   Nothing is sent until the player has typed a name and pressed the button once; after that every new record goes by itself.
   The key is meant to be public: the database only lets it read the list and change the line of the id it is given.
   ============================================================================================ */
const LB_KEY = 'sb_publishable_LaoSA6ymaizmCVh_nlnNdA_URd8lOAI';
// null where there is no leaderboard: the copy on claude.ai (no network there) and games run on your own machine (test scores stay out)
function lbUrl() { if (window.claude) return null; if (window.__autoDeal) return 'http://localhost:8786'; return location.hostname === HOME_HOST ? 'https://ldpmstuhlpcwmlapdjvl.supabase.co' : null; }
function lbId() {   // a random id that stays on this phone: whoever has it can change this line
  let id = store.get('lbId', ''); if (id) return id; const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
  id = [...b].map((v, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + v.toString(16).padStart(2, '0')).join(''); store.set('lbId', id); return id;
}
async function lbCall(fn, args) {
  const ab = new AbortController(), t = setTimeout(() => ab.abort(), 12000);
  try { const r = await fetch(`${lbUrl()}/rest/v1/rpc/${fn}`, {method: 'POST', headers: {apikey: LB_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify(args), signal: ab.signal, cache: 'no-store'}); const s = await r.text(); if (!r.ok) { const e = new Error('leaderboard ' + r.status); e.taken = s.includes('name taken'); throw e; } return s ? JSON.parse(s) : null; } finally { clearTimeout(t); }
}
const lbWaiting = () => !!store.get('lbName', '') && store.get('best', 0) > store.get('lbSent', 0);
async function lbSend() {
  const m = store.get('best', 0), d = await lbCall('submit_score', {p_player: lbId(), p_name: store.get('lbName', ''), p_m: m, p_eaten: store.get('bestN', 0)}).catch(e => { if (e.taken) store.set('lbName', ''); throw e; });   // (the line was removed and somebody took the name since: ask again)
  store.set('lbSent', m); if (d.me) store.set('lbName', d.me.name); return d;
}
const lbGet = () => lbWaiting() ? lbSend() : lbCall('leaderboard', {p_player: store.get('lbName', '') ? lbId() : null});
/* Cache Invalidation has a list of its own: the longest run of each player, in seconds (the endless table in db/leaderboard.sql).
   Same id, same name: whichever list you join first, the other one uses that name too */
const lbInfWaiting = () => !!store.get('lbName', '') && store.get('infBest', 0) > store.get('lbInfSent', 0);
async function lbInfSend() {
  const sec = store.get('infBest', 0), d = await lbCall('submit_endless', {p_player: lbId(), p_name: store.get('lbName', ''), p_s: sec, p_wave: store.get('infBestW', 1), p_eaten: store.get('infBestN', 0)}).catch(e => { if (e.taken) store.set('lbName', ''); throw e; });
  store.set('lbInfSent', sec); if (d.me) store.set('lbName', d.me.name); return d;
}
const lbInfGet = () => lbInfWaiting() ? lbInfSend() : lbCall('endless_board', {p_player: store.get('lbName', '') ? lbId() : null});
// the two lists side by side: how to read, send and show each
const LBM = {
  one: {get: lbGet, send: lbSend, best: () => store.get('best', 0), val: r => `${fmtBig(r.m)} m`, sub: r => r.eaten ? T('{0} things', r.eaten) : '', gap: (a, b) => `${fmtBig(Math.max(.1, Math.round((a.m - b.m) * 10 + 1) / 10))} m`, rec: v => `${fmtBig(v)} m`},
  inf: {get: lbInfGet, send: lbInfSend, best: () => store.get('infBest', 0), val: r => infFmt(r.s), sub: r => T('Wave {0}', r.wave), gap: (a, b) => T('{0} seconds', a.s - b.s + 1), rec: v => infFmt(v)}
};
const lbRow = (r, i, mine, M = LBM.one) => { const sub = M.sub(r); return `<div class="${mine ? 'me' : ''}" style="--i:${Math.min(i, 12)}"><em>${r.rank}</em><span>${mpEsc(r.name)}${sub ? `<small>${sub}</small>` : ''}</span><b>${M.val(r)}</b></div>`; };
const lbRows = (d, n, M = LBM.one) => { const top = d.top.slice(0, n), out = d.me && !top.some(r => r.me); return `<div class="mpRank lbList">${top.map((r, i) => lbRow(r, i, r.me, M)).join('')}${out ? `${d.me.rank > n + 1 ? '<p class="lbGap" aria-hidden="true">…</p>' : ''}${lbRow(d.me, n, true, M)}` : ''}</div>`; };
const lbForm = label => `<form class="lbForm" id="lbForm"><label class="mpField"><span>${label}</span><input id="lbName" maxlength="16" autocomplete="nickname" spellcheck="false" placeholder="${T('Nickname')}"></label><button class="go" type="submit">${T('Submit')}</button></form><p class="lbNote">${T('Everyone who opens the game can see this name.')}</p>`;
function lbWire(done, send = lbSend) {   // the name form
  const f = $('#lbForm'), i = $('#lbName'); if (!f) return; i.value = store.get('lbName', '') || store.get('mpName', ''); ['keydown', 'keyup'].forEach(ev => i.addEventListener(ev, e => e.stopPropagation()));   // (typing must not steer the game)
  f.onsubmit = async e => { e.preventDefault(); const n = i.value.trim(), bt = f.querySelector('button'), was = store.get('lbName', ''); if (!n) { i.focus(); return; } bt.disabled = true; bt.textContent = T('Sending…'); store.set('lbName', n);
    try { done(await send()); } catch (err) { store.set('lbName', was); if (!f.isConnected) return; bt.disabled = false; bt.textContent = T('Try again'); const p = f.nextElementSibling; p.textContent = err.taken ? T('That name is taken. Please choose another.') : T('Could not send it. Check your connection and try again.'); if (err.taken) i.select(); } };
}
/* on the results screen: where your best game stands */
const lbBlock = () => lbUrl() ? '<div class="lbBox" id="lbBox" hidden></div>' : '', lbInfBlock = lbBlock;
function lbResults(M = LBM.one) {
  const box = $('#lbBox'), best = M.best(); if (!box || !best) return; box.hidden = false;
  const show = d => { if (!box.isConnected) return; if (!d.me) { box.hidden = true; return; }
    box.innerHTML = `<div class="lbHead"><span>${T('Rank {0} of {1}', `<b>${d.me.rank}</b>`, d.total)}<small>${d.above ? T('{0} more to pass {1}', M.gap(d.above, d.me), mpEsc(d.above.name)) : T('You are in the lead!')}</small></span><button class="linkbtn" id="lbMore" type="button">${T('See the list')}</button></div>`;
    $('#lbMore').onclick = () => { $('#lbMore').remove(); box.insertAdjacentHTML('beforeend', lbRows(d, 10, M)); }; };
  const ask = () => { box.innerHTML = lbForm(T('Put your record of {0} on the leaderboard', M.rec(best))); lbWire(show, M.send); };
  if (!store.get('lbName', '')) { ask(); return; }
  box.innerHTML = `<p class="lbNote" role="status">${T('Checking your rank…')}</p>`; M.get().then(show).catch(e => { if (!box.isConnected) return; if (e.taken) ask(); else box.innerHTML = `<p class="lbNote">${(M === LBM.inf ? lbInfWaiting() : lbWaiting()) ? T('Could not send your score. It will be sent the next time you open the game.') : T('Could not load the leaderboard.')}</p>`; });
}
const lbInfResults = () => lbResults(LBM.inf);
/* the whole list, from the title screen: the 60-second game, or Cache Invalidation */
function lbPage(inf = false) {
  const M = inf ? LBM.inf : LBM.one;
  const draw = (body, name) => { panel(`<h2>${T('Leaderboard')}</h2><div class="lbTabs" role="tablist"><button type="button" role="tab" id="lbT1" class="${inf ? '' : 'on'}" aria-selected="${!inf}">${T('60 seconds')}</button><button type="button" role="tab" id="lbT2" class="${inf ? 'on' : ''}" aria-selected="${inf}">${T('Survival')}</button></div>${body}<button class="go alt" id="lbBack" type="button">${T('Back')}</button>${name ? `<div class="lbLinks"><button class="linkbtn" id="lbRen" type="button">${T('Change name')}</button><button class="linkbtn" id="lbDel" type="button">${T('Remove me')}</button></div>` : ''}`); $('#lbBack').onclick = title; $('#lbT1').onclick = () => inf && lbPage(false); $('#lbT2').onclick = () => inf || lbPage(true); };
  const show = (d, edit) => { const name = store.get('lbName', ''), best = M.best();
    draw(`${d.total ? `<p>${inf ? T('Players: {0}. Everyone\'s longest run.', d.total) : T('Players: {0}. Everyone\'s best game.', d.total)}</p>${lbRows(d, 50, M)}` : `<p>${T('Nobody here yet. Play a game and be the first!')}</p>`}${edit || !name && best ? lbForm(edit ? T('New name') : T('Put your record of {0} on the leaderboard', M.rec(best))) : ''}`, !!d.me && !edit);
    lbWire(n => { if ($('#lbForm')) show(n); }, M.send); if (edit) { $('#lbForm').scrollIntoView({block: 'center'}); $('#lbName').focus(); }
    if ($('#lbRen')) $('#lbRen').onclick = () => show(d, true);
    if ($('#lbDel')) $('#lbDel').onclick = async () => { const b = $('#lbDel'); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = T('Press again to remove'); return; } b.disabled = true; try { await lbCall('remove_score', {p_player: lbId()}); store.set('lbName', ''); store.set('lbSent', 0); store.set('lbInfSent', 0); if (b.isConnected) load(); } catch (e) { b.disabled = false; b.textContent = T('That did not work. Try again'); } }; };
  const load = () => { draw(`<p id="lbLoad" role="status">${T('Loading…')}</p>`); const el = $('#lbLoad'); M.get().catch(e => { if (e.taken) return M.get(); throw e; }).then(d => { if (el.isConnected) show(d); }).catch(() => { if (el.isConnected) el.textContent = T('Could not load the leaderboard. Check your connection and try again.'); }); };
  load();
}
function lbBoot() { if (!lbUrl()) return; if (lbWaiting()) lbSend().catch(() => {}); if (lbInfWaiting()) lbInfSend().catch(() => {}); }   // a record that could not be sent last time
