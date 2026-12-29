// SPDX-License-Identifier: MIT
// Copyright (c) 2026 cryptoAGI. voaicey: the desk's layout. Part of github.com/cryptoAGI/voaice (web/studio).
/* voaicey-layout.js: every card can be moved, widened, made taller and folded, by pointer or by keys, and the desk
 * remembers. Twelve columns; a card spans 3 to 12 of them. Moving a card moves it in the page itself, so the order a
 * keyboard or a screen reader meets is the order that is seen. Nothing stored is trusted: it is read back through sane(). */
export const COLS = 12, MIN = 3, STEP = 55, LOW = 144, HIGH = 2400;
/** a stored or given layout, made safe against the cards that are really there */
export function sane(list, ids) { if (!Array.isArray(list)) return null; const out = [];
  for (const it of list) { if (!it || typeof it !== 'object' || !ids.includes(it.id) || out.some((o) => o.id === it.id)) continue; const w = Math.round(Number(it.w)), h = Math.round(Number(it.h));
    out.push({ id: it.id, w: Number.isFinite(w) ? Math.max(MIN, Math.min(COLS, w)) : 6, h: Number.isFinite(h) && h >= LOW ? Math.min(HIGH, h) : 0, shut: it.shut === true }); }
  for (const id of ids) if (!out.some((o) => o.id === id)) out.push({ id, w: 6, h: 0, shut: false }); return out; }
