// SPDX-License-Identifier: MIT
// Copyright (c) 2026 cryptoAGI. voaicey: the voice print. Part of github.com/cryptoAGI/voaice (web/studio).
/* voaice-print.js: a voice print that can be looked at, compared and judged.
 *   picture()   the sound from start to end as a fine spectrogram, to draw
 *   print()     what makes a voice sound as it does, as numbers: the shape of its spectrum where it is voiced (level
 *               taken out, so loud and quiet give the same print), its pitch, its formants, its texture; with a
 *               vector to compare by, and a verdict on how far the print can be trusted
 *   likeness()  two prints compared: 1 is the same measurement, near 0 is plainly another voice; apart() says in what
 * A print is a measurement of one recording. It does not say who is speaking, and two people can give like prints. */
import * as An from './voaice-analyse.js';
export const BANDS = 24, LO = 100, HI = 8000, PIC_LO = 60;
/** four groups of frequency, each with its own colour in the picture: what in a voice lives where */
export const GROUPS = [{ id: 'pitch', from_hz: 60, to_hz: 300, what: 'the note of the voice and its first harmonics' }, { id: 'body', from_hz: 300, to_hz: 1000, what: 'the first formant: how open and warm it is' },
  { id: 'clarity', from_hz: 1000, to_hz: 3500, what: 'the second and third formants: which vowel, how forward' }, { id: 'air', from_hz: 3500, to_hz: 8000, what: 'breath and hiss: s, sh, brightness' }];
/** which group a frequency falls in: 0 to 3 */
export const groupOf = (hz) => (hz < 300 ? 0 : hz < 1000 ? 1 : hz < 3500 ? 2 : 3);
const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10), r3 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000);
/** the picture: cols across time, bands up a log scale from 60 Hz, each 0..1 over 70 dB below the loudest point */
export function picture(x, sr, cols = 240, bands = 64) {
  const n = sr > 30000 ? 4096 : 2048, hi = Math.min(HI, sr / 2 * 0.98), lo = Math.log(PIC_LO), st = (Math.log(hi) - lo) / bands, v = new Float32Array(cols * bands); let top = 1e-12; cols = Math.max(2, cols);
  for (let c = 0; c < cols; c++) { const m = An.spectrum(x, Math.max(0, Math.floor((x.length - n) * c / (cols - 1))), n);
    for (let b = 0; b < bands; b++) { const a = Math.exp(lo + b * st) * n / sr, z = Math.exp(lo + (b + 1) * st) * n / sr; let pk = 0;
      if (z - a < 1) { const k = (a + z) / 2, i = Math.min(m.length - 2, Math.max(1, Math.floor(k))), f = k - i; pk = m[i] * (1 - f) + m[i + 1] * f; }   // a band thinner than one bin: read between the two bins it lies in
      else for (let k = Math.max(1, Math.ceil(a)); k <= Math.floor(z) && k < m.length; k++) if (m[k] > pk) pk = m[k];
      v[c * bands + b] = pk; if (pk > top) top = pk; } }
  for (let i = 0; i < v.length; i++) v[i] = Math.max(0, 1 + 20 * Math.log10(v[i] / top + 1e-12) / 70);
  return { cols, bands, v, seconds: x.length / sr, lo_hz: PIC_LO, hi_hz: Math.round(hi) };
}
/** the shape of the spectrum where the sound is voiced, from one part of it to another (0..1): BANDS numbers in dB about their own mean */
export function profile(x, sr, track, from = 0, to = 1) {
  const n = sr > 30000 ? 2048 : 1024, hi = Math.min(HI, sr / 2 * 0.98), lo = Math.log(LO), st = (Math.log(hi) - lo) / BANDS, acc = new Float64Array(BANDS), secs = x.length / sr, voicedAt = (t) => { const r = track[Math.min(track.length - 1, Math.max(0, Math.round((t - 0.02) / 0.01)))]; return !!(r && r[1]); };
  let frames = 0; const gp = new Float64Array(GROUPS.length), run = (all) => { acc.fill(0); gp.fill(0); frames = 0; for (let i = Math.floor(x.length * from); i + n <= x.length * to; i += n / 2) { if (!all && !voicedAt((i + n / 2) / sr)) continue; const m = An.spectrum(x, i, n);
    for (let b = 0; b < BANDS; b++) { const a = Math.max(1, Math.floor(Math.exp(lo + b * st) * n / sr)), z = Math.max(a, Math.ceil(Math.exp(lo + (b + 1) * st) * n / sr) - 1); let s = 0; for (let k = a; k <= z && k < m.length; k++) s += m[k] * m[k]; acc[b] += s / (z - a + 1); } for (let k = Math.ceil(60 * n / sr); k < m.length && k * sr / n < HI; k++) gp[groupOf(k * sr / n)] += m[k] * m[k]; frames++; } };
  run(false); const voiced = frames > 0; if (!voiced) run(true); if (!frames || secs <= 0) return { db: null, frames: 0, voiced: false, groups: null };
  const db = Array.from(acc, (s) => 10 * Math.log10(Math.max(s / frames, 1e-18))), mean = db.reduce((s, d) => s + d, 0) / BANDS;
  const all = gp.reduce((t, v) => t + v, 0); return { db: db.map((d) => r1(Math.max(-40, d - mean))), frames, voiced, groups: all > 0 ? Array.from(gp, (v) => r1(100 * v / all)) : null };
}
const med = (a) => { const s = a.filter((v) => v != null).sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : null; };
/** the numbers two prints are compared by: the profile, the pitch, the breath in the voice and the slope of its
 *  spectrum. Chosen on the house's own voices: these hold when one voice says different sentences (profile within
 *  2.5 dB, pitch within 7%), and move between voices (profile 5 dB and more). The formants are in the print but not
 *  here: over a few seconds they follow the words more than the voice. */
