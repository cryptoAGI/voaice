// SPDX-License-Identifier: MIT
// Copyright (c) 2026 cryptoAGI. voaicey: the work, off the page's own thread. Part of github.com/cryptoAGI/voaice (web/studio).
/* voaicey-worker.js: one of the machine's threads. It makes a voice, or measures a candidate, and hands the result back.
 * The page stays free to draw while this runs; with several of these, candidates are made side by side. */
import * as V from './voaice-measure.js';
import * as Sh from './voaice-shape.js';
import * as Bd from './voaice-board.js';
import * as An from './voaice-analyse.js';
import * as Pr from './voaice-print.js';
const house = async (x, sr) => V.measure(V.toInt16(An.resample(x, sr, 22050)), 22050, {});
export const JOBS = {
  /** the departure as it was loaded: analysed, hinted, measured the house's way */
  async source({ x, sr }) { const an = An.analyse(x, sr); return { an, hints: An.hints(x, sr), house: (await house(x, sr)).measured, print: (await V.measure(V.toInt16(x), sr, {})).vprint, fp: await Pr.print(x, sr, an), pic: Pr.picture(x, sr) }; },
  /** the new voice: shaped, mixed, analysed, measured */
  async render({ x, sr, shape, seed, board }) { const y = Sh.shape(x, sr, shape, seed), o = Bd.strip(y, sr, board); const an = An.analyse(o.sound, sr); return { sound: o.sound, took: o.took, an, hints: An.hints(o.sound, sr), house: await house(o.sound, sr), print: (await V.measure(V.toInt16(o.sound), sr, {})).vprint, fp: await Pr.print(o.sound, sr, an), pic: Pr.picture(o.sound, sr) }; },
  /** a line of the guide, said through a shape and the board: the sound alone, nothing measured */
  async speak({ x, sr, shape, seed, board }) { return { sound: Bd.strip(Sh.shape(x, sr, shape, seed), sr, board).sound }; },
  /** the picture of a print at another fineness, for a window that shows it large */
  async picture({ x, sr, cols, bands }) { return { pic: Pr.picture(x, sr, cols, bands) }; },
  /** one candidate of an autonomous run: the measures the brief is marked on */
  async candidate({ x, sr, shape, seed }) { const y = Sh.shape(x, sr, shape, seed), m = (await house(y, sr)).measured; if (!m.f0 || !m.f0.median) return null; return { f0: m.f0.median, centroid: m.metrics.spectralCentroid, live: (m.f0.p90 - m.f0.p10) / m.f0.median, hnr: An.analyse(y, sr).texture.hnr_db }; },
};
if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') self.onmessage = async (e) => { const { id, job, args } = e.data;
  try { const out = await JOBS[job](args); self.postMessage({ id, out }, out && out.sound ? [out.sound.buffer] : []); } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); } };
