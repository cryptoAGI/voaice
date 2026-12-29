// SPDX-License-Identifier: MIT
// Copyright (c) 2026 cryptoAGI. voaicey: the voice studio. Part of github.com/cryptoAGI/voaice (web/studio).
/* voaicey.js: the page. A departure (A) is shaped and mixed into a new voice (B); both are seen, measured and compared.
 * It stands alone: five modules beside it, no library, no request once the page and a sample are loaded. */
import * as V from './voaice-measure.js';
import * as Sh from './voaice-shape.js';
import * as Bd from './voaice-board.js';
import * as An from './voaice-analyse.js';
import * as Au from './voaice-auto.js';

const $ = (id) => document.getElementById(id), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const k of kids.flat()) if (k != null && k !== false) e.append(k); return e; };
const hex = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join(''), nap = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const say = (t, bad) => { $('vy-msg').textContent = t; $('vy-msg').className = 'vy-msg' + (bad ? ' bad' : ''); }, fmt = (x, d = 1) => (x == null ? 'none' : Number(x).toFixed(d));
const note = (hz) => { if (!hz) return ''; const n = Math.round(69 + 12 * Math.log2(hz / 440)); return ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1); };
const S = { cfg: { departures: [], cast: [] }, name: '', dep: null, seed: '1', mine: {}, by: null, board: Bd.FLAT(), src: null, out: null, anA: null, anB: null, took: null, auto: null, show: true, spec: { mode: 'line', hold: true, freeze: false, smooth: 0.7 } };
const P = new URLSearchParams(location.search);

/* ---------- what is here to depart from ---------- */
async function config() {
  const tryJson = async (u) => { try { const r = await fetch(u); return r.ok ? await r.json() : null; } catch (e) { return null; } };
  const at = (document.querySelector('script[data-config]') || { dataset: {} }).dataset.config; if (!at) return { departures: [], cast: [] };
  const s = await tryJson(at); if (!s) return { departures: [], cast: [] }; if (!s.voices) return { departures: s.departures || [], cast: s.cast || [], builder: false };
  return { builder: true, departures: Object.entries(s.voices).filter(([, v]) => v && v.departure).map(([id, v]) => ({ id, label: v.label, belongs_to: v.belongs_to, sample: v.sample, sample_sha256: v.sample_sha256, body: v.body, licence: v.licence, attribution: v.attribution, file: v.file })), cast: s.cast_points || [] };
}
const label = () => (S.name || 'voice').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'voice';
const castHz = () => S.cfg.cast.map((c) => c.f0), baseHz = () => (S.anA && S.anA.pitch.median_hz) || 120;
const shape = () => { const own = Sh.ownShape(label(), S.seed, baseHz(), castHz()), v = {}; for (const f of Sh.SLIDERS) v[f.id] = f.id in S.mine ? S.mine[f.id] : own[f.id]; return v; };

/* ---------- sound in ---------- */
let ctx = null; const audio = () => (ctx = ctx || new (window.AudioContext || window.webkitAudioContext)());
async function take(bytes, what, facts = {}) {
  say('Reading ' + what + '…'); const sha = await hex(bytes), head = new Uint8Array(bytes.slice(0, 44)), dv = new DataView(head.buffer), isWav = head.length >= 44 && String.fromCharCode(...head.slice(0, 4)) === 'RIFF';
  const buf = await audio().decodeAudioData(bytes.slice(0)), n = Math.min(buf.length, buf.sampleRate * 60), x = new Float64Array(n); for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / buf.numberOfChannels; }
  S.src = { x, sr: buf.sampleRate, what, facts: { name: what, bytes: bytes.byteLength, sha256: sha, container: isWav ? 'WAV, ' + dv.getUint16(22, true) + ' channel(s), ' + dv.getUint32(24, true) + ' Hz, ' + dv.getUint16(34, true) + ' bit' : 'not a WAV: decoded by this browser', decoded: buf.numberOfChannels + ' channel(s) mixed to one, ' + buf.sampleRate + ' Hz' + (buf.length > n ? ', first 60 s of ' + Math.round(buf.duration) + ' s' : ''), ...facts } };
  await nap(); S.anA = An.analyse(x, S.src.sr); S.hintsA = An.hints(x, S.src.sr); S.houseA = (await atHouse(x, S.src.sr)).measured; S.cal = calOf(S.dep && S.dep.id, housePoint(S.houseA)); drawShape(); await render();
}
async function loadDeparture(d) { try { const r = await fetch(d.sample); if (!r.ok) throw new Error('answered ' + r.status); const b = await r.arrayBuffer(); if (d.sample_sha256 && await hex(b) !== d.sample_sha256) throw new Error('it is not the file this page was made with'); S.dep = d; await take(b, d.label + '\'s sample', { belongs_to: d.belongs_to, stands_on: d.body, licence: d.licence }); } catch (e) { say('That sample could not be read: ' + e.message, true); } }
function drawSource() {
  const pick = el('input', { type: 'file', accept: 'audio/*,.wav,.opus,.ogg' }), rec = el('button', { type: 'button', textContent: 'Record' }), box = $('vy-src'); let live = null; pick.setAttribute('aria-label', 'Choose a recording');
  pick.addEventListener('change', async () => { const f = pick.files[0]; if (!f) return; S.dep = { id: 'file', label: f.name, belongs_to: 'whoever recorded it' }; try { await take(await f.arrayBuffer(), f.name); } catch (e) { say('That file could not be read as sound: ' + e.message, true); } });
  rec.addEventListener('click', async () => { if (live) { live.stop(); return; }
    try { const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), chunks = []; live = new MediaRecorder(stream); rec.textContent = 'Stop'; rec.className = 'on'; live.ondataavailable = (e) => chunks.push(e.data);
      live.onstop = async () => { stream.getTracks().forEach((t) => t.stop()); live = null; rec.textContent = 'Record'; rec.className = ''; S.dep = { id: 'recording', label: 'a recording made here', belongs_to: 'whoever spoke' }; try { await take(await new Blob(chunks).arrayBuffer(), 'a recording made here'); } catch (e) { say('The recording could not be read: ' + e.message, true); } }; live.start(); setTimeout(() => live && live.stop(), 60000); }
    catch (e) { say('The microphone could not be used: ' + e.message, true); } });
  box.replaceChildren(S.cfg.departures.length ? el('div', { className: 'row' }, ...S.cfg.departures.map((d) => { const b = el('button', { type: 'button', textContent: d.label }); b.dataset.dep = d.id; b.addEventListener('click', () => loadDeparture(d)); return b; })) : null,
    S.cfg.departures.length ? el('p', { className: 'help', textContent: 'Each of these voices belongs to its owner. A new voice departs from one of them; it is not a copy.' }) : null,
    el('div', { className: 'row' }, pick, rec), el('p', { className: 'help', textContent: 'Or any recording: a file, or the microphone. Up to 60 seconds are used. Use a voice you have the right to work from.' }), el('div', { id: 'vy-srcfacts' }));
}