export const REST = 3;
export function vector(p) { return [...(p.profile_db || new Array(BANDS).fill(0)).map((d) => (d || 0) / 4), (p.pitch.median_hz ? Math.log2(p.pitch.median_hz / 150) : 0) * 4, (p.texture.hnr_db || 0) / 10, (p.tilt_db_per_octave || 0) / 2].map(r3); }
/** how far apart two prints are, in parts: { profile_db, pitch_semitones, hnr_db, tilt_db } */
export function apart(a, b) { const u = a.vector || a, w = b.vector || b; if (!u || !w || u.length !== w.length) return null; let prof = 0; for (let i = 0; i < BANDS; i++) prof += (u[i] - w[i]) ** 2;
  return { profile_db: r1(Math.sqrt(prof / BANDS) * 4), pitch_semitones: r1((u[BANDS] - w[BANDS]) * 3), hnr_db: r1((u[BANDS + 1] - w[BANDS + 1]) * 10), tilt_db: r1((u[BANDS + 2] - w[BANDS + 2]) * 2) }; }
/** two prints, or two vectors: 1 is the same measurement. On the house's voices, one voice saying other words reads
 *  0.6 and up, and another voice 0.3 and down. only = how many of the last numbers to count (0: the profile alone). */
export function likeness(a, b, only = REST) { const u = a.vector || a, w = b.vector || b; if (!u || !w || u.length !== w.length) return null; let prof = 0, rest = 0; for (let i = 0; i < BANDS; i++) prof += (u[i] - w[i]) ** 2; for (let i = BANDS; i < BANDS + only; i++) rest += Math.abs(u[i] - w[i]);
  return r3(Math.exp(-(Math.sqrt(prof / BANDS) + rest) / 3)); }
