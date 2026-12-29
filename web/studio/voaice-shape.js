// SPDX-License-Identifier: MIT
// Copyright (c) 2026 cryptoAGI. voaicey: the shape. Part of github.com/cryptoAGI/voaice (web/studio).
/* voaice-shape.js: a new voice from a point of departure.
 *
 * NEURAL's voice belongs to NEURAL, JAIMLA's to JAIMLA, SAVANTE's to Savante. Another agent is not given one of them:
 * it is given a voice of its own that departs from NEURAL or JAIMLA. The shaping here is the first step the house
 * uses (github.com/cryptoAGI/voaice tools/shape_voice.py, pitch_shift): resample by 1/pitch, then waveform-similarity
 * overlap-add back to the first length, so the pitch moves and the duration stays. The formants move with the pitch:
 * a different speaker, not a squeezed one, at small factors. Nothing leaves the device. */
/** time-stretch by rate (>1 = longer), pitch kept */
export function wsola(x, rate, frame = 1024, hop = 256, tol = 256) {
  const win = Float64Array.from({ length: frame }, (_, n) => 0.5 - 0.5 * Math.cos(2 * Math.PI * n / (frame - 1))), outLen = Math.floor(x.length * rate) + frame, y = new Float64Array(outLen), ws = new Float64Array(outLen);
  let posOut = 0, prev = -1;
  for (;;) {
    const posIn = Math.floor(posOut / rate); if (posIn + frame + tol >= x.length) break; let best = posIn;
    if (prev >= 0) {   // the piece most like the natural continuation of the last one
      const lo = Math.max(0, posIn - tol), hi = Math.min(x.length - frame, posIn + tol), ref = prev + hop; if (ref + frame > x.length) break; let top = -Infinity;
      for (let c = lo; c <= hi; c += 16) { let dot = 0; for (let n = 0; n < frame; n += 2) dot += x[c + n] * x[ref + n]; if (dot > top) { top = dot; best = c; } }
    }
    for (let n = 0; n < frame; n++) { y[posOut + n] += x[best + n] * win[n]; ws[posOut + n] += win[n]; }
    prev = best; posOut += hop;
  }
  const out = new Float64Array(Math.floor(x.length * rate)); for (let i = 0; i < out.length; i++) out[i] = y[i] / Math.max(ws[i], 1e-6); return out;
}
/** raise (factor > 1) or lower the pitch, duration kept. x: floats in -1..1 */
export function pitchShift(x, factor, sampleRate = 22050) {
  if (!(factor > 0) || Math.abs(factor - 1) < 1e-6) return Float64Array.from(x);
  const k = Math.max(1, Math.round(sampleRate / 22050)), n = Math.round(x.length / factor), r = new Float64Array(n);
  for (let i = 0; i < n; i++) { const t = n > 1 ? i * (x.length - 1) / (n - 1) : 0, a = Math.floor(t), b = Math.min(x.length - 1, a + 1); r[i] = x[a] + (x[b] - x[a]) * (t - a); }
  const y = wsola(r, x.length / n, 1024 * k, 256 * k, 256 * k), out = new Float64Array(x.length); out.set(y.subarray(0, Math.min(y.length, x.length))); return out;
}

/* ---------- the rest of the shape: every step small, every number the holder's to move ---------- */
const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; };
/** a small seeded generator: the same seed gives the same voice on every device */
export function rng(seed) { let a = hash(seed) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function biquad(x, sr, kind, f, q, db = 0) {   // RBJ filters, the same family the house's builder uses
  const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q), A = Math.pow(10, db / 40); let b0, b1, b2, a0, a1, a2;
  if (kind === 'peak') { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
  else if (kind === 'low') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y;
}
/** a slow, slight wander of the frequency: three slow waves from the seed, never more than 2% at nuance 1 */
export function drift(x, sr, nuance, seed) {
  if (!(nuance > 0)) return Float64Array.from(x); const r = rng(seed + ':drift'), w = [0, 1, 2].map(() => ({ f: 0.25 + r() * 1.35, p: r() * 2 * Math.PI })), out = new Float64Array(x.length); let pos = 0;
  for (let i = 0; i < out.length; i++) { const t = i / sr, d = (Math.sin(2 * Math.PI * w[0].f * t + w[0].p) + Math.sin(2 * Math.PI * w[1].f * t + w[1].p) + Math.sin(2 * Math.PI * w[2].f * t + w[2].p)) / 3;
    const a = Math.floor(pos), b = a + 1; out[i] = a >= x.length ? 0 : x[a] + ((b < x.length ? x[b] : 0) - x[a]) * (pos - a); pos += 1 + 0.02 * nuance * d; }
  return out;
}
/** the whole shape, in the house's order: drift, pitch, pace, depth (an octave below, felt), edge, room, tone, level */
export function shape(x, sr, s, seed = '1') {
  const peak = (a) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i])); return m; }, p0 = peak(x) || 1;
  let y = pitchShift(drift(x, sr, s.nuance, seed), s.pitch, sr); const k = Math.max(1, Math.round(sr / 22050));
  if (Math.abs(s.pace - 1) > 1e-6) y = wsola(y, 1 / s.pace, 1024 * k, 256 * k, 256 * k);
  if (s.depth > 0) { const low = biquad(pitchShift(y, 0.5, sr), sr, 'low', 900, 0.707); for (let i = 0; i < y.length; i++) y[i] += s.depth * low[i]; }
  if (s.edge > 0) { const band = biquad(biquad(y, sr, 'high', 2500, 0.707), sr, 'low', 6000, 0.707), h = biquad(band.map((v) => Math.tanh(v * 4)), sr, 'high', 2500, 0.707); for (let i = 0; i < y.length; i++) y[i] += s.edge * h[i]; }
  if (s.room > 0) { const r = rng(seed + ':room'), taps = Array.from({ length: 24 }, () => { const t = 0.015 + r() * 0.285; return { d: Math.round(t * sr), g: Math.exp(-t / 0.11) * (r() < 0.5 ? -1 : 1) }; }), norm = taps.reduce((a, t) => a + Math.abs(t.g), 0), dry = y, wet = new Float64Array(y.length);
    for (const t of taps) for (let i = t.d; i < dry.length; i++) wet[i] += t.g / norm * dry[i - t.d]; y = dry.map((v, i) => v + s.room * 4 * wet[i]); }   // many small reflections: a room, never an echo
  if (s.warmth) y = biquad(y, sr, 'peak', 180, 1.0, s.warmth); if (s.presence) y = biquad(y, sr, 'peak', 2800, 1.1, s.presence);
  const g = p0 / (peak(y) || 1); for (let i = 0; i < y.length; i++) y[i] *= g; return y;
}