/* ---------- the shape, the board, the equaliser ---------- */
const slider = (f, get, set, cls = '') => { const id = 'vy-' + cls + f.id, r = el('input', { type: 'range', id, min: f.min, max: f.max, step: f.step }), out = el('output', { htmlFor: id }), row = el('div', { className: 'slide' }, el('label', { htmlFor: id, textContent: f.label }), r, out);
  const show = () => { out.textContent = Number(r.value) + (f.unit ? ' ' + f.unit : ''); }; r.title = f.help || ''; r.addEventListener('input', show); r.addEventListener('change', () => { set(Number(r.value)); changed(); }); row._sync = () => { r.value = get(); show(); if (f.mine) row.classList.toggle('mine', f.mine()); }; row._sync(); return row; };
let rows = [];
function drawShape() {
  const seed = el('input', { type: 'text', id: 'vy-seed', value: S.seed, maxLength: 12, size: 6 }), roll = el('button', { type: 'button', textContent: 'Roll again' }), back = el('button', { type: 'button', textContent: 'Back to the name\'s own' });
  seed.setAttribute('aria-label', 'Seed'); seed.addEventListener('change', () => { S.seed = seed.value.trim() || '1'; S.by = null; changed(); }); roll.addEventListener('click', () => { S.seed = String((parseInt(S.seed, 10) || 1) + 1); seed.value = S.seed; S.by = null; changed(); }); back.addEventListener('click', () => { S.mine = {}; S.seed = '1'; seed.value = '1'; S.by = null; changed(); });
  const rs = Sh.SLIDERS.map((f) => slider({ ...f, mine: () => f.id in S.mine }, () => shape()[f.id], (v) => { S.mine[f.id] = v; S.by = null; }, 's-'));
  rows = rows.filter((r) => !r.dataset.shape); rs.forEach((r) => { r.dataset.shape = '1'; rows.push(r); });
  $('vy-shape').replaceChildren(...rs, el('div', { className: 'row' }, el('label', {}, 'Seed ', seed), roll, back), el('p', { className: 'help', id: 'vy-shapesay' }));
}
const MODS = [
  ['Trim', null, [{ id: 'trim_db', label: 'Gain', min: -18, max: 18, step: 0.5, unit: 'dB', top: true }]],
  ['High-pass', 'highpass', [{ id: 'hz', label: 'From', min: 30, max: 300, step: 5, unit: 'Hz' }]],
  ['Gate', 'gate', [{ id: 'threshold_db', label: 'Below', min: -80, max: -20, step: 1, unit: 'dB' }, { id: 'release_ms', label: 'Release', min: 20, max: 500, step: 10, unit: 'ms' }]],
  ['De-esser', 'deess', [{ id: 'hz', label: 'Above', min: 3000, max: 10000, step: 100, unit: 'Hz' }, { id: 'threshold_db', label: 'Over', min: -60, max: -10, step: 1, unit: 'dB' }, { id: 'ratio', label: 'Ratio', min: 1.5, max: 10, step: 0.5, unit: ':1' }]],
  ['Compressor', 'comp', [{ id: 'threshold_db', label: 'Over', min: -50, max: 0, step: 1, unit: 'dB' }, { id: 'ratio', label: 'Ratio', min: 1, max: 12, step: 0.1, unit: ':1' }, { id: 'attack_ms', label: 'Attack', min: 0.5, max: 80, step: 0.5, unit: 'ms' }, { id: 'release_ms', label: 'Release', min: 20, max: 800, step: 10, unit: 'ms' }, { id: 'makeup_db', label: 'Make-up', min: 0, max: 18, step: 0.5, unit: 'dB' }]],
  ['Limiter', 'limit', [{ id: 'ceiling_db', label: 'Ceiling', min: -12, max: 0, step: 0.5, unit: 'dB' }]],
  ['Fader', null, [{ id: 'fader_db', label: 'Level', min: -24, max: 12, step: 0.5, unit: 'dB', top: true }]]];
