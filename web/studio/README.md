# voaicey: the voice studio

A new voice is derived from a point of departure, seen, measured and kept. One page, eleven small modules, no library,
no build step, no request once the page and a sample are loaded. No sound leaves the device.

```bash
node web/studio/server.js        # http://127.0.0.1:7878/   (this machine only)
node test/test_studio.mjs        # the analysers, the board and autonomous mode on known sounds
```

## How it looks

Taken from the running page in headless Brave on 2026-12-29, with NEURAL's sample as the point of departure. The
graphics processor in these is a software one (SwiftShader), which is why the frame count in picture 5 is low.

| | |
|---|---|
| ![scopes](screenshots/1-algofi-scopes.png) algofi: departure and scopes, a voice playing | ![shape, board, equaliser](screenshots/2-algofi-shape-board-equaliser.png) algofi: shape, board, autonomous mode, equaliser |
| ![analysis and forensics](screenshots/3-algofi-analysis-forensics.png) algofi: analysis and forensics | ![autonomous](screenshots/4-cypherpunk-autonomous-equaliser.png) cypherpunk: it chose its own voice, every candidate shown |
| ![keep and machine](screenshots/5-cypherpunk-keep-machine.png) cypherpunk: keep, and the three sliders of This machine | ![terminal](screenshots/6-terminal-mixing-layout.png) terminal, in the mixing layout |
| ![phone](screenshots/7-cypherpunk-phone.png) cypherpunk at 390 pixels wide | ![light](screenshots/8-algofi-light.png) algofi when the system is light |

The five steps, walked with real clicks: NEURAL named Butch, JAIMLA named Pixie, NEURAL named Thunder.

| | |
|---|---|
| ![step 1](screenshots/9-step1-departure.png) 1: choose the voice to start from | ![step 2](screenshots/10-step2-name.png) 2: the departure has spoken; Butch is read as heavy and low |
| ![step 3](screenshots/11-step3-shape.png) 3: the new voice says what to do next; its print is beside the departure's | ![step 4](screenshots/12-step4-listen-cypherpunk.png) 4: cypherpunk, Pixie beside JAIMLA |
| ![step 5](screenshots/13-step5-keep-terminal.png) 5: terminal, three files to keep | ![prints](screenshots/14-voice-prints-larger.png) the two voice prints, larger: pitch line, profile, quality, likeness |

## Windows: float, dock, share

Any card of the desk, and either voice print, can leave the page for a window of its own. The content is moved, not
copied: a slider in a window is the same slider.

| | |
|---|---|
| ![groups](screenshots/15-colour-by-frequency-group.png) the prints coloured by group, with each group's share | ![window](screenshots/16-print-in-its-own-window.png) a print in its own window, drawn finer |
| ![compass](screenshots/17-compass-inside-a-window.png) one window dragged over another: the compass, and where it would go | ![docked](screenshots/18-docked-right-with-a-card-floating.png) two prints docked right in one window, the equaliser floating |

| To | Do this |
|---|---|
| open a print large | double-click it, or press the arrow beside its title. Double-click again, or Escape, returns it |
| give a card its own window | the arrow in the card's tools, or double-click its title |
| move a window | drag its title. Size it by its corner |
| dock it to a side of the page | drag it to that edge, or onto that triangle of the compass at the centre of the page. The page makes room |
| fill the page | drop it on the square at the centre of the compass |
| put it inside another window | drag it over that window: the compass appears inside it. A triangle docks beside that window's content on that side; the centre makes it a tab |
| take it out again | Own window, on the pane's own bar |
| do all of this without a pointer | the menu in the window's title: floating, docked left, right, top, bottom, fills the page |

The compass is read by triangulation (`zone()` in `voaicey-dock.js`): its two diagonals cut it into four triangles, one
for each side, and the square at the centre of the centre is the fifth place. A dashed outline shows where the window
would go before it is dropped. Where windows sit is not remembered between visits.

**Colour by frequency group.** The print is drawn in four colours, one for each group of frequency, and each group
says what share of the voiced sound lies in it, for the departure and for the new voice:

| Group | Range | What lives there |
|---|---|---|
| pitch | 60 to 300 Hz | the note of the voice and its first harmonics |
| body | 300 Hz to 1 kHz | the first formant: how open and warm it is |
| clarity | 1 to 3.5 kHz | the second and third formants: which vowel, how forward |
| air | 3.5 to 8 kHz | breath and hiss: s, sh, brightness |

