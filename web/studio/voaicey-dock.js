// SPDX-License-Identifier: MIT
// Copyright (c) 2026 cryptoAGI. voaicey: windows that float, dock and hold one another. Part of github.com/cryptoAGI/voaice (web/studio).
/* voaicey-dock.js: a part of the page can leave it for a window of its own, and come back.
 *   A window floats: drag it by its title, size it by its corner. While it is dragged a compass shows where it can
 *   settle: on the page (left, right, top, bottom, or filling it) or inside another window (beside its content on any
 *   of the four sides, or over it as a tab). The page makes room for a window docked to one of its sides.
 *   The compass is read by triangulation: its two diagonals cut it into four triangles, one for each side, and the
 *   square at the centre of the centre is the fifth place.
 *   Everything a pointer can do, the window's own menu does as well, so the keyboard reaches it all.
 * No library. The content is moved, never copied: what it was doing it goes on doing. */
export const SIDES = ['left', 'right', 'top', 'bottom'], PLACES = ['float', ...SIDES, 'fill'];
/** where a point lies in a rectangle: 'centre' in the middle third, else the triangle its diagonals put it in; null outside */
export function zone(r, x, y, core = 1 / 3) {
  const u = (x - r.left) / r.width, v = (y - r.top) / r.height; if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return null;
  if (Math.abs(u - 0.5) <= core / 2 && Math.abs(v - 0.5) <= core / 2) return 'centre';
  return v < u ? (v < 1 - u ? 'top' : 'right') : (v < 1 - u ? 'left' : 'bottom');
}
/** the part of a rectangle a place takes: used to show, before the drop, where the window would go */
export function share(r, place, part = 0.5) {
  const w = r.width * part, h = r.height * part;
  return place === 'left' ? { left: r.left, top: r.top, width: w, height: r.height } : place === 'right' ? { left: r.left + r.width - w, top: r.top, width: w, height: r.height }
    : place === 'top' ? { left: r.left, top: r.top, width: r.width, height: h } : place === 'bottom' ? { left: r.left, top: r.top + r.height - h, width: r.width, height: h } : { left: r.left, top: r.top, width: r.width, height: r.height };
}
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; }, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function dock({ onChange = () => {}, says = null, edge = 34, part = 0.38 } = {}) {
  const layer = el('div', { className: 'vy-winlayer' }), compass = el('div', { className: 'vy-compass', hidden: true }, ...['top', 'right', 'bottom', 'left', 'centre'].map((k) => { const i = el('i'); i.dataset.z = k; return i; })), ghost = el('div', { className: 'vy-dockghost', hidden: true });
  document.body.append(layer, compass, ghost); compass.setAttribute('aria-hidden', 'true'); ghost.setAttribute('aria-hidden', 'true');
  const wins = new Map(), panes = new Map(), vw = () => document.documentElement.clientWidth; let z = 40, opened = 0, later = null;
  const tell = (t) => { if (says) says.textContent = t; }, view = () => ({ left: 0, top: 0, width: vw(), height: innerHeight }), narrow = () => vw() < 720;
  /* the page makes room for what is docked to its sides */
  function room() { const by = { left: [], right: [], top: [], bottom: [] }; for (const w of wins.values()) if (SIDES.includes(w.place)) by[w.place].push(w);
    const W = Math.round(clamp(vw() * part, 300, 720)), H = Math.round(clamp(innerHeight * part, 220, 520)), root = document.documentElement.style, size = { left: by.left.length ? W : 0, right: by.right.length ? W : 0, top: by.top.length ? H : 0, bottom: by.bottom.length ? H : 0 };
    for (const k of SIDES) root.setProperty('--dock-' + k, size[k] + 'px');
    for (const k of SIDES) by[k].forEach((w, i) => { const n = by[k].length, s = w.node.style; s.position = 'fixed'; if (k === 'left' || k === 'right') { const h = (innerHeight - size.top - size.bottom) / n; s.width = W + 'px'; s.height = h + 'px'; s.top = size.top + i * h + 'px'; s.left = k === 'left' ? '0' : vw() - W + 'px'; }
      else { const wd = vw() / n; s.height = H + 'px'; s.width = wd + 'px'; s.left = i * wd + 'px'; s.top = k === 'top' ? '0' : innerHeight - H + 'px'; } });
    for (const w of wins.values()) { w.node.dataset.place = w.place; if (w.place === 'fill') Object.assign(w.node.style, { position: 'fixed', left: '21px', top: '21px', width: vw() - 42 + 'px', height: innerHeight - 42 + 'px' });
      if (w.place === 'float') { const g = w.geo; Object.assign(w.node.style, { position: 'fixed', left: clamp(g.x, 8 - g.w + 89, vw() - 89) + 'px', top: clamp(g.y, 0, innerHeight - 34) + 'px', width: Math.min(g.w, vw()) + 'px', height: Math.min(g.h, innerHeight) + 'px' }); } w.sel.value = w.place; }
    requestAnimationFrame(onChange); clearTimeout(later); later = setTimeout(onChange, 260); }   // and once more when the page has finished making room
  /* a window draws its panes: one alone fills it; several sit side by side, one above another, or as tabs */
  function draw(w) { const many = w.panes.length > 1; w.body.className = 'vy-winb as-' + (many ? w.split : 'one'); w.node.querySelector('.vy-wint').textContent = many ? w.panes.map((p) => p.title).join(' · ') : w.panes[0].title; w.node.setAttribute('aria-label', w.panes.map((p) => p.title).join(', '));
    if (!w.panes.some((p) => p.id === w.tab)) w.tab = w.panes[0].id; w.tabs.hidden = !(many && w.split === 'tabs'); w.tabs.replaceChildren(...w.panes.map((p) => { const b = el('button', { type: 'button', textContent: p.title }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(p.id === w.tab)); b.addEventListener('click', () => { w.tab = p.id; draw(w); requestAnimationFrame(onChange); }); return b; }));
    for (const p of w.panes) { p.head.hidden = !many; p.box.hidden = many && w.split === 'tabs' && p.id !== w.tab; if (p.box.parentNode !== w.body) w.body.append(p.box); } for (const p of w.panes) w.body.append(p.box); }
  function makeWin(pane, geo) {
    const sel = el('select', {}, ...PLACES.map((k) => el('option', { value: k, textContent: k === 'float' ? 'floating' : k === 'fill' ? 'fills the page' : 'docked ' + k }))), back = el('button', { type: 'button', textContent: 'Return', title: 'Put it back where it came from (or double-click the title, or press Escape)' }), title = el('span', { className: 'vy-wint' }),
      head = el('header', { className: 'vy-winh' }, title, el('label', { className: 'vy-sr' }, 'Where this window sits'), sel, back), tabs = el('div', { className: 'vy-wintabs', hidden: true }), body = el('div', { className: 'vy-winb as-one' }), grip = el('i', { className: 'vy-wingrip', title: 'Drag to size the window' }), node = el('section', { className: 'vy-win', tabIndex: -1 }, head, tabs, body, grip);
    sel.setAttribute('aria-label', 'Where this window sits'); tabs.setAttribute('role', 'tablist'); node.setAttribute('role', 'dialog'); const w = { id: 'w' + (++opened), node, head, body, tabs, sel, panes: [pane], split: 'row', tab: pane.id, place: narrow() ? 'fill' : 'float', geo }; pane.win = w; wins.set(w.id, w); layer.append(node); node.dataset.win = w.id;
    const raise = () => { node.style.zIndex = String(++z); }; node.addEventListener('pointerdown', raise); raise();
    sel.addEventListener('change', () => { place(w, sel.value); tell(title.textContent + ': ' + sel.selectedOptions[0].textContent + '.'); }); back.addEventListener('click', () => [...w.panes].forEach((p) => close(p.id)));
    head.addEventListener('dblclick', (e) => { if (!e.target.closest('select,button')) [...w.panes].forEach((p) => close(p.id)); }); node.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.target.closest('input,select,textarea')) { e.stopPropagation(); [...w.panes].forEach((p) => close(p.id)); } });
    head.addEventListener('pointerdown', (e) => { if (e.button !== 0 || e.target.closest('select,button')) return; e.preventDefault(); drag(w, e); });
    grip.addEventListener('pointerdown', (e) => { if (e.button !== 0 || w.place !== 'float') return; e.preventDefault(); const sx = e.clientX, sy = e.clientY, g0 = { ...w.geo }, mv = (ev) => { w.geo.w = clamp(g0.w + ev.clientX - sx, 280, vw()); w.geo.h = clamp(g0.h + ev.clientY - sy, 180, innerHeight); room(); }, up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); });
    draw(w); return w;
  }
  function place(w, where) { if (!PLACES.includes(where)) return; if (where === 'float' && w.place !== 'float') { const r = w.node.getBoundingClientRect(); w.geo = { x: clamp(r.left, 21, vw() - 400), y: clamp(r.top, 21, innerHeight - 300), w: clamp(w.geo.w, 320, vw() - 42), h: clamp(w.geo.h, 240, innerHeight - 42) }; } w.place = where; room(); }
  /* the place a pointer is over: inside another window's compass, on the page's compass, or at an edge of the page */
  function target(self, x, y) {
    const over = document.elementsFromPoint(x, y).map((n) => n.closest && n.closest('.vy-win')).find((n) => n && n !== self.node), host = over && wins.get(over.dataset.win), r = host ? host.node.getBoundingClientRect() : view(), side = Math.min(144, r.width * 0.5, r.height * 0.5), c = { left: r.left + r.width / 2 - side / 2, top: r.top + r.height / 2 - side / 2, width: side, height: side };
    let zn = zone(c, x, y); if (!zn && !host) zn = x <= edge ? 'left' : x >= vw() - edge ? 'right' : y <= edge ? 'top' : y >= innerHeight - edge ? 'bottom' : null;
    return { host, rect: r, compass: c, zone: zn };
  }
  function drag(w, e) {
    const start = { x: e.clientX, y: e.clientY }; let moved = false, at = null, r0 = w.node.getBoundingClientRect(), off = { x: e.clientX - r0.left, y: e.clientY - r0.top };
    const mv = (ev) => { if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
      if (!moved) { moved = true; if (w.place !== 'float') { const gw = clamp(w.geo.w, 320, vw() - 42); off = { x: clamp(off.x, 21, gw - 89), y: 13 }; w.place = 'float'; } w.node.classList.add('moving'); document.body.classList.add('vy-docking'); }
      w.geo.x = ev.clientX - off.x; w.geo.y = ev.clientY - off.y; room(); at = target(w, ev.clientX, ev.clientY);
      Object.assign(compass.style, { left: at.compass.left + 'px', top: at.compass.top + 'px', width: at.compass.width + 'px', height: at.compass.height + 'px' }); compass.hidden = false; compass.dataset.over = at.host ? 'window' : 'page'; for (const i of compass.children) i.classList.toggle('on', i.dataset.z === at.zone);
      if (at.zone) { const g = at.zone === 'centre' ? (at.host ? at.rect : { left: 21, top: 21, width: vw() - 42, height: innerHeight - 42 }) : share(at.rect, at.zone, at.host ? 0.5 : part); Object.assign(ghost.style, { left: g.left + 'px', top: g.top + 'px', width: g.width + 'px', height: g.height + 'px' }); } ghost.hidden = !at.zone; };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); compass.hidden = true; ghost.hidden = true; w.node.classList.remove('moving'); document.body.classList.remove('vy-docking'); if (!moved) return;
      if (at && at.zone && at.host) into(w, at.host, at.zone); else if (at && at.zone) { place(w, at.zone === 'centre' ? 'fill' : at.zone); tell(w.node.getAttribute('aria-label') + ': ' + (at.zone === 'centre' ? 'fills the page' : 'docked ' + at.zone) + '.'); } else room(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  /** one window's panes go into another: beside its content on a side, or over it as a tab */
  function into(w, host, side) { if (w === host) return; const mine = w.panes.splice(0); host.split = side === 'centre' ? 'tabs' : side === 'left' || side === 'right' ? 'row' : 'column';
    if (side === 'left' || side === 'top') host.panes.unshift(...mine); else host.panes.push(...mine); for (const p of mine) p.win = host; if (side === 'centre') host.tab = mine[0].id; w.node.remove(); wins.delete(w.id); draw(host); room(); tell(mine.map((p) => p.title).join(', ') + ': ' + (side === 'centre' ? 'a tab in ' : 'docked ' + side + ' in ') + host.panes.filter((p) => !mine.includes(p)).map((p) => p.title).join(', ') + '.'); }
  /** a pane leaves the window it shares for one of its own */
  function out(id) { const p = panes.get(id), w = p && p.win; if (!w || w.panes.length < 2) return; w.panes.splice(w.panes.indexOf(p), 1); const r = w.node.getBoundingClientRect(); draw(w); const nw = makeWin(p, { x: r.left + 34, y: r.top + 34, w: Math.min(560, vw() - 42), h: Math.min(420, innerHeight - 42) }); room(); nw.node.focus({ preventScroll: true }); }
  /** put a part of the page into a window. node is moved; onReturn puts it back. */
  function open({ id, title, node, onReturn = () => {}, w = 640, h = 460, from = null }) {
    if (panes.has(id)) { const q = panes.get(id); q.win.node.style.zIndex = String(++z); q.win.node.focus({ preventScroll: true }); return q; }
    const outB = el('button', { type: 'button', textContent: 'Own window', title: 'Give this its own window' }), backB = el('button', { type: 'button', textContent: 'Return', title: 'Put it back where it came from' }), head = el('div', { className: 'vy-paneh', hidden: true }, el('b', { textContent: title }), outB, backB), hold = el('div', { className: 'vy-paneb' }, node), box = el('div', { className: 'vy-pane' }, head, hold);
    const p = { id, title, node, box, head, onReturn, from: from || document.activeElement, win: null }; box.dataset.pane = id; panes.set(id, p); outB.addEventListener('click', () => out(id)); backB.addEventListener('click', () => close(id)); head.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) close(id); });
    const n = wins.size, W = Math.min(w, vw() - 42), H = Math.min(h, innerHeight - 42), win = makeWin(p, { x: clamp(vw() - W - 34 - (n % 4) * 34, 21, vw()), y: clamp(89 + (n % 4) * 34, 21, innerHeight - H - 8), w: W, h: H }); room(); win.node.focus({ preventScroll: true }); tell(title + ' is in its own window. Escape returns it.'); return p;
  }
  /** a pane goes back where it came from; its window goes when it holds nothing */
  function close(id) { const p = panes.get(id); if (!p) return; const w = p.win; panes.delete(id); w.panes.splice(w.panes.indexOf(p), 1); p.box.remove(); p.onReturn(p.node); if (w.panes.length) draw(w); else { w.node.remove(); wins.delete(w.id); } room(); if (p.from && p.from.isConnected) p.from.focus({ preventScroll: true }); tell(p.title + ' is back in the page.'); }
  addEventListener('resize', () => { if (wins.size) room(); });
  return { open, close, out, into: (a, b, side) => { const A = panes.get(a), B = panes.get(b); if (A && B && A.win !== B.win && ['centre', ...SIDES].includes(side)) into(A.win, B.win, side); }, place: (id, where) => { const p = panes.get(id); if (p) place(p.win, where); }, has: (id) => panes.has(id), where: (id) => { const p = panes.get(id); return p ? { place: p.win.place, with: p.win.panes.map((q) => q.id), split: p.win.panes.length > 1 ? p.win.split : null } : null; }, panes, wins, target: (id, x, y) => { const p = panes.get(id); return p ? target(p.win, x, y) : null; } };
}