/** the likeness in words */
export const verdict = (l) => (l == null ? 'not compared' : l >= 0.999 ? 'the same measurement' : l >= 0.55 ? 'alike: these could be one voice' : l > 0.32 ? 'related, and not the same voice' : 'plainly another voice');
const grade = (v, good, fair, down) => (v == null ? 'poor' : (down ? v <= good : v >= good) ? 'good' : (down ? v <= fair : v >= fair) ? 'fair' : 'poor'), RANK = { good: 2, fair: 1, poor: 0 };
/** how far a print can be trusted: enough voiced sound, clear of its noise, not clipped, and alike in its two halves */
export function quality(an, steady) {
  const voiced = r3(an.seconds * (an.pitch.voiced_pct || 0) / 100), checks = [
    ['voiced', voiced, grade(voiced, 3, 1.5), (g) => voiced + ' s of voiced sound' + (g === 'good' ? '' : ': 3 s or more gives a print that holds')],
    ['clear', an.level.dynamic_range_db, grade(an.level.dynamic_range_db, 30, 18), (g) => r1(an.level.dynamic_range_db) + ' dB between the voice and the quiet around it' + (g === 'good' ? '' : ': the noise is in the print')],
    ['clipped', an.level.clipped_runs, grade(an.level.clipped_runs, 0, 3, true), (g) => (g === 'good' ? 'not clipped' : an.level.clipped_runs + ' clipped places: the top of the wave was cut off')],
    ['steady', steady, grade(steady, 0.6, 0.4), (g) => (steady == null ? 'too short to compare its two halves' : 'its two halves are ' + steady + ' alike' + (g === 'good' ? '' : ': the print moves with what is being said'))]];
  const worst = checks.reduce((w, c) => (RANK[c[2]] < RANK[w] ? c[2] : w), 'good');
  return { grade: worst, voiced_seconds: voiced, dynamic_range_db: r1(an.level.dynamic_range_db), clipped_runs: an.level.clipped_runs, steadiness: steady, checks: checks.map(([id, , g, say]) => ({ id, grade: g, says: say(g) })), note: 'A verdict on the measurement, not on the voice: a good print is one that a second recording of the same voice would come close to.' };
}
/** the print of a sound. an is its analysis (voaice-analyse.js analyse()), made here when it is not given. */
export async function print(x, sr, an = An.analyse(x, sr)) {
  const whole = profile(x, sr, an.track), part = (from, to) => { const tr = an.track.filter((r) => r[0] >= an.seconds * from && r[0] < an.seconds * to), f0s = tr.map((r) => r[1]).filter(Boolean), p = profile(x, sr, an.track, from, to); return p.db && p.frames >= 4 && f0s.length >= 10 ? { profile_db: p.db, pitch: { median_hz: med(f0s) }, texture: {}, tilt_db_per_octave: 0 } : null; };
  const p = { format: 'voaice.print/1', bands: { count: BANDS, from_hz: LO, to_hz: Math.round(Math.min(HI, sr / 2 * 0.98)), scale: 'logarithmic', over: whole.voiced ? 'the voiced frames' : 'every frame: nothing was voiced' }, profile_db: whole.db,
    pitch: { median_hz: an.pitch.median_hz, p10_hz: an.pitch.p10_hz, p90_hz: an.pitch.p90_hz, liveliness: an.pitch.liveliness }, formants_hz: an.spectrum.formants_hz, texture: { hnr_db: an.texture.hnr_db, jitter_pct: an.texture.jitter_pct, shimmer_pct: an.texture.shimmer_pct }, tilt_db_per_octave: an.spectrum.tilt_db_per_octave };
  p.groups = GROUPS.map((g, i) => ({ id: g.id, from_hz: g.from_hz, to_hz: g.to_hz, share_pct: whole.groups ? whole.groups[i] : null })); p.vector = vector(p); const a = part(0, 0.5), b = part(0.5, 1), steady = a && b ? likeness({ vector: vector(a) }, { vector: vector(b) }, 1) : null; p.quality = quality(an, steady);
  p.id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(p.vector))))].slice(0, 8).map((v) => v.toString(16).padStart(2, '0')).join('');
  p.read_this = 'A print of one recording. Compared with another print it says how alike two measurements are, never who is speaking.';
  return p;
}