The grouping follows the watcher's substrate, which is driven by four bands of frequency. One tick draws the print in
one colour again. A window shows the print finer (480 by 96) than the step does.

## The way through: five steps

The page opens on a panel above the desk that leads from a voice to three files. Each step is written out; the desk
below is the same work in depth, and the cards of the step in hand are outlined.

| Step | What happens |
|---|---|
| **1 Departure** | choose the voice to start from: one the config names, a file, or the microphone. Its voice print is drawn beside the step |
| **2 Name** | name the new voice. The name comes before the sliders because the voice is drawn from it |
| **3 Shape** | the eight sliders, in the step itself. Hear it, roll again, or let it choose for itself |
| **4 Listen** | the departure and the new voice side by side: two prints, the pitch of each, how far apart they are |
| **5 Keep** | one button saves three files: `<name>.voaice`, `<name>.voiceprint`, `<name>.voice.wav` |

**A spoken guide.** A departure in the config may carry three recorded lines under `guide`: `hello`, `shape` and
`keep`, each `{ file, sha256, text }`. Then the departure says the first line in its own voice, and the other two are
said *through the new voice's shape and board*: the new voice itself says what to do next. The words are always on
the page as well, and the guide can be switched off. With no lines, as in this repository, which ships no audio, the
steps are written only.

**The name leans the voice.** `leaning()` in `voaice-shape.js` reads the name as a word, two ways: what it says, from a
short list of ten leanings (Butch, Tank, Thunder read as heavy and low; Pixie, Fay, Sparkle as light and high; Velvet as
warm; Zap as bright; Sage as calm; Echo as far off), and the sounds it is made of (round back vowels a little lower,
thin front vowels a little higher, hard consonants crisper, soft ones smoother). The step shows what was read as it is
typed. This is a stereotype of the *word*, on purpose, and only of the word: nothing is read about who might carry the
name, no gender, origin or people, and the list must stay that way. It is a starting point. One tick switches it off,
any slider overrides it, and what was read is written into the `.voaice` (`leaned_by_the_name`, `read_from_the_name`).

## The voice print

Beside each step the print of the departure and of the new voice are drawn: the sound from start to end with low
sounds at the bottom, the line of its pitch over it, and at the right the shape of its spectrum. A click plays from
that moment; Larger gives the prints the width of the step.

Two things are called a print, and they do different work:

| | What it is | What it is for |
|---|---|---|
| `vprint` | the house's fingerprint of a measurement (`voaice-measure.js`, the same as `tools/vprint.py`) | naming one rendering exactly: it changes with any change |
| `print` (`voaice.print/1`, `voaice-print.js`) | the shape of the spectrum over the voiced frames in 24 bands, level taken out; pitch; formants; texture; a vector | comparing two voices, and judging the print itself |

**Likeness** runs from 0 to 1 and is said in words: the same measurement, alike, related, plainly another voice.
`apart()` says in what: decibels of profile, semitones of pitch. The scale was set on real voices: one voice saying
different sentences read 0.69 to 0.83, and different voices 0.09 to 0.25. The compare uses the profile, the pitch, the
breath in the voice and the slope of its spectrum; the formants are in the print but not in the compare, because over
a few seconds they followed the words more than the voice. That is seven recordings of three voices. It is a guide,
not a proof, and it never says who is speaking.

**Quality** is a verdict on the measurement, not on the voice. Four checks, each good, fair or poor: at least 3 s of
voiced sound, 30 dB between the voice and the quiet around it, no clipping, and two halves that agree. The worst of
the four is the grade, and the print says which check let it down.

**The `.voiceprint`** (`voaice.voiceprint/2`) holds both prints, what was measured, under `of` the name and sha256 of
the sound, and under `to_the_departure` how alike the new voice is to the one it came from. Loudness does not change
the print; a different sentence changes it a little; another voice changes it a lot.

## What is on the desk

