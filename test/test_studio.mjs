// SPDX-License-Identifier: MIT
// voaicey: the analysers, the board and autonomous mode on known sounds.   node test/test_studio.mjs
import { readFileSync } from 'node:fs';
const P = new URL('../web/studio/', import.meta.url).pathname; let bad = 0, n = 0; const ok = (what, yes, more = '') => { n++; if (!yes) bad++; console.log((yes ? 'ok   ' : 'BAD  ') + what + (yes || !more ? '' : '  ' + more)); }, J = JSON.stringify;
const V = await import(P + 'voaice-measure.js'), Sh = await import(P + 'voaice-shape.js'), Bd = await import(P + 'voaice-board.js'), An = await import(P + 'voaice-analyse.js'), Au = await import(P + 'voaice-auto.js'), cfg = JSON.parse(readFileSync(P + 'voaicey.config.json', 'utf8'));
const sr = 22050, voice = (hz, secs = 3, wob = 0) => Float64Array.from({ length: sr * secs }, (_, i) => { const t = i / sr, f = hz * (1 + wob * Math.sin(2 * Math.PI * 3 * t)), ph = 2 * Math.PI * (hz * t - (wob ? hz * wob / (2 * Math.PI * 3) * Math.cos(2 * Math.PI * 3 * t) : 0)); return (0.3 * Math.sin(ph) + 0.15 * Math.sin(2 * ph) + 0.08 * Math.sin(3 * ph)) * (f ? 1 : 1); });
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length), db = (x) => 20 * Math.log10(x), peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

/* the analysers */
{ const a = An.analyse(voice(150), sr), b = An.analyse(voice(150, 3, 0.08), sr);
  ok('a steady tone reads its pitch, jitter at the method\'s floor, and is clear', Math.abs(a.pitch.median_hz - 150) < 0.6 && a.texture.jitter_pct < 0.45 && a.texture.hnr_db > 25 && a.pitch.voiced_pct > 95, J(a.pitch) + J(a.texture));
  ok('a tone that moves reads as livelier', b.pitch.liveliness > a.pitch.liveliness + 0.05 && b.pitch.semitone_range > 1, J(b.pitch));
  ok('level, crest and clipping are told', Math.abs(a.level.peak_dbfs - db(peak(voice(150)))) < 0.05 && a.level.clipped_runs === 0 && An.analyse(voice(150).map((v) => Math.max(-0.2, Math.min(0.2, v * 3)) * 5), sr).level.clipped_runs > 10);
  const hum = voice(150).map((v, i) => v * 0.2 + 0.2 * Math.sin(2 * Math.PI * 50 * i / sr)); ok('mains hum at 50 Hz stands out, and not at 60', An.analyse(hum, sr).hum.at_50_hz_db > 12 && An.analyse(hum, sr).hum.at_60_hz_db < 6, J(An.analyse(hum, sr).hum));
  const cut = voice(150); for (let i = sr; i < sr + 1000; i++) cut[i] = 0; cut[2 * sr] = 0.9; cut[2 * sr + 1] = -0.9; const h = An.hints(cut, sr);
  ok('a hole of digital silence and a jump between samples are found, at the right times', h.some((x) => /digital silence/.test(x.kind) && Math.abs(x.t - 1) < 0.01) && h.some((x) => /jump/.test(x.kind) && Math.abs(x.t - 2) < 0.01), J(h.slice(0, 5)));
  ok('an untouched tone gives no hint', An.hints(voice(150), sr).length === 0);
  const buzz = Float64Array.from({ length: sr * 2 }, (_, i) => { let v = 0; for (let h = 1; h <= 40; h++) v += Math.sin(2 * Math.PI * 120 * h * i / sr) / h; return v * 0.1; }), vowel = Bd.biquad(Bd.biquad(buzz, sr, 'peak', 700, 5, 24), sr, 'peak', 1200, 5, 24), F = An.analyse(vowel, sr).spectrum.formants_hz; ok('two resonances put into a tone are found as its formants', Math.abs(F[0] - 700) < 120 && Math.abs(F[1] - 1200) < 150, J(F));
  const up = An.resample(Float64Array.from({ length: 48000 * 2 }, (_, i) => 0.4 * Math.sin(2 * Math.PI * 150 * i / 48000)), 48000); ok('to the house\'s rate: the pitch and the level stay', up.length === 44100 && Math.abs(An.analyse(up, 22050).pitch.median_hz - 150) < 0.6 && Math.abs(rms(up) - 0.4 / Math.SQRT2) < 0.005);
  const c = An.compare(An.analyse(voice(150), sr), An.analyse(voice(180), sr)); ok('two voices compared: three semitones apart, and the note says what it is not', Math.abs(c.pitch_semitones - 3.16) < 0.1 && c.distance > 1 && /not speaker identification/.test(c.note), J(c)); }

