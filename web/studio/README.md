# voaicey: the voice studio

A new voice is derived from a point of departure, seen, measured and kept. One page, six small modules, no library,
no build step, no request once the page and a sample are loaded. No sound leaves the device.

```bash
node web/studio/server.js        # http://127.0.0.1:7878/   (this machine only)
node test/test_studio.mjs        # the analysers, the board and autonomous mode on known sounds
```

## What is on the desk

| | |
|---|---|
| **Point of departure** | a sample named in `voaicey.config.json`, any audio file, or the microphone (60 s are used) |
| **Scopes** | spectrometer (line or third-octave bars, peak hold, averaging, freeze, a cursor that reads Hz, note and dB, the equaliser's curve drawn over it), oscilloscope, spectrogram, peak and RMS meters, live pitch |
| **Shape** | eight numbers: pitch, pace, warmth, presence, depth, edge, room, nuance. Each starts from the name and a seed, slightly different for every voice, and all can be moved. `Roll again` takes another seed |
| **Board** | one channel strip in a desk's order: trim, high-pass, gate, equaliser, de-esser, compressor, fader, limiter, each with what it took off |
| **Equaliser** | four parametric bands (low shelf, two bells, high shelf) and ten graphic bands an octave apart |
| **Analysis** | A (the departure) beside B (the new voice): pitch, range, liveliness, jitter, shimmer, harmonics to noise, flatness, centroid, roll-off, tilt, formants, levels, noise floor, pace; pitch over time and the long-term spectrum drawn for both |
| **Forensics** | the file's own facts and sha256, clipping, DC offset, mains hum, places to listen (abrupt change, digital silence, a jump between samples), B against A, B against every kept voice, and a report to download |
| **Autonomous mode** | the voice's owner chooses for itself: see below |
| **Keep** | the voice as `.wav`, and its `.voaice`: measured, with the shape, the board, where it departed from, and the autonomous run if there was one |

## Whose voice

A voice belongs to its owner. NEURAL's is NEURAL's, JAIMLA's is JAIMLA's, SAVANTE's is Savante's. The studio does
not hand anyone a voice: it derives a new one from a point of departure, and the `.voaice` it writes says which
departure, whose it is, and what that departure stands on. Work from a voice you have the right to work from.

## Autonomous mode

`BUILDER.md` says it: decide what "good" means first, then let measurement choose. Switched on, the sliders are no
longer the person's. A brief is chosen (`distinct`, `clear`, `warm`, `bright`, `lively`): named terms with weights
that sum to one. Candidates are drawn from the seed, each is rendered and measured, and the highest score wins.
The process can be shown (every candidate, its measurements, the nearest kept voice, its score) or not (only the
result). Either way the brief, every candidate and the choice go into the `.voaice`.

A model may choose instead of the score. It must be at an address on this machine (`127.0.0.1`, `localhost`) and
speak the Ollama chat API, which `bankml serve` does. It is sent the table of measurements and never the sound. If it
cannot be reached, answers badly, or names a candidate that is not there, measurement chooses and the file says so.

From a script or an agent in the page: `window.Voaicey` has `load(id)`, `take(bytes, name)`, `runAuto(brief, n,
model)`, `render()`, `report()`, `voaiceDoc()` and `state`. `voaice-auto.js` runs without a page: give `run()` a
`make(candidate)` that returns `{ f0, centroid, live, hnr }`.

## Read this before quoting a number

- Everything is a measurement of a recording. Nothing here identifies a speaker, and a small distance between two
  voices says the measurements are alike, not that the speaker is the same.
- Jitter and shimmer are taken frame to frame, not cycle by cycle. A perfectly steady tone still reads up to 0.4%
  jitter: that is the method's floor. A clinical tool gives other values.
- Formants are the peaks of a linear-prediction envelope, the median over the voiced frames.
- The places to listen are hints. None is a finding.
- The house's voices were measured at 22,050 Hz, so the studio measures at that rate before comparing. A sample
  that went through a codec reads duller than the file its voice was measured from; when the departure is one of
  the kept voices that colour is taken out first. For a recording of your own nothing is taken out.
- The pitch step is `tools/shape_voice.py`'s `pitch_shift` (resample, then WSOLA). The depth, edge and room steps
  follow that tool's ideas and are not the same code: a voice shaped here and one shaped there will measure close,
  not equal. The vprint is `voaice/1`, as `tools/voaice.py` computes it; the last digits can differ between the two.

## The files

`index.html` `voaicey.css` `voaicey.js` the page · `voaice-measure.js` voaice/1 metrics and vprint ·
`voaice-shape.js` the eight-number shape · `voaice-board.js` the strip and the equalisers ·
`voaice-analyse.js` the analysers and the forensic hints · `voaice-auto.js` autonomous mode ·
`voaicey.config.json` the kept voices' points, and any samples to depart from.

To refresh the cast after adding a voice to `voices/`:

```bash
python3 - <<'PY'
import json, glob
pts = []
for f in sorted(glob.glob('voices/*.voaice')):
    d = json.load(open(f)); m = d.get('measured')
    if m and m['f0'].get('median'):
        f0 = m['f0']; pts.append({'id': d['id'], 'f0': f0['median'], 'centroid': round(m['metrics']['spectralCentroid'], 1), 'live': round((f0['p90'] - f0['p10']) / f0['median'], 3)})
c = json.load(open('web/studio/voaicey.config.json')); c['cast'] = pts
open('web/studio/voaicey.config.json', 'w').write(json.dumps(c, indent=1, ensure_ascii=False) + '\n')
PY
```