| | |
|---|---|
| **Point of departure** | a sample named in `voaicey.config.json`, any audio file, or the microphone (60 s are used) |
| **Scopes** | spectrometer (line or third-octave bars, peak hold, averaging, freeze, a cursor that reads Hz, note and dB, the equaliser's curve drawn over it), oscilloscope on a graticule, spectrogram, peak and RMS meters, live pitch |
| **Shape** | eight numbers: pitch, pace, warmth, presence, depth, edge, room, nuance. Each starts from the name and a seed, slightly different for every voice, and all can be moved. `Roll again` takes another seed |
| **Board** | one channel strip in a desk's order: trim, high-pass, gate, equaliser, de-esser, compressor, fader, limiter; the stages that are doing something are lit, each with what it took off |
| **Equaliser** | the curve of the whole equaliser, with a point for each parametric band that can be dragged; four parametric bands (low shelf, two bells, high shelf) and ten graphic bands an octave apart |
| **Analysis** | A (the departure) beside B (the new voice): pitch, range, liveliness, jitter, shimmer, harmonics to noise, flatness, centroid, roll-off, tilt, formants, levels, noise floor, pace; pitch over time and the long-term spectrum drawn for both |
| **Forensics** | both sounds drawn over time with a mark at each place to listen (click to play from there), the file's own facts and sha256, clipping, DC offset, mains hum, places to listen (abrupt change, digital silence, a jump between samples), B against A, B against every kept voice, and a report to download |
| **Autonomous mode** | the voice's owner chooses for itself: see below |
| **Keep** | the voice as `.wav`, its `.voiceprint`, and its `.voaice`: measured, with the shape, the board, where it departed from, and the autonomous run if there was one |

## The desk

Ten cards on twelve columns, in the order of the work: choose, shape, mix, measure, keep. The bar at the top holds the
name, play A, play B and stop; the row under it shows what is done and leads to each card.

- **Move** a card by its handle. **Size** it by its right edge (width, 3 to 12 columns) or its bottom edge (height;
  double-click to let it fit what it holds). **Fold** it to its title.
- With the keyboard: focus the handle; arrows move the card, Shift and arrows size it, Home lets it fit.
- Four layouts are given: `flow`, `mixing`, `forensics`, `simple`. A desk that was changed is kept in this browser
  and shown as yours; Reset puts every card back. What is read back from the browser is never trusted: unknown cards
  are dropped, sizes are held to the desk, and missing cards return.
- A card that is moved is moved in the page itself, so a keyboard and a screen reader meet the cards in the order seen.

## Themes

`algofi` (the page's own; light or dark with the system), `terminal`, `cypherpunk`. Spacing walks the Fibonacci
ladder, a card is lifted by four shadows and values sit in wells. The screens of the scopes stay dark in every theme,
and the traces take each theme's colours. The test measures every pair of text and ground (4.5 to 1 or better) and
every trace on its screen (3 to 1 or better), in each theme. `?theme=terminal` in the address sets one.

## This machine: processor, memory, graphics

Three sliders say how much of the device the studio may use. None of them changes the voice that is made: the test
makes the same voice in a worker and on the page and compares the prints.

| | what it sets | what the browser tells the page |
|---|---|---|
| **Processor** | how many worker threads there are. A voice is made off the page's own thread, so the scopes keep moving; in autonomous mode that many candidates are made side by side | the number of threads |
| **Memory** | how many seconds of a recording are kept: about 4 MB for each second at 48 kHz while a voice is made. The browser does not hold a page to a figure; this is the studio holding itself | roughly how many GB, in some browsers only |
| **Graphics** | off, light, full, most: the frame rate of the scopes (15 to 60), the detail of the spectrum (FFT 2,048 to 16,384), glowing traces, and whether the spectrogram is drawn by the graphics processor (WebGL2: each frame is one column of a texture, bent to a log scale and coloured in the shader) | whether there is WebGL2, and the renderer's name |

If no worker can be started, or one fails, the page does the work itself and says so. If there is no WebGL2, the
spectrogram is drawn by the processor and the card says so. What the browser says about the machine stays in the page.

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

`index.html` `voaicey.css` `voaicey.js` the page · `voaicey-theme.js` the theme, set before the page paints ·
`voaicey-layout.js` the desk · `voaicey-worker.js` a thread's work · `voaice-measure.js` voaice/1 metrics and vprint ·
`voaice-shape.js` the eight-number shape · `voaice-board.js` the strip and the equalisers ·
`voaice-analyse.js` the analysers and the forensic hints · `voaice-print.js` the voice print: picture, print, likeness, quality, groups · `voaicey-dock.js` windows: float, dock, share · `voaice-auto.js` autonomous mode ·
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
