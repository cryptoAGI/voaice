// SPDX-License-Identifier: MIT
// Copyright (c) 2026 cryptoAGI. voaicey: the analysers. Part of github.com/cryptoAGI/voaice (web/studio).
/* voaice-analyse.js: what a voice measures as. Pure functions over floats in -1..1: no page, no network.
 *
 * Read this before quoting a number. Everything here is a measurement of a recording, and of nothing else. Jitter and
 * shimmer are taken frame to frame (40 ms frames every 10 ms): a clinical tool measures cycle by cycle and will give
 * other values. Formants are the peaks of a linear-prediction envelope. The forensic hints say where to listen;
 * none of them is a finding, and nothing here identifies a speaker. */
const r3 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000), dB = (x) => 20 * Math.log10(Math.max(x, 1e-9));
const pct = (sorted, p) => { if (!sorted.length) return null; const k = (sorted.length - 1) * p / 100, f = Math.floor(k), c = Math.min(f + 1, sorted.length - 1); return sorted[f] + (sorted[c] - sorted[f]) * (k - f); };
const sorted = (a) => Float64Array.from(a).sort(), mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
/** in-place radix-2 FFT */
export function fft(re, im) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
}
/** magnitude spectrum of one frame, Hann window */
export function spectrum(x, at, n) { const re = new Float64Array(n), im = new Float64Array(n); for (let i = 0; i < n; i++) re[i] = (x[at + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1))); fft(re, im); const m = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) m[i] = Math.hypot(re[i], im[i]) / (n / 4); return m; }
/** the track: every 10 ms, the level, and the pitch where the frame is voiced (autocorrelation, parabolic peak) */
export function track(x, sr, { lo = 60, hi = 400, floor = 0.01 } = {}) {
  const win = Math.floor(sr * 0.04), hop = Math.floor(sr * 0.01), l0 = Math.floor(sr / hi), l1 = Math.min(win - 2, Math.floor(sr / lo)), fr = new Float64Array(win), out = [];
  for (let i = 0; i + win <= x.length; i += hop) { let m = 0, e = 0; for (let k = 0; k < win; k++) m += x[i + k]; m /= win; for (let k = 0; k < win; k++) { fr[k] = x[i + k] - m; e += fr[k] * fr[k]; }
    const rms = Math.sqrt(e / win), row = { t: (i + win / 2) / sr, rms, f0: null, r: 0 }; out.push(row); if (rms < floor || e <= 0) continue;
    let best = -Infinity, lag = l0; const ac = new Float64Array(l1 + 2);
    for (let l = l0 - 1; l <= l1 + 1; l++) { let s = 0; for (let k = 0; k + l < win; k++) s += fr[k] * fr[k + l]; ac[l] = s * win / (win - l); if (l >= l0 && l <= l1 && ac[l] > best) { best = ac[l]; lag = l; } }
    for (let l = l0; l <= l1; l++) if (ac[l] >= 0.9 * best && ac[l] > ac[l - 1] && ac[l] >= ac[l + 1]) { lag = l; best = ac[l]; break; }   // the first strong peak: a perfectly even wave is as like itself two periods on
    const r = best / e; if (r < 0.45) continue; const a = ac[lag - 1], b = ac[lag], c = ac[lag + 1], d = a - 2 * b + c, off = d ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / d)) : 0; row.f0 = sr / (lag + off); row.r = Math.min(r, 0.9999); }
  return out;
}
/** formants: the first three peaks of a linear-prediction envelope, median over the voiced frames */
export function formants(x, sr, tr) {
  const step = Math.max(1, Math.round(sr / 11025)), fs = sr / step, n = Math.floor(fs * 0.025), order = 12, got = [[], [], []];
  for (const row of tr) { if (!row.f0) continue; const c = Math.floor(row.t * sr), fr = new Float64Array(n); let prev = 0;
    for (let k = 0; k < n; k++) { let v = 0; for (let j = 0; j < step; j++) v += x[c + (k - n / 2) * step + j] || 0; v /= step; fr[k] = (v - 0.97 * prev) * (0.54 - 0.46 * Math.cos(2 * Math.PI * k / (n - 1))); prev = v; }
    const R = new Float64Array(order + 1); for (let l = 0; l <= order; l++) for (let k = 0; k + l < n; k++) R[l] += fr[k] * fr[k + l]; if (R[0] <= 0) continue;
    const a = new Float64Array(order + 1); a[0] = 1; let err = R[0];
    for (let i = 1; i <= order; i++) { let acc = R[i]; for (let j = 1; j < i; j++) acc += a[j] * R[i - j]; const k = -acc / err, t = a.slice(); for (let j = 1; j < i; j++) a[j] = t[j] + k * t[i - j]; a[i] = k; err *= 1 - k * k; if (err <= 0) break; }
    const N = 256, env = new Float64Array(N); for (let b = 0; b < N; b++) { const w = Math.PI * b / N; let re = 0, im = 0; for (let j = 0; j <= order; j++) { re += a[j] * Math.cos(w * j); im -= a[j] * Math.sin(w * j); } env[b] = 1 / Math.max(Math.hypot(re, im), 1e-9); }
    const pk = []; for (let b = 2; b < N - 1 && pk.length < 3; b++) { const hz = b * fs / 2 / N; if (hz > 200 && env[b] > env[b - 1] && env[b] >= env[b + 1]) pk.push(hz); }
    pk.forEach((hz, i) => got[i].push(hz)); }
  return got.map((g) => (g.length > 4 ? Math.round(pct(sorted(g), 50)) : null));
}
/** the long-term average spectrum in third-octave bands, dB, 50 Hz upward */
export function ltas(x, sr, n = 2048) {
  const acc = new Float64Array(n / 2); let frames = 0; for (let i = 0; i + n <= x.length; i += n / 2) { const m = spectrum(x, i, n); for (let k = 0; k < m.length; k++) acc[k] += m[k] * m[k]; frames++; }
  const bands = []; for (let f = 50; f < Math.min(sr / 2, 16000); f *= Math.pow(2, 1 / 3)) { const a = Math.max(1, Math.floor(f / Math.pow(2, 1 / 6) * n / sr)), b = Math.min(n / 2 - 1, Math.ceil(f * Math.pow(2, 1 / 6) * n / sr)); let s = 0; for (let k = a; k <= b; k++) s += acc[k]; bands.push({ hz: Math.round(f), db: r3(10 * Math.log10(Math.max(s / Math.max(frames, 1), 1e-18))) }); }
  return { bands, power: acc, frames, n };
}
/** everything at once */
export function analyse(x, sr) {
  const tr = track(x, sr), v = tr.filter((r) => r.f0), f0s = sorted(v.map((r) => r.f0)), med = pct(f0s, 50), lv = sorted(tr.map((r) => dB(r.rms))), L = ltas(x, sr);
  let peak = 0, sum = 0, dc = 0, clip = 0, run = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; sum += x[i] * x[i]; dc += x[i]; if (a >= 0.999) { run++; if (run === 3) clip++; } else run = 0; }
  const pairs = []; for (let i = 1; i < tr.length; i++) if (tr[i].f0 && tr[i - 1].f0 && Math.abs(Math.log2(tr[i].f0 / tr[i - 1].f0)) < 0.2) pairs.push([tr[i - 1], tr[i]]);
  const jit = pairs.length > 5 ? mean(pairs.map(([a, b]) => Math.abs(1 / a.f0 - 1 / b.f0))) / mean(v.map((r) => 1 / r.f0)) * 100 : null, shim = pairs.length > 5 ? mean(pairs.map(([a, b]) => Math.abs(a.rms - b.rms))) / mean(v.map((r) => r.rms)) * 100 : null;
  const hnr = v.length ? mean(v.map((r) => 10 * Math.log10(r.r / (1 - r.r)))) : null, P = L.power, hz = (k) => k * sr / L.n; let tot = 0, cen = 0, lg = 0, cnt = 0; for (let k = 1; k < P.length; k++) { const mg = Math.sqrt(P[k]); tot += mg; cen += mg * hz(k); if (hz(k) > 80 && hz(k) < 8000) { lg += Math.log(Math.max(P[k], 1e-30)); cnt++; } }
  let cum = 0, roll = null, flatA = 0; for (let k = 1; k < P.length; k++) { cum += Math.sqrt(P[k]); if (roll === null && cum >= 0.85 * tot) roll = hz(k); if (hz(k) > 80 && hz(k) < 8000) flatA += P[k]; }
  const bs = L.bands.filter((b) => b.hz >= 200 && b.hz <= 5000), mx = mean(bs.map((b) => Math.log2(b.hz))), my = mean(bs.map((b) => b.db)), tilt = bs.reduce((s, b) => s + (Math.log2(b.hz) - mx) * (b.db - my), 0) / bs.reduce((s, b) => s + (Math.log2(b.hz) - mx) ** 2, 0);
  const env = tr.map((r) => r.rms), sm = env.map((_, i) => mean(env.slice(Math.max(0, i - 4), i + 5))), th = (pct(sorted(sm), 90) || 0) * 0.35; let syl = 0; for (let i = 2; i < sm.length - 2; i++) if (sm[i] > th && sm[i] > sm[i - 1] && sm[i] >= sm[i + 1] && sm[i] > sm[i - 2] && sm[i] >= sm[i + 2]) { syl++; i += 6; }
  const goertzel = (f) => { const w = 2 * Math.PI * f / sr, c = 2 * Math.cos(w); let s1 = 0, s2 = 0; const n = Math.min(x.length, sr * 20); for (let i = 0; i < n; i++) { const s0 = x[i] + c * s1 - s2; s2 = s1; s1 = s0; } return Math.sqrt(Math.max(s1 * s1 + s2 * s2 - c * s1 * s2, 0)) / (n / 2); }, hum = (f) => r3(dB(goertzel(f)) - dB((goertzel(f * 0.8) + goertzel(f * 1.25)) / 2));
  const seconds = x.length / sr, noise = pct(lv, 10), loud = pct(lv, 90);
  return { seconds: r3(seconds), sampleRate: sr,
    pitch: { median_hz: r3(med), p10_hz: r3(pct(f0s, 10)), p90_hz: r3(pct(f0s, 90)), liveliness: med ? r3((pct(f0s, 90) - pct(f0s, 10)) / med) : null, voiced_pct: r3(100 * v.length / Math.max(tr.length, 1)), semitone_range: med ? r3(12 * Math.log2(pct(f0s, 90) / pct(f0s, 10))) : null },
    texture: { jitter_pct: r3(jit), shimmer_pct: r3(shim), hnr_db: r3(hnr), flatness: cnt ? r3(Math.exp(lg / cnt) / (flatA / cnt)) : null, note: 'jitter and shimmer are frame to frame, not cycle by cycle. A perfectly steady tone still reads up to 0.4% jitter here: that is this method\'s floor' },
    spectrum: { centroid_hz: r3(tot ? cen / tot : null), rolloff85_hz: r3(roll), tilt_db_per_octave: r3(tilt), formants_hz: formants(x, sr, tr) },
    level: { peak_dbfs: r3(dB(peak)), rms_dbfs: r3(dB(Math.sqrt(sum / Math.max(x.length, 1)))), crest_db: r3(dB(peak) - dB(Math.sqrt(sum / Math.max(x.length, 1)))), noise_floor_dbfs: r3(noise), dynamic_range_db: r3(loud - noise), dc_offset: r3(dc / Math.max(x.length, 1)), clipped_runs: clip, silence_pct: r3(100 * tr.filter((r) => r.rms < 0.01).length / Math.max(tr.length, 1)) },
    pace: { peaks_per_second: r3(syl / Math.max(seconds, 1e-9)), note: 'syllable-like peaks of loudness, not counted words' },
    hum: { at_50_hz_db: hum(50), at_60_hz_db: hum(60), note: 'how far mains hum stands above its neighbours; above 12 dB is worth a listen' },
    ltas: L.bands, track: tr.map((r) => [r3(r.t), r.f0 ? r3(r.f0) : null, r3(dB(r.rms))]) };
}
/** where to listen: sudden changes that a cut, a join or a dropout can leave. Hints, never findings. */
export function hints(x, sr) {
  const n = 1024, out = []; let prev = null; const flux = [];
  for (let i = 0; i + n <= x.length; i += n / 2) { const m = spectrum(x, i, n); let e = 0; for (let k = 0; k < m.length; k++) e += m[k]; if (prev && e > 1e-4) { let d = 0; for (let k = 0; k < m.length; k++) d += Math.abs(m[k] / e - prev.m[k] / prev.e); flux.push({ t: i / sr, d }); } prev = e > 1e-4 ? { m, e } : null; }
  const ds = sorted(flux.map((f) => f.d)), med = pct(ds, 50) || 0, mad = pct(sorted(flux.map((f) => Math.abs(f.d - med))), 50) || 1e-9;
  for (const f of flux) if ((f.d - med) / (1.4826 * mad) > 9) out.push({ t: r3(f.t), kind: 'the spectrum changes abruptly', strength: r3((f.d - med) / (1.4826 * mad)) });
  let zero = 0; for (let i = 0; i < x.length; i++) { if (x[i] === 0) { zero++; continue; } if (zero > sr * 0.02 && i > zero) out.push({ t: r3((i - zero) / sr), kind: 'digital silence, ' + Math.round(1000 * zero / sr) + ' ms', strength: r3(zero / sr) }); zero = 0; }
  for (let i = 2; i < x.length; i++) { const j = Math.abs(x[i] - x[i - 1]); if (j > 0.5 && j > 8 * Math.abs(x[i - 1] - x[i - 2]) + 0.2) out.push({ t: r3(i / sr), kind: 'a jump between two samples', strength: r3(j) }); }
  return out.sort((a, b) => a.t - b.t).slice(0, 60);
}
/** to another sample rate, through a windowed-sinc low-pass: the house measures its voices at 22,050 Hz, and a voice
 *  measured at another rate reads brighter than it is */
