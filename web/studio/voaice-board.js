// SPDX-License-Identifier: MIT
// Copyright (c) 2026 cryptoAGI. voaicey: the board. Part of github.com/cryptoAGI/voaice (web/studio).
/* voaice-board.js: one channel strip, in the order a desk has it: trim, high-pass, gate, four bands of EQ,
 * de-esser, compressor, limiter, fader. Pure functions over floats; each stage can be switched off. */
const lin = (db) => Math.pow(10, db / 20);
export function biquad(x, sr, kind, f, q = 0.707, db = 0) {
  const w = 2 * Math.PI * Math.min(Math.max(f, 10), sr * 0.45) / sr, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * q), A = Math.pow(10, db / 40), sq = 2 * Math.sqrt(A) * al; let b0, b1, b2, a0, a1, a2;
  if (kind === 'peak') { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
  else if (kind === 'lowshelf') { b0 = A * (A + 1 - (A - 1) * cs + sq); b1 = 2 * A * (A - 1 - (A + 1) * cs); b2 = A * (A + 1 - (A - 1) * cs - sq); a0 = A + 1 + (A - 1) * cs + sq; a1 = -2 * (A - 1 + (A + 1) * cs); a2 = A + 1 + (A - 1) * cs - sq; }
  else if (kind === 'highshelf') { b0 = A * (A + 1 + (A - 1) * cs + sq); b1 = -2 * A * (A - 1 + (A + 1) * cs); b2 = A * (A + 1 + (A - 1) * cs - sq); a0 = A + 1 - (A - 1) * cs + sq; a1 = 2 * (A - 1 - (A + 1) * cs); a2 = A + 1 - (A - 1) * cs - sq; }
  else if (kind === 'low') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (kind === 'band') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y;
}
/** the ten bands of the graphic equaliser, an octave apart */
export const GRAPHIC = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
/** how much a filter lifts or cuts at each frequency, in dB: what the curve on the spectrometer draws */
export function response(kind, f, q, db, sr, freqs) {
  const n = 4096, imp = new Float64Array(n); imp[0] = 1; const h = biquad(imp, sr, kind, f, q, db);
  return freqs.map((hz) => { const w = 2 * Math.PI * hz / sr; let re = 0, im = 0; for (let i = 0; i < n; i++) { re += h[i] * Math.cos(w * i); im -= h[i] * Math.sin(w * i); } return 20 * Math.log10(Math.max(Math.hypot(re, im), 1e-9)); });
}
/** the whole equaliser's curve: high-pass, the four bands, the ten graphic bands */
export function curve(s, sr, freqs) {
  const out = new Float64Array(freqs.length), add = (r) => r.forEach((v, i) => { out[i] += v; });
  if (s.highpass.on) { const r = response('high', s.highpass.hz, 0.707, 0, sr, freqs); add(r); add(r); } for (const b of s.eq) if (b.on && b.db) add(response(b.kind, b.hz, b.q, b.db, sr, freqs));
  if (s.graphic && s.graphic.on) GRAPHIC.forEach((hz, i) => { if (s.graphic.db[i] && hz < sr * 0.45) add(response('peak', hz, 1.41, s.graphic.db[i], sr, freqs)); }); return out;
}
/** the level a stage sees, smoothed: fast up, slow down */
function follow(x, sr, attackMs, releaseMs) { const a = Math.exp(-1 / (sr * attackMs / 1000)), r = Math.exp(-1 / (sr * releaseMs / 1000)), e = new Float64Array(x.length); let v = 0; for (let i = 0; i < x.length; i++) { const s = Math.abs(x[i]); v = s > v ? a * v + (1 - a) * s : r * v + (1 - r) * s; e[i] = v; } return e; }
/** the strip as it stands when nothing is touched: everything flat */
export const FLAT = () => ({ trim_db: 0, highpass: { on: false, hz: 80 }, gate: { on: false, threshold_db: -50, release_ms: 120 },
  eq: [{ on: false, kind: 'lowshelf', hz: 120, q: 0.707, db: 0 }, { on: false, kind: 'peak', hz: 400, q: 1, db: 0 }, { on: false, kind: 'peak', hz: 2800, q: 1.1, db: 0 }, { on: false, kind: 'highshelf', hz: 8000, q: 0.707, db: 0 }],
  graphic: { on: false, db: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, deess: { on: false, hz: 6500, threshold_db: -30, ratio: 4 }, comp: { on: false, threshold_db: -20, ratio: 2.2, attack_ms: 10, release_ms: 140, makeup_db: 0 }, limit: { on: false, ceiling_db: -1 }, fader_db: 0 });
/** run the strip. Returns the sound and, for the meters, the most each dynamics stage took off, in dB */
export function strip(x, sr, s = FLAT()) {
  let y = Float64Array.from(x); const took = { gate: 0, deess: 0, comp: 0, limit: 0 };
  if (s.trim_db) { const g = lin(s.trim_db); for (let i = 0; i < y.length; i++) y[i] *= g; }
  if (s.highpass.on) y = biquad(biquad(y, sr, 'high', s.highpass.hz), sr, 'high', s.highpass.hz);
  if (s.gate.on) { const e = follow(y, sr, 1, s.gate.release_ms), th = lin(s.gate.threshold_db); for (let i = 0; i < y.length; i++) { const g = e[i] >= th ? 1 : Math.pow(e[i] / th, 2); if (g < 1) took.gate = Math.max(took.gate, Math.min(60, -20 * Math.log10(Math.max(g, 1e-6)))); y[i] *= g; } }
  for (const b of s.eq) if (b.on && b.db) y = biquad(y, sr, b.kind, b.hz, b.q, b.db);
  if (s.graphic && s.graphic.on) GRAPHIC.forEach((hz, i) => { if (s.graphic.db[i]) y = biquad(y, sr, 'peak', hz, 1.41, s.graphic.db[i]); });
  if (s.deess.on) { const lo = biquad(biquad(y, sr, 'low', s.deess.hz), sr, 'low', s.deess.hz), hi = biquad(biquad(y, sr, 'high', s.deess.hz), sr, 'high', s.deess.hz), e = follow(hi, sr, 1, 60), th = lin(s.deess.threshold_db);   // a crossover whose two halves add back in step, so the top can be turned down alone
    for (let i = 0; i < y.length; i++) { let g = 1; if (e[i] > th) { const cut = 20 * Math.log10(e[i] / th) * (1 - 1 / s.deess.ratio); took.deess = Math.max(took.deess, cut); g = lin(-cut); } y[i] = lo[i] + g * hi[i]; } }
  if (s.comp.on) { const e = follow(y, sr, s.comp.attack_ms, s.comp.release_ms), th = lin(s.comp.threshold_db), mk = lin(s.comp.makeup_db); for (let i = 0; i < y.length; i++) { let g = 1; if (e[i] > th) { const cut = 20 * Math.log10(e[i] / th) * (1 - 1 / s.comp.ratio); took.comp = Math.max(took.comp, cut); g = lin(-cut); } y[i] *= g * mk; } }
  if (s.fader_db) { const g = lin(s.fader_db); for (let i = 0; i < y.length; i++) y[i] *= g; }
  if (s.limit.on) { const c = lin(s.limit.ceiling_db), e = follow(y, sr, 0.1, 80); for (let i = 0; i < y.length; i++) { if (e[i] > c) { took.limit = Math.max(took.limit, 20 * Math.log10(e[i] / c)); y[i] *= c / e[i]; } if (y[i] > c) y[i] = c; else if (y[i] < -c) y[i] = -c; } }
  for (const k of Object.keys(took)) took[k] = Math.round(took[k] * 10) / 10; return { sound: y, took };
}
