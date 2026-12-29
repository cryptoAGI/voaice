// SPDX-License-Identifier: MIT
// Copyright (c) 2026 cryptoAGI. voaicey: the voaice/1 measures. A port of tools/voaice.py; first written for the AgenticPlace builder.
/* voaice-measure.js: measure a recorded voice on this device, the way voaice.py measure does.
 *
 * The same eight metrics, the same pitch track and the same print (dvscope/1: each metric as an 18-decimal whole number,
 * hashed) as github.com/cryptoAGI/voaice tools/voaice.py and vprint.py. The sound is first made 16-bit, as a .wav holds
 * it, and that .wav is what is measured, so the file you keep is the file the numbers came from. Measured again with
 * voaice.py, the numbers agree to the last few digits a different FFT leaves; the print is a fingerprint of this
 * measurement, not of a speaker, and a recording of a speech program identifies the program. Nothing leaves the device. */
export const FFT = 2048, HOP = 512, WINDOW = 'hann', FLOOR = 0.01, TOOL = 'voaice-measure.js voaice/1 (AgenticPlace builder)';
export const METRICS = ['rms', 'dominantFrequency', 'spectralCentroid', 'spectralRolloff', 'zeroCrossingRate', 'spectralBandwidth', 'spectralFlux', 'harmonicNoiseRatio'];

/** floats in -1..1 to 16-bit, as a .wav stores them, and back: what is measured is what the file holds */
export const toInt16 = (f) => Int16Array.from(f, (x) => Math.max(-32768, Math.min(32767, Math.round(x * 32768))));
export const fromInt16 = (i) => Float64Array.from(i, (x) => x / 32768);
/** a mono 16-bit .wav */
export function wav(int16, sampleRate) {
  const b = new ArrayBuffer(44 + int16.length * 2), v = new DataView(b), s = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, 36 + int16.length * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, int16.length * 2, true);
  for (let i = 0; i < int16.length; i++) v.setInt16(44 + 2 * i, int16[i], true); return new Uint8Array(b);
}
/** read one back: { pcm: Int16Array (mono, channels averaged), sampleRate } */
export function readWav(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let at = 12, ch = 1, sr = 0, bits = 16, data = null;
  while (at + 8 <= bytes.length) { const id = String.fromCharCode(...bytes.subarray(at, at + 4)), n = v.getUint32(at + 4, true); if (id === 'fmt ') { ch = v.getUint16(at + 10, true); sr = v.getUint32(at + 12, true); bits = v.getUint16(at + 22, true); } if (id === 'data') data = [at + 8, n]; at += 8 + n + (n & 1); }
  if (!data || bits !== 16) throw new Error('Only a 16-bit PCM .wav is read here.');
  const frames = Math.floor(data[1] / 2 / ch), pcm = new Int16Array(frames); for (let i = 0; i < frames; i++) { let s = 0; for (let c = 0; c < ch; c++) s += v.getInt16(data[0] + 2 * (i * ch + c), true); pcm[i] = Math.round(s / ch); }
  return { pcm, sampleRate: sr };
}