export function resample(x, sr, to = 22050) {
  if (sr === to) return Float64Array.from(x); const ratio = sr / to, n = Math.round(x.length * to / sr), out = new Float64Array(n), cut = Math.min(1, to / sr), half = 16;
  for (let i = 0; i < n; i++) { const c = i * ratio, c0 = Math.floor(c); let acc = 0, wsum = 0; for (let k = c0 - half + 1; k <= c0 + half; k++) { if (k < 0 || k >= x.length) continue; const t = (k - c) * cut, sinc = Math.abs(t) < 1e-9 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t), w = 0.5 + 0.5 * Math.cos(Math.PI * (k - c) / half), g = sinc * w; acc += x[k] * g; wsum += g; } out[i] = wsum ? acc / wsum : 0; }
  return out;
}
/** the house's distance between voices: log pitch, log centroid, liveliness, each in units of 0.15 (tools/shape_voice.py) */
export function distance(a, b, scale = 0.15) { return Math.sqrt(((Math.log(a.f0) - Math.log(b.f0)) / scale) ** 2 + ((Math.log(a.centroid) - Math.log(b.centroid)) / scale) ** 2 + ((a.live - b.live) / scale) ** 2); }
export const point = (an) => (an.pitch.median_hz && an.spectrum.centroid_hz ? { f0: an.pitch.median_hz, centroid: an.spectrum.centroid_hz, live: an.pitch.liveliness || 0 } : null);
/** two recordings side by side. A small distance says the measurements are alike; it does not say the speaker is the same. */
export function compare(a, b) {
  const pa = point(a), pb = point(b), n = Math.min(a.ltas.length, b.ltas.length), ld = n ? Math.sqrt(mean(Array.from({ length: n }, (_, i) => (a.ltas[i].db - mean(a.ltas.map((q) => q.db)) - b.ltas[i].db + mean(b.ltas.map((q) => q.db))) ** 2))) : null;
  return { distance: pa && pb ? r3(distance(pa, pb)) : null, pitch_semitones: pa && pb ? r3(12 * Math.log2(pb.f0 / pa.f0)) : null, centroid_ratio: pa && pb ? r3(pb.centroid / pa.centroid) : null, ltas_shape_rms_db: r3(ld), formant_shift: a.spectrum.formants_hz.map((f, i) => (f && b.spectrum.formants_hz[i] ? r3(b.spectrum.formants_hz[i] / f) : null)),
    note: 'alike or unlike as measurements. This is not speaker identification.' };
}