/* ---------- the eight numbers of a shape, and the ones a name gives when nobody has moved them ---------- */
export const SLIDERS = [
  { id: 'pitch', label: 'Pitch', min: 0.75, max: 1.35, step: 0.01, unit: 'times', help: 'Above 1 is higher, below is lower. The formants move with it: another speaker, not a squeezed one.' },
  { id: 'pace', label: 'Pace', min: 0.85, max: 1.2, step: 0.01, unit: 'times', help: 'Above 1 is quicker. The pitch does not move.' },
  { id: 'warmth', label: 'Warmth', min: -6, max: 6, step: 0.5, unit: 'dB at 180 Hz', help: 'The body of the voice.' },
  { id: 'presence', label: 'Presence', min: -6, max: 6, step: 0.5, unit: 'dB at 2,800 Hz', help: 'How forward the voice sits.' },
  { id: 'depth', label: 'Depth', min: 0, max: 0.3, step: 0.01, unit: 'of an octave below', help: 'A layer an octave down, low-passed so it is felt rather than heard.' },
  { id: 'edge', label: 'Edge', min: 0, max: 0.2, step: 0.01, unit: 'of added harmonics', help: 'A little brightness above 2,500 Hz.' },
  { id: 'room', label: 'Room', min: 0, max: 0.15, step: 0.01, unit: 'of a small room', help: 'Many small reflections. A room, never an echo.' },
  { id: 'nuance', label: 'Nuance', min: 0, max: 1, step: 0.05, unit: 'of a 2% wander', help: 'A slow, slight wander of the frequency, taken from the seed: the voice is not a flat machine line.' }];
/* A name leans a voice. Two readings, both of the word and never of who might carry it: the words the name holds
 * (Butch, Pixie, Velvet), and the sounds it is made of. Round back vowels read as big and low, thin front vowels as
 * small and bright: the size-sound symbolism found across many languages. A name's gender, origin or people are not
 * read and must not be: this is a lean, shown to the holder, who can switch it off or move any slider. */
export const WORDS = [
  ['heavy', 'heavy and low', { pitch: -0.16, pace: -0.03, warmth: 2, depth: 0.08 }, 'butch tank bear rock stone brick bull iron steel hammer thor titan giant boss king duke baron bruno brutus hulk gruff grim bass deep thunder boulder moose diesel spike rex ox'],
  ['light', 'light and high', { pitch: 0.16, pace: 0.03, presence: 1.5 }, 'pixie fairy fay twinkle sparkle bubble tinker mini tiny bitsy kitty bunny birdie lark wren daisy dot pip chip squeak belle glimmer star'],
  ['warm', 'warm and soft', { warmth: 2.5, presence: -1, pace: -0.02 }, 'honey velvet mellow hazel amber cocoa mama papa nana teddy cozy cosy sunny summer autumn olive rose'],
  ['bright', 'bright and sharp', { presence: 2.5, warmth: -1, edge: 0.04 }, 'zap zip spark blaze flash razor blade pixel neon laser zest crisp ice frost crystal glass chrome quartz'],
  ['calm', 'slow and calm', { pace: -0.06, nuance: -0.1, pitch: -0.03 }, 'sage monk zen calm still drift mist moss willow sloth elder'],
  ['quick', 'quick', { pace: 0.07, nuance: 0.1, pitch: 0.03 }, 'dash jet rush blitz turbo rapid swift flick quick sonic bolt'],
  ['rough', 'rough', { edge: 0.1, warmth: 1, pitch: -0.05 }, 'gravel grit rust rasp growl snarl crank crow raven wolf grizzly smoke ash'],
  ['far', 'far off, in a large room', { room: 0.04, pace: -0.02 }, 'echo cave hall cathedral void cosmos space ghost phantom oracle'],
  ['lively', 'lively', { nuance: 0.2, pitch: 0.04 }, 'jolly joy happy giggle jazz disco fizz pop jester zany'],
  ['steady', 'steady and even', { nuance: -0.25 }, 'robot bot unit mono drone clerk judge stoic']].map(([id, as, d, w]) => ({ id, as, d, words: w.split(' ') }));