const power = (obj, name) => { const b = el('button', { type: 'button', textContent: obj.on ? 'on' : 'off', className: obj.on ? 'on' : '' }); b.setAttribute('aria-pressed', String(!!obj.on)); b.setAttribute('aria-label', name + ': ' + (obj.on ? 'on' : 'off')); b.addEventListener('click', () => { obj.on = !obj.on; drawBoard(); drawEq(); changed(); }); return b; };
function drawBoard() {
  $('vy-board').replaceChildren(el('div', { className: 'strip' }, ...MODS.map(([name, key, fs]) => { const o = key ? S.board[key] : S.board, gr = el('span', { className: 'gr' }); gr.dataset.gr = key || '';
    return el('div', { className: 'mod' + (key && !o.on ? ' off' : '') }, el('h3', {}, name, gr, key ? power(o, name) : null), ...fs.map((f) => slider(f, () => o[f.id], (v) => { o[f.id] = v; if (key && !o.on) { o.on = true; drawBoard(); } }, 'b-' + (key || 'x') + '-'))); })),
  el('p', { className: 'help', textContent: 'One channel strip, in the order a desk has it: trim, high-pass, gate, equaliser, de-esser, compressor, fader, limiter. The orange figures are the most each stage took off.' }));
}
function drawEq() {
  const kinds = { lowshelf: 'Low shelf', peak: 'Bell', highshelf: 'High shelf' }, g = S.board.graphic, flat = el('button', { type: 'button', textContent: 'Flat' }); flat.addEventListener('click', () => { g.db = g.db.map(() => 0); S.board.eq.forEach((b) => { b.db = 0; }); drawEq(); changed(); });
  $('vy-eq').replaceChildren(el('div', { className: 'two' },
    el('div', {}, el('h3', { className: 'cap' }, 'Parametric: four bands'), ...S.board.eq.map((b, i) => el('div', { className: 'mod' + (b.on ? '' : ' off') }, el('h3', {}, (i + 1) + ' · ' + kinds[b.kind], power(b, 'Band ' + (i + 1))),
      slider({ id: 'hz', label: 'At', min: 30, max: 16000, step: 10, unit: 'Hz' }, () => b.hz, (v) => { b.hz = v; b.on = true; }, 'q' + i + '-'), slider({ id: 'db', label: 'Gain', min: -15, max: 15, step: 0.5, unit: 'dB' }, () => b.db, (v) => { b.db = v; if (!b.on) { b.on = true; drawEq(); } }, 'q' + i + '-'), slider({ id: 'q', label: 'Width (Q)', min: 0.3, max: 8, step: 0.1, unit: '' }, () => b.q, (v) => { b.q = v; }, 'q' + i + '-')))),
    el('div', {}, el('h3', { className: 'cap' }, el('span', {}, 'Graphic: ten bands, an octave apart'), power(g, 'Graphic equaliser')), el('div', { className: 'geq' + (g.on ? '' : ' off') }, ...Bd.GRAPHIC.map((hz, i) => { const id = 'vy-g' + i, r = el('input', { type: 'range', id, min: -12, max: 12, step: 0.5, value: g.db[i] }), o = el('output', { htmlFor: id, textContent: g.db[i] });
      r.setAttribute('aria-label', hz + ' Hz'); r.setAttribute('aria-orientation', 'vertical'); r.addEventListener('input', () => { o.textContent = r.value; }); r.addEventListener('change', () => { g.db[i] = Number(r.value); if (!g.on) { g.on = true; drawEq(); } changed(); }); return el('div', {}, o, r, el('span', { textContent: hz >= 1000 ? hz / 1000 + 'k' : hz })); })),
      el('div', { className: 'row' }, flat), el('p', { className: 'help', textContent: 'The curve of the whole equaliser is drawn in orange over the spectrometer.' }))));
}

/* ---------- B: the new voice ---------- */
let timer = null, busy = false, again = false; const changed = () => { for (const r of rows) r._sync && r._sync(); clearTimeout(timer); timer = setTimeout(render, 280); };
async function render() {
  if (!S.src) { drawSay(); return; } if (busy) { again = true; return; } busy = true; say('Making the voice…'); await nap();
  try { const v = shape(), y = Sh.shape(S.src.x, S.src.sr, v, label() + ':' + S.seed); await nap(); const o = Bd.strip(y, S.src.sr, S.board); S.out = { x: o.sound, sr: S.src.sr, shape: v }; S.took = o.took; await nap();
    S.anB = An.analyse(o.sound, S.src.sr); S.hintsB = An.hints(o.sound, S.src.sr); S.houseB = await atHouse(o.sound, S.src.sr); say('Made. A is the departure, B is the new voice.'); }
  catch (e) { say('The voice could not be made: ' + e.message, true); }
  busy = false; drawSay(); drawAnalysis(); drawForensics(); drawKeep(); if (again) { again = false; render(); }
}
function drawSay() {
  for (const g of document.querySelectorAll('[data-gr]')) g.textContent = S.took && S.took[g.dataset.gr] ? '−' + S.took[g.dataset.gr] + ' dB' : '';
  const v = shape(), mine = Object.keys(S.mine); $('vy-shapesay').textContent = (S.by ? 'Chosen by ' + S.by + '. ' : mine.length ? 'Yours: ' + mine.join(', ') + '. The rest come from the name and the seed. ' : 'Every number comes from the name and the seed: slight, and the same on every device. ') + (S.anA && S.anA.pitch.median_hz ? 'The departure reads ' + fmt(S.anA.pitch.median_hz) + ' Hz; this shape aims at about ' + fmt(S.anA.pitch.median_hz * v.pitch) + ' Hz.' : '');
  const f = S.src && S.src.facts; if ($('vy-srcfacts')) $('vy-srcfacts').replaceChildren(f ? el('p', { className: 'help', textContent: f.name + (f.belongs_to ? ': it belongs to ' + f.belongs_to : '') + '. ' + (f.stands_on ? 'It stands on ' + f.stands_on + ': ' + f.licence : '') }) : '');
}