const rmsOf = (a, from, n) => { let s = 0; for (let i = from; i < from + n; i++) s += a[i] * a[i]; return Math.sqrt(s / n); };
/** in place, radix 2 */
function fft(re, im) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const ang = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const wr = Math.cos(ang * k), wi = Math.sin(ang * k), a = i + k, b = a + len / 2, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } }
}
/** the pitch of each voiced frame, by autocorrelation: 40 ms frames every 20 ms, 60 to 400 Hz, kept when r >= 0.45 */
export function f0Track(pcm, sr, lo = 60, hi = 400) {
  const win = Math.floor(sr * 0.04), step = Math.floor(sr * 0.02), loLag = Math.floor(sr / hi), hiLag = Math.floor(sr / lo), out = [], fr = new Float64Array(win);
  for (let i = 0; i < Math.max(0, pcm.length - win); i += step) {
    if (rmsOf(pcm, i, win) < FLOOR) continue; let mean = 0; for (let k = 0; k < win; k++) mean += pcm[i + k]; mean /= win; let a0 = 0; for (let k = 0; k < win; k++) { fr[k] = pcm[i + k] - mean; a0 += fr[k] * fr[k]; }
    if (a0 <= 0 || hiLag <= loLag) continue; let best = -Infinity, lag = loLag;
    for (let l = loLag; l < Math.min(hiLag, win); l++) { let s = 0; for (let k = 0; k + l < win; k++) s += fr[k] * fr[k + l]; if (s > best) { best = s; lag = l; } }
    if (best / a0 < 0.45) continue; out.push(sr / lag);
  }
  return out;
}
const r2 = (x) => Math.round(x * 100) / 100, pct = (s, p) => { const k = (s.length - 1) * p / 100, f = Math.floor(k), c = Math.min(f + 1, s.length - 1); return s[f] + (s[c] - s[f]) * (k - f); };
export function f0Summary(f0s) {
  if (!f0s.length) return { median: null, frames: 0 };
  const s = [...f0s].sort((a, b) => a - b), med = pct(s, 50), bad = f0s.filter((x) => x < med / 1.5 || x > med * 1.5).length;
  return { median: r2(med), p10: r2(pct(s, 10)), p90: r2(pct(s, 90)), rawMin: r2(s[0]), rawMax: r2(s.at(-1)), frames: f0s.length, octaveErrorFrames: bad, octaveErrorPct: Math.round(1000 * bad / f0s.length) / 10,
    method: 'autocorrelation, 40 ms frames at 20 ms hop, voiced only, r>=0.45', note: "median with p10-p90; raw min/max are kept but are dominated by octave errors and should not be quoted as the voice's range" };
}
/** the averaged magnitude spectrum of the frames above the silence floor, and those frames end to end */
export function spectra(pcm) {
  const w = Float64Array.from({ length: FFT }, (_, n) => 0.5 - 0.5 * Math.cos(2 * Math.PI * n / (FFT - 1))), mag = new Float64Array(FFT / 2 + 1), voiced = [], re = new Float64Array(FFT), im = new Float64Array(FFT); let frames = 0;
  for (let i = 0; i < Math.max(0, pcm.length - FFT); i += HOP) {
    if (rmsOf(pcm, i, FFT) < FLOOR) continue; for (let k = 0; k < FFT; k++) { re[k] = pcm[i + k] * w[k]; im[k] = 0; voiced.push(pcm[i + k]); }
    fft(re, im); for (let k = 0; k <= FFT / 2; k++) mag[k] += Math.hypot(re[k], im[k]); frames++;
  }
  if (!frames) throw new Error('Nothing in that recording is louder than silence.');
  for (let k = 0; k < mag.length; k++) mag[k] /= frames; return { mag, voiced, frames };
}
/** vprint.py measure(): the eight, from the samples and a magnitude spectrum */
export function metrics(time, freq, sr) {
  const n = freq.length, hz = (i) => (i * sr) / (2 * n); let sq = 0, zc = 0; for (let i = 0; i < time.length; i++) { sq += time[i] * time[i]; if (i && (time[i] >= 0) !== (time[i - 1] >= 0)) zc++; }
  let mi = 0, mv = -Infinity, num = 0, den = 0, mx = 0; for (let i = 0; i < n; i++) { const v = freq[i], m = Math.max(0, v); if (v > mv) { mv = v; mi = i; } num += hz(i) * m; den += m; if (m > mx) mx = m; }
  const cen = den > 0 ? num / den : 0, th = den * 0.85; let run = 0, roll = 0, found = false, bw = 0;
  for (let i = 0; i < n; i++) { const m = Math.max(0, freq[i]); run += m; if (!found && run >= th) { roll = hz(i); found = true; } const d = hz(i) - cen; bw += d * d * m; }
  return { rms: Math.sqrt(sq / (time.length || 1)), dominantFrequency: hz(mi), spectralCentroid: cen, spectralRolloff: roll, zeroCrossingRate: zc / (time.length || 1), spectralBandwidth: den > 0 ? Math.sqrt(bw / den) : 0, spectralFlux: 0, harmonicNoiseRatio: den / n > 0 ? mx / (den / n) : 0 };
}
const hexOf = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
/** vprint.py vprint(): dvscope/1 */
export async function vprint(values) {
  const p18 = {}; for (const k of METRICS) { const v = values[k], b = typeof v === 'number' && Number.isFinite(v) ? BigInt(Math.floor(v * 1e18)) : 0n, neg = b < 0n, a = neg ? -b : b; p18[k] = { wei: b.toString(), decimal: (neg ? '-' : '') + (a / 10n ** 18n).toString() + '.' + (a % 10n ** 18n).toString().padStart(18, '0') }; }
  const canon = JSON.stringify({ v: 'dvscope/1', precision: 18, metrics: p18 }), data = new TextEncoder().encode(canon), h = hexOf(await crypto.subtle.digest('SHA-256', data));
  return { hash: h, hash512: hexOf(await crypto.subtle.digest('SHA-512', data)), short: h.slice(0, 16), uint256: BigInt('0x' + h).toString(), version: 'dvscope/1', precision18: p18, canonical: canon };
}
/** from 16-bit samples to what a .voaice holds: { sampleRate, measured, vprint, provenance } */
export async function measure(int16, sampleRate, meta = {}) {
  const pcm = fromInt16(int16), { mag, voiced } = spectra(pcm), values = metrics(voiced, mag, sampleRate), print = await vprint(values);
  print.params = { fft: FFT, hop: HOP, window: WINDOW, sampleRate, framesAveraged: true, silenceFloorRms: FLOOR };
  return { sampleRate, measured: { seconds: Math.round(1000 * pcm.length / sampleRate) / 1000, f0: f0Summary(f0Track(pcm, sampleRate)), metrics: Object.fromEntries(METRICS.map((k) => [k, values[k]])) }, vprint: print,
    provenance: { text: meta.text || '', source: meta.source || '', measuredAt: meta.at || '', tool: TOOL, wav_sha256: meta.wav_sha256 || '', note: 'a fingerprint of this measurement. A recording of a speech program identifies the program, not the agent.' } };
}
/** an AudioBuffer, or anything with channels of floats, to mono 16-bit */
export function mono16(channels) { const n = channels[0].length, out = new Float64Array(n); for (const c of channels) for (let i = 0; i < n; i++) out[i] += c[i] / channels.length; return toInt16(out); }