export function desk(grid, { key, presets, first = Object.keys(presets)[0], onChange = () => {}, says = null }) {
  const cards = () => [...grid.querySelectorAll(':scope > [data-card]')], byId = (id) => grid.querySelector(':scope > [data-card="' + id + '"]'), ids = () => cards().map((c) => c.dataset.card);
  let state = null, preset = first, own = false;
  const read = () => { try { const j = JSON.parse(localStorage.getItem(key) || 'null'); if (!j || typeof j !== 'object') return null; if (typeof j.preset === 'string' && Object.hasOwn(presets, j.preset)) preset = j.preset; own = j.own === true; return sane(j.cards, ids()); } catch (e) { return null; } };
  const keep = () => { try { localStorage.setItem(key, JSON.stringify({ preset, own, cards: state })); } catch (e) { /* kept for this visit only */ } onChange(state, preset, own); };
  const apply = () => { if (ids().join() !== state.map((s) => s.id).join()) for (const it of state) grid.append(byId(it.id));
    for (const it of state) { const c = byId(it.id); c.style.setProperty('--w', it.w); c.dataset.w = it.w; c.style.height = it.h && !it.shut ? it.h + 'px' : ''; c.classList.toggle('shut', it.shut); c.classList.toggle('sized', !!it.h && !it.shut); const f = c.querySelector('[data-act=fold]'); if (f) { f.setAttribute('aria-expanded', String(!it.shut)); f.textContent = it.shut ? '▸' : '▾'; } } };
  const item = (id) => state.find((s) => s.id === id), title = (id) => byId(id).querySelector('h2').textContent, announce = (t) => { if (says) says.textContent = t; };
  function act(id, what) { const it = item(id); if (!it) return; const i = state.indexOf(it), t = title(id), was = JSON.stringify(state);
    if (what === 'earlier') { if (i > 0) { state.splice(i, 1); state.splice(i - 1, 0, it); } announce(t + ': place ' + (state.indexOf(it) + 1) + ' of ' + state.length); }
    else if (what === 'later') { if (i < state.length - 1) { state.splice(i, 1); state.splice(i + 1, 0, it); } announce(t + ': place ' + (state.indexOf(it) + 1) + ' of ' + state.length); }
    else if (what === 'wider' || what === 'narrower') { it.w = Math.max(MIN, Math.min(COLS, it.w + (what === 'wider' ? 1 : -1))); announce(t + ': ' + it.w + ' of 12 columns wide'); }
    else if (what === 'taller' || what === 'shorter') { const now = it.h || Math.round(byId(id).getBoundingClientRect().height); it.h = Math.max(LOW, Math.min(HIGH, now + (what === 'taller' ? STEP : -STEP))); it.shut = false; announce(t + ': ' + it.h + ' pixels tall'); }
    else if (what === 'fold') { it.shut = !it.shut; announce(t + (it.shut ? ': folded' : ': open')); } else if (what === 'open') { it.shut = false; } else if (what === 'auto') { it.h = 0; announce(t + ': as tall as what it holds'); } else return;
    if (JSON.stringify(state) === was) return; own = true; apply(); keep(); }
  grid.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (!b || !grid.contains(b)) return; const id = b.closest('[data-card]').dataset.card; act(id, b.dataset.act); const again = byId(id).querySelector('[data-act=' + b.dataset.act + ']'); if (again) again.focus(); });
  grid.addEventListener('keydown', (e) => { const h = e.target.closest('[data-grab]'); if (!h) return; const k = e.key, what = e.shiftKey ? { ArrowLeft: 'narrower', ArrowRight: 'wider', ArrowUp: 'shorter', ArrowDown: 'taller' }[k] : { ArrowLeft: 'earlier', ArrowUp: 'earlier', ArrowRight: 'later', ArrowDown: 'later', Home: 'auto' }[k]; if (!what) return;
    e.preventDefault(); const id = h.closest('[data-card]').dataset.card; act(id, what); byId(id).querySelector('[data-grab]').focus(); });
  /* by pointer: the handle moves a card, its right edge widens it, its bottom edge makes it taller */
  grid.addEventListener('pointerdown', (e) => { const grab = e.target.closest('[data-grab]'), edge = e.target.closest('[data-edge]'); if ((!grab && !edge) || e.button) return; const card = e.target.closest('[data-card]'), it = item(card.dataset.card); if (!it) return; e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY; let drop = null, moved = false; card.classList.add(grab ? 'moving' : 'sizing'); grid.classList.add('busy');
    const clear = () => { for (const c of cards()) c.classList.remove('drop-before', 'drop-after'); };
    const move = (ev) => { if (ev.pointerId !== e.pointerId) return;
      if (grab) { if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return; moved = true; card.style.transform = 'translate(' + (ev.clientX - x0) + 'px,' + (ev.clientY - y0) + 'px)'; clear(); drop = null;
        const under = document.elementsFromPoint(ev.clientX, ev.clientY).find((n) => n !== card && n.parentNode === grid && n.dataset && n.dataset.card); if (!under) return; const r = under.getBoundingClientRect(), after = r.width > grid.clientWidth * 0.7 ? ev.clientY > r.top + r.height / 2 : ev.clientX > r.left + r.width / 2;
        drop = { id: under.dataset.card, after }; under.classList.add(after ? 'drop-after' : 'drop-before'); }
      else if (edge.dataset.edge === 'w') { const col = grid.getBoundingClientRect().width / COLS, r = card.getBoundingClientRect(); it.w = Math.max(MIN, Math.min(COLS, Math.round((ev.clientX - r.left) / col))); card.style.setProperty('--w', it.w); card.dataset.w = it.w; moved = true; }
      else { const r = card.getBoundingClientRect(); it.h = Math.max(LOW, Math.min(HIGH, Math.round(ev.clientY - r.top))); it.shut = false; card.style.height = it.h + 'px'; card.classList.add('sized'); card.classList.remove('shut'); moved = true; } };
    const up = (ev) => { if (ev.pointerId !== e.pointerId) return; document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); card.classList.remove('moving', 'sizing'); grid.classList.remove('busy'); card.style.transform = ''; clear();
      if (grab && drop && ev.type === 'pointerup') { const i = state.indexOf(it); state.splice(i, 1); const j = state.findIndex((s) => s.id === drop.id); state.splice(drop.after ? j + 1 : j, 0, it); announce(title(it.id) + ': place ' + (state.indexOf(it) + 1) + ' of ' + state.length); }
      if (moved) { own = true; apply(); keep(); } };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up); });
  grid.addEventListener('dblclick', (e) => { const edge = e.target.closest('[data-edge=h]'); if (edge) act(edge.closest('[data-card]').dataset.card, 'auto'); });
  const use = (name) => { preset = Object.hasOwn(presets, name) ? name : first; own = false; state = sane(presets[preset], ids()); apply(); keep(); };
  state = read() || sane(presets[preset], ids()); apply();
  return { use, act, get preset() { return preset; }, get own() { return own; }, get state() { return state.map((s) => ({ ...s })); }, names: Object.keys(presets) };
}
