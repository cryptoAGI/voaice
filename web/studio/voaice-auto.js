// SPDX-License-Identifier: MIT
// Copyright (c) 2026 cryptoAGI. voaicey: autonomous mode. Part of github.com/cryptoAGI/voaice (web/studio).
/* voaice-auto.js: an agent chooses its own voice.
 *
 * The house's rule (BUILDER.md): decide what "good" means first, then let measurement choose. A brief names the terms
 * and their weights before anything is heard. Candidates are drawn from the seed, each is rendered and measured, and
 * the best score wins. A model may be asked to choose instead: it is sent the table of numbers, never the sound, and
 * only at an address on this machine. Whatever chose, the brief, every candidate and the choice are kept. */
const cl = (x) => Math.max(0, Math.min(1, x)), r3 = (x) => Math.round(x * 1000) / 1000;
/** what "good" means, said first. band: full marks inside lo..hi, falling to none over `falloff` of the edge. ramp: full marks at `full`. */
export const BRIEFS = {
  distinct: { say: 'unlike every voice the house already has, and still clear', terms: { uniqueness: { weight: 0.45, full: 2.5 }, clarity: { weight: 0.25, full: 14 }, liveliness: { weight: 0.15, lo: 0.22, hi: 0.5, falloff: 0.5 }, restraint: { weight: 0.15 } } },
  clear: { say: 'clear and steady: an exact, unhurried voice', terms: { clarity: { weight: 0.4, full: 16 }, uniqueness: { weight: 0.25, full: 2 }, liveliness: { weight: 0.15, lo: 0.2, hi: 0.4, falloff: 0.5 }, restraint: { weight: 0.2 } } },
  warm: { say: 'warm and near: more body than edge', terms: { presence: { weight: 0.3, lo: 1700, hi: 2500, falloff: 0.25 }, clarity: { weight: 0.25, full: 14 }, uniqueness: { weight: 0.25, full: 2 }, liveliness: { weight: 0.1, lo: 0.25, hi: 0.5, falloff: 0.5 }, restraint: { weight: 0.1 } } },
  bright: { say: 'bright and forward: it carries', terms: { presence: { weight: 0.3, lo: 2700, hi: 3600, falloff: 0.25 }, clarity: { weight: 0.25, full: 14 }, uniqueness: { weight: 0.25, full: 2 }, liveliness: { weight: 0.1, lo: 0.25, hi: 0.55, falloff: 0.5 }, restraint: { weight: 0.1 } } },
  lively: { say: 'a voice that moves: wide in pitch, never flat', terms: { liveliness: { weight: 0.4, lo: 0.35, hi: 0.65, falloff: 0.4 }, uniqueness: { weight: 0.25, full: 2 }, clarity: { weight: 0.2, full: 12 }, restraint: { weight: 0.15 } } },
};
const band = (x, t) => (x == null ? 0 : x >= t.lo && x <= t.hi ? 1 : cl(1 - (x < t.lo ? (t.lo - x) / (t.lo * t.falloff) : (x - t.hi) / (t.hi * t.falloff))));
/** one candidate's marks. m: { f0, centroid, live, hnr }; nearest: distance to the nearest voice of the cast, in the house's units */
export function score(m, shape, nearest, terms) {
  const parts = {}; let total = 0;
  for (const [k, t] of Object.entries(terms)) {
    const v = k === 'uniqueness' ? cl(nearest / t.full) : k === 'clarity' ? cl((m.hnr || 0) / t.full) : k === 'liveliness' ? band(m.live, t) : k === 'presence' ? band(m.centroid, t) : k === 'pitch' ? band(m.f0, t)
      : k === 'restraint' ? cl(1 - (Math.abs(shape.pitch - 1) / 0.35 + shape.depth / 0.3 + shape.edge / 0.2 + shape.room / 0.15) / 4) : 0;
    parts[k] = r3(v); total += v * t.weight; }
  return { total: r3(total), parts };
}
/** n candidates from the seed, inside the range where the shaping stays a voice */
export function candidates(n, seed, departures, rng) {
  const r = rng(seed + ':auto'), step = (x, s) => Math.round(x / s) * s, out = [];
  for (let i = 0; i < n; i++) { let pitch = 0.8 + r() * 0.5; if (Math.abs(pitch - 1) < 0.06) pitch += pitch < 1 ? -0.07 : 0.07;
    out.push({ id: i + 1, departure: departures[Math.floor(r() * departures.length)], shape: { pitch: r3(step(pitch, 0.01)), pace: r3(step(0.94 + r() * 0.14, 0.01)), warmth: step(-3 + r() * 6, 0.5), presence: step(-3 + r() * 6, 0.5), depth: r3(step(r() < 0.5 ? 0 : r() * 0.12, 0.01)), edge: r3(step(r() < 0.5 ? 0 : r() * 0.08, 0.01)), room: r3(step(r() < 0.6 ? 0 : r() * 0.05, 0.01)), nuance: r3(step(0.2 + r() * 0.4, 0.05)) } }); }
  return out;
}
/** ask a model on this machine to choose. It is sent numbers, never sound. Ollama's chat API, which bankML serve also speaks. */
export async function askModel({ endpoint, model, who, brief, table, fetcher = fetch }) {
  const u = new URL(endpoint); if (!['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) throw new Error('a model is asked only at an address on this machine');
  const sys = 'You are choosing your own speaking voice. You are ' + who + '. You cannot hear: you are given measurements of candidate voices. Choose one. Answer with JSON only: {"choice": <id>, "why": "<one sentence>"}.';
  const user = JSON.stringify({ the_brief: brief.say, terms: brief.terms, candidates: table.map((c) => ({ id: c.id, departure: c.departure, shape: c.shape, measured: c.measured, nearest_voice: c.nearest, score: c.score.total })) });
  const res = await fetcher(new URL('/api/chat', u).href, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, stream: false, format: 'json', messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] }) });
  if (!res.ok) throw new Error('the model answered ' + res.status); const j = await res.json(), text = (j.message && j.message.content) || j.response || ''; let a; try { a = JSON.parse(text); } catch (e) { throw new Error('the model did not answer in JSON'); }
  const hit = table.find((c) => c.id === Number(a.choice)); if (!hit) throw new Error('the model chose a candidate that is not in the table'); return { choice: hit.id, why: String(a.why || '').slice(0, 300), model };
}
/** the whole run. make(candidate) gives its measurements { f0, centroid, live, hnr }; cast is [{ id, f0, centroid, live }] */
export async function run({ brief, n = 12, seed, departures, rng, make, cast, distance, onStep = () => {}, model = null, threads = 1 }) {
  const B = BRIEFS[brief], table = [], started = new Date().toISOString(), todo = candidates(n, seed, departures, rng); let at = 0;
  const one = async (c) => { const m = await make(c); let row; if (!m || !m.f0) row = { ...c, measured: null, nearest: null, score: { total: 0, parts: {} }, note: 'no pitch found' };
    else { let near = { d: Infinity, id: null }; for (const p of cast) { const d = distance(m, p); if (d < near.d) near = { d, id: p.id }; }
      row = { ...c, measured: { f0: r3(m.f0), centroid: Math.round(m.centroid), liveliness: r3(m.live), hnr: r3(m.hnr) }, nearest: { voice: near.id, distance: r3(near.d) }, score: score(m, c.shape, near.d, B.terms) }; }
    table.push(row); onStep(row, table); };
  // several at once when the machine has the threads for it; the candidates and the choice are the same either way
  await Promise.all(Array.from({ length: Math.max(1, Math.min(threads, todo.length)) }, async () => { while (at < todo.length) await one(todo[at++]); })); table.sort((a, b) => a.id - b.id);
  const byScore = [...table].sort((a, b) => b.score.total - a.score.total || a.id - b.id)[0]; let winner = byScore, by = 'measurement: the highest score under the brief', why = '';
  if (model) { try { const a = await askModel({ ...model, brief: B, table: table.filter((c) => c.measured) }); winner = table.find((c) => c.id === a.choice); by = 'the model ' + a.model + ', from the table of measurements'; why = a.why; } catch (e) { why = 'the model was asked and could not choose (' + e.message + '), so measurement chose'; } }
  return { format: 'voaicey.auto/1', brief, said: B.say, terms: B.terms, seed, started, candidates: table, winner: winner.id, chosen_by: by, why, highest_score: byScore.id };
}