/* the board and the equaliser */
{ const x = voice(150), flat = Bd.strip(x, sr, Bd.FLAT()); ok('a flat board changes nothing', flat.sound.every((v, i) => v === x[i]) && Object.values(flat.took).every((v) => v === 0));
  const s = Bd.FLAT(); s.comp.on = true; s.comp.threshold_db = -30; s.comp.ratio = 4; const c = Bd.strip(x, sr, s); ok('the compressor takes off what its ratio says, and says how much', db(rms(c.sound)) < db(rms(x)) - 6 && c.took.comp > 8, J(c.took) + ' ' + (db(rms(c.sound)) - db(rms(x))).toFixed(1));
  const l = Bd.FLAT(); l.trim_db = 12; l.limit.on = true; l.limit.ceiling_db = -3; ok('nothing passes the limiter\'s ceiling', peak(Bd.strip(x, sr, l).sound) <= Math.pow(10, -3 / 20) + 1e-9);
  const g = Bd.FLAT(); g.gate.on = true; g.gate.threshold_db = -20; const quiet = x.map((v, i) => (i < sr ? v * 0.01 : v)), gs = Bd.strip(quiet, sr, g).sound; ok('the gate shuts on what is below it and leaves the rest', rms(gs.subarray(2000, sr - 2000)) < rms(quiet.subarray(2000, sr - 2000)) * 0.2 && Math.abs(rms(gs.subarray(2 * sr)) - rms(x.subarray(2 * sr))) < 0.002);
  const r = Bd.response('peak', 1000, 1, 6, sr, [100, 1000, 8000]); ok('a bell of 6 dB at 1 kHz is 6 dB there and nothing far away', Math.abs(r[1] - 6) < 0.05 && Math.abs(r[0]) < 0.3 && Math.abs(r[2]) < 0.3, J(r));
  const e = Bd.FLAT(); e.graphic.on = true; e.graphic.db[5] = -9; e.eq[2].on = true; e.eq[2].db = 4; const cv = Bd.curve(e, sr, [1000, 2800]); ok('the curve drawn is the sum of the bands that are on', Math.abs(cv[0] + 9) < 1.2 && cv[1] > 2.5, J([...cv]));
  const tone = Float64Array.from({ length: sr }, (_, i) => 0.3 * Math.sin(2 * Math.PI * 1000 * i / sr)); ok('and the sound follows the curve', Math.abs(db(rms(Bd.strip(tone, sr, e).sound.subarray(4000)) / rms(tone.subarray(4000))) - cv[0]) < 0.3);
  const d = Bd.FLAT(); d.deess.on = true; d.deess.threshold_db = -40; const ess = Float64Array.from({ length: sr }, (_, i) => 0.3 * Math.sin(2 * Math.PI * 8000 * i / sr) + 0.3 * Math.sin(2 * Math.PI * 200 * i / sr)), de = Bd.strip(ess, sr, d); ok('the de-esser takes from the top and says how much', de.took.deess > 3 && rms(Bd.biquad(de.sound, sr, 'high', 6500)) < rms(Bd.biquad(ess, sr, 'high', 6500)) * 0.8, J(de.took)); }