/* ---------- scopes: oscilloscope, spectrometer, spectrogram, meters ---------- */
let node = null, an = null, playing = null, peakHold = null, gramX = 0, cursor = null;
function play(which) {
  stop(); const s = which === 'A' ? S.src : S.out; if (!s) { say('There is nothing to play yet: choose a point of departure.', true); return; } const c = audio(); c.resume();
  const b = c.createBuffer(1, s.x.length, s.sr); b.getChannelData(0).set(Float32Array.from(s.x)); node = c.createBufferSource(); node.buffer = b; node.loop = $('vy-loop').checked; an = c.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = S.spec.smooth; an.minDecibels = -100; an.maxDecibels = -10;
  node.connect(an); an.connect(c.destination); node.start(); playing = which; node.onended = () => { if (playing === which) { playing = null; marks(); } }; peakHold = null; marks(); requestAnimationFrame(frame);
}
function stop() { if (node) { try { node.onended = null; node.stop(); } catch (e) { /* already stopped */ } node = null; } playing = null; marks(); }
const marks = () => { for (const b of document.querySelectorAll('[data-play]')) b.classList.toggle('on', b.dataset.play === playing); };
const fit = (c) => { const w = Math.round(c.clientWidth * devicePixelRatio), h = Math.round(c.clientHeight * devicePixelRatio); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c.getContext('2d'); };
const X = (hz, w) => Math.log(hz / 20) / Math.log(1000) * w, HZ = (x, w) => 20 * Math.pow(1000, x / w);
function frame() {
  if (!an || !playing) return; requestAnimationFrame(frame); if (S.spec.freeze) return; const sr = audio().sampleRate, t = new Float32Array(an.fftSize), f = new Float32Array(an.frequencyBinCount); an.getFloatTimeDomainData(t); an.getFloatFrequencyData(f);
  let pk = 0, sq = 0; for (const v of t) { pk = Math.max(pk, Math.abs(v)); sq += v * v; } const tr = An.track(Float64Array.from(t), sr).filter((r) => r.f0), hz = tr.length ? tr[tr.length - 1].f0 : null;
  $('vy-m-peak').textContent = fmt(20 * Math.log10(Math.max(pk, 1e-6))) + ' dBFS'; $('vy-m-rms').textContent = fmt(20 * Math.log10(Math.max(Math.sqrt(sq / t.length), 1e-6))) + ' dBFS'; $('vy-m-f0').textContent = hz ? fmt(hz) + ' Hz ' + note(hz) : 'unvoiced';
  drawScope(t); drawSpec(f, sr); drawGram(f, sr);
}
function drawScope(t) { const c = $('vy-c-scope'), g = fit(c), w = c.width, h = c.height; g.clearRect(0, 0, w, h); g.strokeStyle = '#27313c'; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
  let s = 0; for (let i = 1; i < t.length / 2; i++) if (t[i - 1] <= 0 && t[i] > 0) { s = i; break; }   // start on a rising crossing, so the picture stands still
  const n = Math.min(2048, t.length - s); g.strokeStyle = playing === 'A' ? '#93a1ae' : '#39d98a'; g.lineWidth = 1.5 * devicePixelRatio; g.beginPath(); for (let i = 0; i < n; i++) { const x = i / n * w, y = h / 2 - t[s + i] * h / 2 * 0.95; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
function grid(g, w, h, lo, hi) { g.strokeStyle = '#1c242d'; g.fillStyle = '#5f6d7a'; g.font = 10 * devicePixelRatio + 'px system-ui'; g.lineWidth = 1; for (const hz of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) { const x = X(hz, w); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.fillText(hz >= 1000 ? hz / 1000 + 'k' : hz, x + 3, h - 4); }
  for (let d = hi; d >= lo; d -= 20) { const y = (hi - d) / (hi - lo) * h; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.fillText(d + ' dB', 3, y + 11 * devicePixelRatio); } }
function drawSpec(f, sr) {
  const c = $('vy-c-spec'), g = fit(c), w = c.width, h = c.height, lo = -100, hi = -10, Y = (d) => (hi - d) / (hi - lo) * h, bin = sr / (f.length * 2); g.clearRect(0, 0, w, h); grid(g, w, h, lo, hi);
  if (!peakHold || peakHold.length !== f.length) peakHold = Float32Array.from(f); for (let i = 0; i < f.length; i++) peakHold[i] = Math.max(f[i], peakHold[i] - 0.25);
  const col = playing === 'A' ? '#93a1ae' : '#39d98a';
  if (S.spec.mode === 'bars') { g.fillStyle = col; for (let fc = 25; fc < 20000; fc *= Math.pow(2, 1 / 3)) { const a = Math.max(1, Math.floor(fc / Math.pow(2, 1 / 6) / bin)), b = Math.min(f.length - 1, Math.ceil(fc * Math.pow(2, 1 / 6) / bin)); let s = 0; for (let k = a; k <= b; k++) s += Math.pow(10, f[k] / 10); const d = 10 * Math.log10(Math.max(s, 1e-12)), x0 = X(fc / Math.pow(2, 1 / 6), w), x1 = X(fc * Math.pow(2, 1 / 6), w); g.fillRect(x0 + 1, Y(d), Math.max(1, x1 - x0 - 2), h - Y(d)); } }
  else { g.strokeStyle = col; g.lineWidth = 1.4 * devicePixelRatio; g.beginPath(); let go = false; for (let k = 1; k < f.length; k++) { const hz = k * bin; if (hz < 20) continue; const x = X(hz, w), y = Y(f[k]); if (go) g.lineTo(x, y); else { g.moveTo(x, y); go = true; } } g.stroke(); }
  if (S.spec.hold) { g.strokeStyle = '#e9eef3'; g.globalAlpha = 0.45; g.lineWidth = 1; g.beginPath(); let go = false; for (let k = 1; k < f.length; k++) { const hz = k * bin; if (hz < 20) continue; const x = X(hz, w), y = Y(peakHold[k]); if (go) g.lineTo(x, y); else { g.moveTo(x, y); go = true; } } g.stroke(); g.globalAlpha = 1; }
  const fr = Array.from({ length: 120 }, (_, i) => HZ(i / 119 * w, w)).filter((x) => x < sr * 0.45), cv = Bd.curve(S.board, sr, fr); if (cv.some((v) => Math.abs(v) > 0.05)) { g.strokeStyle = '#ffb84d'; g.lineWidth = 2 * devicePixelRatio; g.beginPath(); fr.forEach((hz, i) => { const x = X(hz, w), y = h / 2 - cv[i] / 24 * h / 2; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); }
  if (cursor) { const hz = HZ(cursor.x * w, w), k = Math.min(f.length - 1, Math.round(hz / bin)); g.strokeStyle = '#ffb84d'; g.lineWidth = 1; g.beginPath(); g.moveTo(cursor.x * w, 0); g.lineTo(cursor.x * w, h); g.stroke(); $('vy-cursor').textContent = Math.round(hz) + ' Hz ' + note(hz) + ', ' + fmt(f[k]) + ' dB'; }
}
function drawGram(f, sr) { const c = $('vy-c-gram'), g = fit(c), w = c.width, h = c.height, bin = sr / (f.length * 2), step = Math.max(1, Math.round(2 * devicePixelRatio)); if (gramX + step > w) { g.drawImage(c, -step, 0); gramX = w - step; }
  for (let y = 0; y < h; y++) { const hz = 50 * Math.pow(160, 1 - y / h), k = Math.min(f.length - 1, Math.round(hz / bin)), v = Math.max(0, Math.min(1, (f[k] + 100) / 80)); g.fillStyle = 'hsl(' + (260 - 220 * v) + ' 90% ' + (6 + 58 * v) + '%)'; g.fillRect(gramX, y, step, 1); } gramX += step; }
function drawScopes() {
  const b = (t, w) => { const x = el('button', { type: 'button', textContent: t }); x.dataset.play = w; x.addEventListener('click', () => (w ? play(w) : stop())); return x; }, tog = (t, get, set) => { const x = el('button', { type: 'button', textContent: t, className: get() ? 'on' : '' }); x.setAttribute('aria-pressed', String(!!get())); x.addEventListener('click', () => { set(!get()); x.className = get() ? 'on' : ''; x.setAttribute('aria-pressed', String(!!get())); }); return x; };
  const sm = el('input', { type: 'range', min: 0, max: 0.95, step: 0.05, value: S.spec.smooth }); sm.setAttribute('aria-label', 'Averaging of the spectrometer'); sm.addEventListener('input', () => { S.spec.smooth = Number(sm.value); if (an) an.smoothingTimeConstant = S.spec.smooth; });
  const spec = el('canvas', { id: 'vy-c-spec' }); spec.style.height = '230px'; spec.setAttribute('role', 'img'); spec.setAttribute('aria-label', 'Spectrometer: level against frequency, 20 Hz to 20 kHz'); spec.addEventListener('pointermove', (e) => { const r = spec.getBoundingClientRect(); cursor = { x: (e.clientX - r.left) / r.width }; }); spec.addEventListener('pointerleave', () => { cursor = null; $('vy-cursor').textContent = 'move over the spectrometer to read a frequency'; });
  const scope = el('canvas', { id: 'vy-c-scope' }), gram = el('canvas', { id: 'vy-c-gram' }); scope.style.height = '130px'; gram.style.height = '130px'; scope.setAttribute('role', 'img'); scope.setAttribute('aria-label', 'Oscilloscope: the wave as it plays'); gram.setAttribute('role', 'img'); gram.setAttribute('aria-label', 'Spectrogram: frequency against time, 50 Hz to 8 kHz');
  $('vy-scopes').replaceChildren(el('div', { className: 'row' }, b('Play A · departure', 'A'), b('Play B · new voice', 'B'), b('Stop', ''), el('label', {}, el('input', { type: 'checkbox', id: 'vy-loop' }), ' loop')),
    el('div', { className: 'meters' }, el('span', {}, 'Peak ', el('b', { id: 'vy-m-peak', textContent: 'none' })), el('span', {}, 'RMS ', el('b', { id: 'vy-m-rms', textContent: 'none' })), el('span', {}, 'Pitch ', el('b', { id: 'vy-m-f0', textContent: 'none' }))),
    el('div', { className: 'scopes' }, el('div', { className: 'full' }, el('div', { className: 'cap' }, el('span', {}, 'Spectrometer'), el('b', { id: 'vy-cursor', textContent: 'move over the spectrometer to read a frequency' })), spec,
      el('div', { className: 'row' }, tog('Third-octave bars', () => S.spec.mode === 'bars', (v) => { S.spec.mode = v ? 'bars' : 'line'; }), tog('Peak hold', () => S.spec.hold, (v) => { S.spec.hold = v; peakHold = null; }), tog('Freeze', () => S.spec.freeze, (v) => { S.spec.freeze = v; }), el('label', {}, 'Averaging ', sm))),
      el('div', {}, el('div', { className: 'cap' }, 'Oscilloscope'), scope), el('div', {}, el('div', { className: 'cap' }, 'Spectrogram'), gram)));
}

/* ---------- analysis and forensics ---------- */
const ROWS = [['Pitch, median', (a) => a.pitch.median_hz, 'Hz'], ['Pitch, 10th to 90th', (a) => (a.pitch.p10_hz == null ? null : fmt(a.pitch.p10_hz) + ' to ' + fmt(a.pitch.p90_hz)), 'Hz'], ['Range', (a) => a.pitch.semitone_range, 'semitones'], ['Liveliness', (a) => a.pitch.liveliness, ''], ['Voiced', (a) => a.pitch.voiced_pct, '%'],
  ['Jitter (frame)', (a) => a.texture.jitter_pct, '%'], ['Shimmer (frame)', (a) => a.texture.shimmer_pct, '%'], ['Harmonics to noise', (a) => a.texture.hnr_db, 'dB'], ['Flatness', (a) => a.texture.flatness, ''],
  ['Centroid', (a) => a.spectrum.centroid_hz, 'Hz'], ['Roll-off, 85%', (a) => a.spectrum.rolloff85_hz, 'Hz'], ['Tilt', (a) => a.spectrum.tilt_db_per_octave, 'dB/octave'], ['Formants F1 F2 F3', (a) => a.spectrum.formants_hz.map((f) => f || '–').join('  '), 'Hz'],
  ['Peak', (a) => a.level.peak_dbfs, 'dBFS'], ['RMS', (a) => a.level.rms_dbfs, 'dBFS'], ['Crest', (a) => a.level.crest_db, 'dB'], ['Noise floor', (a) => a.level.noise_floor_dbfs, 'dBFS'], ['Dynamic range', (a) => a.level.dynamic_range_db, 'dB'], ['Pace', (a) => a.pace.peaks_per_second, 'peaks/s'], ['Length', (a) => a.seconds, 's']];
const cell = (v) => (v == null ? 'none' : typeof v === 'number' ? fmt(v, Math.abs(v) < 10 ? 2 : 1) : v);
function plot(c, series, { lo, hi, log = false, x0, x1 }) { const g = fit(c), w = c.width, h = c.height; g.clearRect(0, 0, w, h); const px = (x) => (log ? Math.log(x / x0) / Math.log(x1 / x0) : (x - x0) / (x1 - x0)) * w, py = (y) => (hi - y) / (hi - lo) * h;
  g.strokeStyle = '#1c242d'; g.fillStyle = '#5f6d7a'; g.font = 10 * devicePixelRatio + 'px system-ui'; for (let i = 0; i <= 4; i++) { const y = i / 4 * h; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.fillText(Math.round(hi - i / 4 * (hi - lo)), 3, Math.min(h - 3, y + 11 * devicePixelRatio)); }
  for (const s of series) { g.strokeStyle = s.col; g.fillStyle = s.col; g.lineWidth = 1.5 * devicePixelRatio; if (s.dots) { for (const [x, y] of s.pts) if (y != null) g.fillRect(px(x) - 1, py(y) - 1, 2.5 * devicePixelRatio, 2.5 * devicePixelRatio); } else { g.beginPath(); s.pts.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y)))); g.stroke(); } } }