const ZERO = () => ({ pitch: 0, pace: 0, warmth: 0, presence: 0, depth: 0, edge: 0, room: 0, nuance: 0 });
/** what a name suggests: { reads: [{ from, as }], d: how far each slider leans }. Nothing is read from an empty name. */
export function leaning(name) {
  const d = ZERO(), reads = [], tokens = String(name || '').toLowerCase().split(/[^a-z]+/).filter(Boolean), add = (x) => { for (const k of Object.keys(x)) d[k] += x[k]; };
  for (const t of tokens) for (const w of WORDS) { const hit = w.words.find((x) => t === x || (x.length >= 3 && [x + 'y', x + 'ie', x + 'ey', x + 's', x + 'er', x + 'o', x + x.slice(-1) + 'y', x + x.slice(-1) + 'ie', x + x.slice(-1) + 'er'].includes(t))); if (hit && !reads.some((r) => r.kind === w.id)) { reads.push({ from: t, as: w.as, kind: w.id }); add(w.d); } }
  const letters = tokens.join(''), count = (set) => [...letters].filter((c) => set.includes(c)).length, front = count('iey'), back = count('oua'), hard = count('ktpxzscq'), soft = count('mlnbwrv'), tilt = front + back ? (front - back) / (front + back) : 0, bite = hard + soft ? (hard - soft) / (hard + soft) : 0;
  if (letters.length >= 2 && (Math.abs(tilt) >= 0.2 || Math.abs(bite) >= 0.34)) { const say = [Math.abs(tilt) >= 0.2 ? (tilt > 0 ? 'thin, a little higher' : 'round, a little lower') : null, Math.abs(bite) >= 0.34 ? (bite > 0 ? 'crisp' : 'smooth') : null].filter(Boolean).join(' and ');
    reads.push({ from: 'its sounds', as: say, kind: 'sound' }); if (Math.abs(tilt) >= 0.2) add({ pitch: 0.05 * tilt, presence: tilt }); if (Math.abs(bite) >= 0.34) add(bite > 0 ? { presence: 0.5 * bite, edge: 0.02 * bite } : { warmth: -bite }); }
  return { reads: reads.map(({ from, as }) => ({ from, as })), d };
}
/** the shape a name and a seed give: leaned by the name, slight in the rest, the same on every device, and at least 6%
 *  from the departure and 5% from every voice in castHz. lean = false leaves the name unread. */
export function ownShape(label, seed, baseHz, castHz = [], lean = true) {
  const r = rng(label + ':' + seed), half = (x) => Math.round(x * 2) / 2, cent = (x) => Math.round(x * 100) / 100, free = [], L = lean ? leaning(label).d : ZERO(), keep = (id, v) => { const f = SLIDERS.find((x) => x.id === id); return Math.min(f.max, Math.max(f.min, v)); };
  for (let c = 80; c <= 130; c++) { const p = c / 100, hz = baseHz * p; if (Math.abs(p - 1) >= 0.06 && castHz.every((x) => Math.abs(hz - x) / x >= 0.05)) free.push(p); }
  const pick = r(), side = free.filter((p) => (p - 1) * L.pitch > 0), near = Math.abs(L.pitch) >= 0.02 ? [...(side.length ? side : free)].sort((a, b) => Math.abs(a - 1 - L.pitch) - Math.abs(b - 1 - L.pitch) || a - b).slice(0, 2) : free;   // a name that leans the pitch takes one of the two free places nearest to where it leans, on the side it leans to
  return { pitch: near.length ? near[Math.floor(pick * near.length)] : keep('pitch', cent(1.12 + L.pitch)), pace: keep('pace', cent(0.96 + r() * 0.08 + L.pace)), warmth: keep('warmth', half(-1.5 + r() * 3 + L.warmth)), presence: keep('presence', half(-1.5 + r() * 3 + L.presence)),
    depth: keep('depth', cent(L.depth)), edge: keep('edge', cent(L.edge)), room: keep('room', cent(L.room)), nuance: keep('nuance', Math.round((0.3 + r() * 0.2 + L.nuance) * 20) / 20) };
}
/** a number someone wrote, held to its slider's range and step; null when it is not a number */
export function held(id, wish) { const f = SLIDERS.find((x) => x.id === id), w = String(wish == null ? '' : wish).trim().replace(',', '.'), n = Number(w); if (!f || w === '' || w === 'auto' || !Number.isFinite(n)) return null; return Math.round(Math.round(Math.min(f.max, Math.max(f.min, n)) / f.step) * f.step * 1000) / 1000; }