/* the cast is the voices this repository measured */
{ ok('the cast\'s points are the measured voices of voices/', cfg.cast.length >= 8 && cfg.cast.every((c) => c.f0 > 50 && c.centroid > 500 && c.live > 0 && JSON.parse(readFileSync(new URL('../voices/' + c.id + '.voaice', import.meta.url), 'utf8')).measured.f0.median === c.f0));
  ok('eight sliders, each inside its range at rest', Sh.SLIDERS.length === 8 && Object.entries(Sh.ownShape('a-name', '1', 97, cfg.cast.map((c) => c.f0))).every(([k, v]) => { const f = Sh.SLIDERS.find((x) => x.id === k); return v >= f.min && v <= f.max; })); }

/* autonomous mode */
{ const cast = cfg.cast, make = async (c) => ({ f0: 97 * c.shape.pitch, centroid: 2600 * (1 + c.shape.presence / 40), live: 0.25 + c.shape.nuance / 10, hnr: 14 - c.shape.room * 40 }), base = { brief: 'distinct', n: 10, seed: 'fay:1', departures: ['neural', 'jaimla'], rng: Sh.rng, make, cast, distance: An.distance };
  const steps = []; const a = await Au.run({ ...base, onStep: (c) => steps.push(c.id) }), b = await Au.run(base), c = await Au.run({ ...base, seed: 'fay:2' });
  ok('it says what good means first, tries every candidate, and takes the highest score', a.format === 'voaicey.auto/1' && a.candidates.length === 10 && steps.length === 10 && a.winner === [...a.candidates].sort((x, y) => y.score.total - x.score.total)[0].id && /measurement/.test(a.chosen_by) && Math.abs(Object.values(a.terms).reduce((s, t) => s + t.weight, 0) - 1) < 1e-9);
  ok('every brief\'s weights sum to one', Object.values(Au.BRIEFS).every((B) => Math.abs(Object.values(B.terms).reduce((s, t) => s + t.weight, 0) - 1) < 1e-9));
  ok('the same seed chooses the same voice, another seed tries others', J(a.candidates) === J(b.candidates) && a.winner === b.winner && J(a.candidates.map((x) => x.shape)) !== J(c.candidates.map((x) => x.shape)));
  ok('no candidate leaves the range where the shaping stays a voice, and none is the departure itself', a.candidates.every((x) => x.shape.pitch >= 0.73 && x.shape.pitch <= 1.37 && Math.abs(x.shape.pitch - 1) >= 0.06 && x.shape.depth <= 0.12 && x.shape.room <= 0.05));
  const near = a.candidates.find((x) => x.id === a.winner); ok('each candidate says which kept voice is nearest and how far', near.nearest.voice && near.nearest.distance > 0 && Object.keys(near.score.parts).length === 4);
  let sent = null; const fetcher = async (url, opt) => { sent = { url, body: JSON.parse(opt.body) }; return { ok: true, json: async () => ({ message: { content: J({ choice: 3, why: 'it sits where no other voice does' }) } }) }; };
  const m = await Au.run({ ...base, model: { endpoint: 'http://127.0.0.1:11434', model: 'test-model', who: 'Fay', fetcher } });
  ok('a model on this machine may choose: it is sent numbers and no sound, and its choice and reason are kept', m.winner === 3 && /the model test-model/.test(m.chosen_by) && /no other voice/.test(m.why) && sent.url === 'http://127.0.0.1:11434/api/chat' && sent.body.stream === false && !/pcm|wav|audio|base64/i.test(J(sent.body)) && JSON.parse(sent.body.messages[1].content).candidates.length === 10 && m.highest_score === a.winner);
  let asked = 0; const away = await Au.run({ ...base, model: { endpoint: 'https://example.com', model: 'x', who: 'Fay', fetcher: async () => { asked++; return { ok: true, json: async () => ({}) }; } } });
  ok('a model anywhere else is never asked, and measurement chooses', asked === 0 && away.winner === a.winner && /only at an address on this machine/.test(away.why), away.why);
  const wild = await Au.run({ ...base, model: { endpoint: 'http://localhost:1', model: 'x', who: 'Fay', fetcher: async () => ({ ok: true, json: async () => ({ message: { content: J({ choice: 99 }) } }) }) } }); ok('a model that names a candidate that is not there does not choose', wild.winner === a.winner && /not in the table/.test(wild.why)); }

console.log(bad ? bad + ' to look at' : n + ' of ' + n + ' ok'); process.exit(bad ? 1 : 0);