function drawAnalysis() {
  if (!S.anA) { $('vy-an').replaceChildren(el('p', { className: 'help', textContent: 'Choose a point of departure and the measurements appear here: pitch, texture, spectrum, level and pace, for the departure and for the new voice.' })); return; }
  const A = S.anA, B = S.anB, t = el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: 'Measure' }), el('th', { textContent: 'A · departure' }), el('th', { textContent: 'B · new voice' }), el('th', { textContent: '' }))), el('tbody', {}, ...ROWS.map(([n, f, u]) => el('tr', {}, el('td', { textContent: n }), el('td', { className: 'a', textContent: cell(f(A)) }), el('td', { className: 'b', textContent: B ? cell(f(B)) : '' }), el('td', { className: 'a', textContent: u })))));
  const pc = el('canvas'), lc = el('canvas'); pc.style.height = '170px'; lc.style.height = '170px'; pc.setAttribute('role', 'img'); pc.setAttribute('aria-label', 'Pitch over time, A grey and B green'); lc.setAttribute('role', 'img'); lc.setAttribute('aria-label', 'Long-term average spectrum in third-octave bands, A grey and B green');
  $('vy-an').replaceChildren(el('div', { className: 'two' }, el('div', { className: 'scroll' }, t), el('div', {}, el('div', { className: 'cap' }, 'Pitch over time, Hz'), pc, el('div', { className: 'cap' }, 'Long-term average spectrum, dB, 50 Hz to 16 kHz'), lc,
    el('p', { className: 'help', textContent: 'Jitter and shimmer are measured frame to frame, not cycle by cycle: a clinical tool gives other values. Formants are the peaks of a linear-prediction envelope.' }))));
  const tr = (a) => a.track.filter((r) => r[1]).map((r) => [r[0], r[1]]), all = [...tr(A), ...(B ? tr(B) : [])].map((p) => p[1]), hi = Math.max(...all, 200) * 1.05, lo = Math.max(40, Math.min(...all, 100) * 0.9), T = Math.max(A.seconds, B ? B.seconds : 0);
  requestAnimationFrame(() => { plot(pc, [{ col: '#93a1ae', pts: tr(A), dots: true }, ...(B ? [{ col: '#39d98a', pts: tr(B), dots: true }] : [])], { lo, hi, x0: 0, x1: T });
    const L = (a) => a.ltas.map((b) => [b.hz, b.db]), dbs = [...L(A), ...(B ? L(B) : [])].map((p) => p[1]); plot(lc, [{ col: '#93a1ae', pts: L(A) }, ...(B ? [{ col: '#39d98a', pts: L(B) }] : [])], { lo: Math.max(-120, Math.min(...dbs)), hi: Math.max(...dbs) + 3, log: true, x0: 50, x1: 16000 }); });
}
const atHouse = async (x, sr, meta = {}) => V.measure(V.toInt16(An.resample(x, sr, 22050)), 22050, meta);
const housePoint = (m) => (m && m.f0 && m.f0.median ? { f0: m.f0.median, centroid: m.metrics.spectralCentroid, live: (m.f0.p90 - m.f0.p10) / m.f0.median, hnr: m.metrics.harmonicNoiseRatio } : null);
/* a sample that went through a codec reads duller than the file its voice was measured from. The sample and the file
 * are the same voice, so the ratio of their centroids is the codec's colour, and it is taken out before comparing. */
const calOf = (id, pt) => { const c = S.cfg.cast.find((q) => q.id === id); return c && pt ? c.centroid / pt.centroid : 1; }, cal = (pt, k) => (pt ? { ...pt, centroid: pt.centroid * k } : pt);
const nearest = (p) => S.cfg.cast.map((c) => ({ id: c.id, d: An.distance(p, c) })).sort((a, b) => a.d - b.d);
function report() { const hB = S.houseB && cal(housePoint(S.houseB.measured), S.cal || 1); return { format: 'voaicey.report/1', made: new Date().toISOString(), tool: 'voaicey (github.com/cryptoAGI/voaice web/studio), ' + V.TOOL, read_this: 'Measurements of two recordings. Hints say where to listen and are not findings. Nothing here identifies a speaker.',
  source: S.src && S.src.facts, departure: S.anA && { ...S.anA, track: undefined, hints: S.hintsA }, new_voice: S.anB && { ...S.anB, track: undefined, hints: S.hintsB, vprint: S.houseB && S.houseB.vprint }, compared: S.anA && S.anB ? An.compare(S.anA, S.anB) : null, nearest_voices: hB ? nearest(hB).slice(0, 5) : [], shape: S.out && S.out.shape, board: S.board }; }
function drawForensics() {
  if (!S.anA) { $('vy-fx').replaceChildren(el('p', { className: 'help', textContent: 'The file\'s own facts, signs of damage, hum, places to listen, and how far the new voice stands from its departure and from the voices already kept.' })); return; }
  const f = S.src.facts, A = S.anA, facts = [['File', f.name], ['Size', f.bytes.toLocaleString('en') + ' bytes'], ['sha256', f.sha256], ['Container', f.container], ['As decoded', f.decoded], ['Clipping', A.level.clipped_runs ? A.level.clipped_runs + ' run(s) at full scale' : 'none found'], ['DC offset', cell(A.level.dc_offset)], ['Silence', cell(A.level.silence_pct) + ' %'], ['Mains hum', '50 Hz ' + cell(A.hum.at_50_hz_db) + ' dB, 60 Hz ' + cell(A.hum.at_60_hz_db) + ' dB over its neighbours' + (Math.max(A.hum.at_50_hz_db, A.hum.at_60_hz_db) > 12 ? ': worth a listen' : '')]];
  const cmp = S.anB ? An.compare(S.anA, S.anB) : null, hB = S.houseB && cal(housePoint(S.houseB.measured), S.cal || 1), near = hB ? nearest(hB) : [], H = (list, which) => (list && list.length ? list.slice(0, 12).map((h) => { const b = el('button', { type: 'button', textContent: which + ' ' + fmt(h.t, 2) + ' s' }); b.title = h.kind; b.addEventListener('click', () => { play(which); }); return el('tr', {}, el('td', {}, b), el('td', { textContent: h.kind }), el('td', { className: 'a', textContent: cell(h.strength) })); }) : []);
  const dl = el('button', { type: 'button', textContent: 'Download the report (.json)' }); dl.addEventListener('click', () => save(JSON.stringify(report(), null, 1) + '\n', label() + '.voaicey-report.json', 'application/json'));
  $('vy-fx').replaceChildren(el('div', { className: 'two' }, el('div', {}, el('div', { className: 'cap' }, 'The departure, as a file'), el('table', {}, el('tbody', {}, ...facts.map(([k, v]) => el('tr', {}, el('th', { textContent: k }), el('td', { textContent: v, style: 'word-break:break-all' }))))),
    el('div', { className: 'cap' }, 'Where to listen'), el('div', { className: 'scroll' }, el('table', {}, el('tbody', {}, ...H(S.hintsA, 'A'), ...H(S.hintsB, 'B'), !(S.hintsA || []).length && !(S.hintsB || []).length ? el('tr', {}, el('td', { textContent: 'No abrupt change, digital silence or sample jump was found.' })) : null)))),
  el('div', {}, el('div', { className: 'cap' }, 'B against A'), cmp ? el('table', {}, el('tbody', {}, ...[['Distance, in the house\'s units', cmp.distance], ['Pitch', cmp.pitch_semitones == null ? null : cell(cmp.pitch_semitones) + ' semitones'], ['Centroid', cmp.centroid_ratio == null ? null : '× ' + cell(cmp.centroid_ratio)], ['Shape of the spectrum', cmp.ltas_shape_rms_db == null ? null : cell(cmp.ltas_shape_rms_db) + ' dB apart'], ['Formants', cmp.formant_shift.map((x) => (x ? '× ' + cell(x) : '–')).join('  ')], ['Voiceprint of B', S.houseB ? S.houseB.vprint.hash : null]].map(([k, v]) => el('tr', {}, el('th', { textContent: k }), el('td', { textContent: cell(v), style: 'word-break:break-all' }))))) : null,
    near.length ? el('div', {}, el('div', { className: 'cap' }, 'B against the voices already kept'), el('table', {}, el('tbody', {}, ...near.slice(0, 5).map((n) => el('tr', {}, el('th', { textContent: n.id }), el('td', { textContent: cell(n.d) + (n.d < 1 ? ': close' : '') })))))) : null,
    el('p', { className: 'help', textContent: 'A small distance says two measurements are alike. It does not say the speaker is the same. The places to listen are hints, never findings. Against the kept voices, the colour a sample\'s encoding adds is taken out first; for a recording of your own nothing is taken out, so read those distances loosely.' }), el('div', { className: 'row' }, dl))));
}

/* ---------- autonomous mode ---------- */
function drawAuto() {
  const on = $('vy-auto').checked, brief = el('select', { id: 'vy-brief' }, ...Object.entries(Au.BRIEFS).map(([k, b]) => el('option', { value: k, textContent: k + ': ' + b.say }))), n = el('input', { type: 'number', id: 'vy-n', min: 4, max: 40, value: 12 }), show = el('input', { type: 'checkbox', id: 'vy-show', checked: S.show }), go = el('button', { type: 'button', className: 'go', textContent: 'Let it choose', id: 'vy-run' });
  const ep = el('input', { type: 'text', id: 'vy-ep', placeholder: 'http://127.0.0.1:11434', size: 22 }), md = el('input', { type: 'text', id: 'vy-model', placeholder: 'model name', size: 14 }); brief.setAttribute('aria-label', 'What good means'); n.setAttribute('aria-label', 'How many candidates'); ep.setAttribute('aria-label', 'Address of a model on this machine'); md.setAttribute('aria-label', 'Model name');
  show.addEventListener('change', () => { S.show = show.checked; }); go.addEventListener('click', () => runAuto(brief.value, Number(n.value), ep.value.trim() && md.value.trim() ? { endpoint: ep.value.trim(), model: md.value.trim(), who: S.name || 'an agent' } : null));
  $('vy-autobox').replaceChildren(el('p', { className: 'help', textContent: on ? 'It decides what good means first, then renders candidates, measures each, and takes the best. The sliders are its own while this is on.' : 'Switch it on at the top and the agent chooses its own voice: you watch the process, or only see the result.' }),
    on ? el('div', {}, el('div', { className: 'row' }, el('label', {}, 'What good means ', brief)), el('div', { className: 'row' }, el('label', {}, 'Candidates ', n), el('label', {}, show, ' show the process'), go),
      el('details', {}, el('summary', { textContent: 'Let a model on this machine choose' }), el('div', { className: 'row' }, ep, md), el('p', { className: 'help', textContent: 'Optional. A model that speaks the Ollama chat API (bankML serve does) is sent the table of measurements, never the sound, and only at an address on this machine. Without one, the highest score chooses.' })), el('div', { id: 'vy-autolog', className: 'scroll' })) : null);
  for (const id of ['vy-shape', 'vy-board', 'vy-eq']) $(id).classList.toggle('inert', on); for (const id of ['vy-shape', 'vy-board', 'vy-eq']) $(id).inert = on;
}
async function runAuto(brief, n, model) {
  const deps = S.cfg.departures.length ? S.cfg.departures : null; if (!deps && !S.src) { say('Choose a recording first: it is what the candidates are made from.', true); return; } $('vy-run').disabled = true; const log = $('vy-autolog'), sounds = {}, t0 = Date.now();
  const sample = async (id) => { if (sounds[id]) return sounds[id]; if (!deps) return (sounds[id] = { x: S.src.x, sr: S.src.sr }); const d = deps.find((q) => q.id === id), b = await (await fetch(d.sample)).arrayBuffer(); if (d.sample_sha256 && await hex(b) !== d.sample_sha256) throw new Error('a sample is not the file this page was made with'); const a = await audio().decodeAudioData(b), x = Float64Array.from(a.getChannelData(0)); return (sounds[id] = { x, sr: a.sampleRate, k: calOf(id, housePoint((await atHouse(x, a.sampleRate)).measured)) }); };
  const head = el('tr', {}, ...['', 'From', 'Pitch', 'Hz', 'Clarity, dB', 'Nearest voice', 'Score'].map((h) => el('th', { textContent: h }))), body = el('tbody'); log.replaceChildren(S.show ? el('table', {}, el('thead', {}, head), body) : el('p', { className: 'help', textContent: 'Choosing…' }));
  try { const run = await Au.run({ brief, n: Math.max(4, Math.min(40, n || 12)), seed: label() + ':' + S.seed, departures: deps ? deps.map((d) => d.id) : ['source'], rng: Sh.rng, cast: S.cfg.cast, distance: An.distance, model,
      make: async (c) => { const s = await sample(c.departure), cut = s.x.subarray(0, Math.min(s.x.length, s.sr * 6)), y = Sh.shape(cut, s.sr, c.shape, label() + ':' + S.seed + ':' + c.id), m = await atHouse(y, s.sr), p = cal(housePoint(m.measured), s.k || 1); await nap(); if (p) p.hnr = An.analyse(y, s.sr).texture.hnr_db; return p; },
      onStep: (c, table) => { say('Candidate ' + table.length + ' of ' + n + '…'); if (S.show) { body.append(el('tr', { id: 'vy-cand-' + c.id }, el('td', { textContent: c.id }), el('td', { textContent: c.departure }), el('td', { textContent: '× ' + c.shape.pitch }), el('td', { textContent: c.measured ? c.measured.f0 : 'none' }), el('td', { textContent: c.measured ? c.measured.hnr : '' }), el('td', { textContent: c.nearest ? c.nearest.voice + ' ' + c.nearest.distance : '' }), el('td', { textContent: c.score.total }))); log.scrollTop = log.scrollHeight; } } });
    const w = run.candidates.find((c) => c.id === run.winner); S.auto = { ...run, seconds: Math.round((Date.now() - t0) / 100) / 10 }; S.mine = { ...w.shape }; S.by = 'the agent itself, in autonomous mode (' + run.chosen_by + ')';
    if (S.show) { const r = $('vy-cand-' + w.id); if (r) r.className = 'win'; } log.append(el('p', { className: 'help', textContent: 'Chosen: candidate ' + w.id + ', from ' + w.departure + ', by ' + run.chosen_by + '. ' + (run.why || '') + ' Brief: ' + run.said + '. ' + run.candidates.length + ' candidates in ' + S.auto.seconds + ' s.' }));
    if (deps) await loadDeparture(deps.find((d) => d.id === w.departure)); else { for (const r of rows) r._sync && r._sync(); await render(); } say('It chose its voice. Play B to hear it.'); }
  catch (e) { say('It could not choose: ' + e.message, true); } $('vy-run').disabled = false;
}

/* ---------- keep ---------- */
function save(data, name, type) { const u = URL.createObjectURL(new Blob([data], { type })), a = el('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
async function voaiceDoc() {
  const pcm = V.toInt16(S.out.x), wav = V.wav(pcm, S.out.sr), m = await V.measure(pcm, S.out.sr, { text: 'the words of the departure', source: (S.dep ? S.dep.label : 'a recording') + ' (sha256 ' + S.src.facts.sha256 + '), shaped and mixed in voaicey', at: new Date().toISOString(), wav_sha256: await hex(wav) }), d = S.dep || {}, a = S.anB;
  m.provenance.kind = 'rendered: a new voice derived from ' + (d.label || 'a recording') + ' by the shape and the board in render. The print names this rendering, not a speaker.';
  return { format: 'voaice/1', id: label(), label: (S.name || label()).toUpperCase(), engine: 'voaice', model: '', sampleRate: m.sampleRate, measured: m.measured, vprint: m.vprint, provenance: m.provenance,
    render: { engine: 'voaice', voice: label(), derived: true, departure: { voice: d.id || 'file', label: d.label || S.src.facts.name, belongs_to: d.belongs_to || null, sample_sha256: S.src.facts.sha256, ...(d.file ? { file: { ...d.file, binds_as: 'point of departure', copied: false } } : {}), ...(d.body ? { body: d.body, licence: d.licence } : {}), ...(d.attribution ? { attribution: d.attribution } : {}) },
      shape: { format: 'agenticplace.voice-shape/1', seed: S.seed, ...Object.fromEntries(Object.entries(S.out.shape).map(([k, v]) => [k === 'warmth' || k === 'presence' ? k + '_db' : k, v])), ...(S.by ? { chosen_by: S.by } : { set_by_the_holder: Object.keys(S.mine) }) }, board: S.board, note: 'how to speak it, not who it sounds like' },
    analysis: { format: 'voaicey.analysis/1', pitch: a.pitch, texture: a.texture, spectrum: a.spectrum, level: a.level, pace: a.pace }, ...(S.auto && S.by ? { autonomous: S.auto } : {}), synthesis: null,
    _why: ['A vprint is a fingerprint of a measurement, not of a speaker. Measured again with other settings, the same voice gives another print.', 'This voice was derived from a point of departure. The departure\'s own voice belongs to its owner.'] };
}
function drawKeep() {
  const ok = !!S.out, w = el('button', { type: 'button', textContent: 'Download the voice (.wav)', disabled: !ok }), v = el('button', { type: 'button', className: 'go', textContent: 'Download its .voaice', disabled: !ok }), use = el('button', { type: 'button', textContent: 'Use this shape in the builder', disabled: !ok, hidden: !S.cfg.builder });
  w.addEventListener('click', () => save(V.wav(V.toInt16(S.out.x), S.out.sr), label() + '.voice.wav', 'audio/wav')); v.addEventListener('click', async () => save(JSON.stringify(await voaiceDoc(), null, 1) + '\n', label() + '.voaice', 'application/json'));
  use.addEventListener('click', () => { try { sessionStorage.setItem('apVoiceShape', JSON.stringify({ name: label(), departure: S.dep && S.dep.id, seed: S.seed, values: S.out.shape, chosen_by: S.by })); location.href = 'build.html'; } catch (e) { say('The shape could not be handed over: ' + e.message, true); } });
  $('vy-out').replaceChildren(el('div', { className: 'row' }, v, w, use), el('p', { className: 'help', textContent: ok ? 'The .voaice holds the measurement of this rendering, the shape, the board and where it departed from. The builder takes the eight numbers of the shape; the board stays here.' : 'Make a voice first.' }));
}

/* ---------- begin ---------- */
S.cfg = await config(); S.name = (P.get('name') || '').slice(0, 48); $('vy-name').value = S.name; if (P.get('seed')) S.seed = P.get('seed').slice(0, 12); $('vy-back').hidden = !S.cfg.builder;
$('vy-name').addEventListener('change', () => { S.name = $('vy-name').value.trim(); S.by = null; changed(); }); $('vy-auto').addEventListener('change', drawAuto);
drawSource(); drawScopes(); drawShape(); drawBoard(); drawEq(); drawAuto(); drawAnalysis(); drawForensics(); drawKeep(); drawSay();
window.Voaicey = { ready: true, state: S, play, stop, render, report, voaiceDoc, runAuto, load: (id) => loadDeparture(S.cfg.departures.find((d) => d.id === id)), take };
const first = S.cfg.departures.find((d) => d.id === P.get('departure')); if (first) loadDeparture(first); if (P.get('auto') === '1') { $('vy-auto').checked = true; drawAuto(); $('vy-autobox').scrollIntoView({ block: 'center' }); }
