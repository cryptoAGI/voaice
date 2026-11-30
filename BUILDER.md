# Building a voaice

A voice is made the way SAVANTE's was: **decide what "good" means first, then let measurement choose.**
`tools/build_voice.py` renders every candidate in a recipe, finishes it, measures it with `tools/voaice.py`, scores it
against the recipe's fitness, and writes the winner as a `.voaice`. `web/builder.html` is where you listen and choose.

## 1 · Set up

You need **Python 3.10+**, **numpy**, a **piper** binary, and piper models (`.onnx` + `.onnx.json`).

### numpy only (works everywhere)

```bash
python3 -m venv .venv && .venv/bin/pip install numpy
.venv/bin/python tools/build_voice.py voices/recipes/codephreak.recipe.json \
    --models /path/to/piper/models --out build/codephreak --piper /path/to/piper
```

The finish (EQ, compression, level) is written in numpy. Without scipy the EQ runs as a per-sample Python loop: correct,
and fine for a short audition (seconds per candidate), slow for a whole book.

### numpy + scipy (recommended)

```bash
.venv/bin/pip install numpy scipy
```

With scipy present the builder uses `scipy.signal.lfilter` for the EQ: identical filters (the same RBJ biquad
coefficients), orders of magnitude faster. Nothing else changes; the builder detects scipy and falls back to numpy if
it is missing or fails to import.

On the mindX VPS the builder runs in its **own** venv, not mindX's: `/home/mindx/voaice-work/.venv` (numpy 2.5.5,
scipy 1.18.1, installed 2026-11-30), calling piper from `/home/mindx/mindX/.mindx_env/bin/piper` as a tool. The host
has no ffmpeg and no sox, which is why the finish lives in Python.

### Models

Use voices whose licence you have read. `piper-voices.json` (mindX `voaice/`) classifies all 177 piper voices:
**open** voices can become iNFT voice cards; voices fine-tuned from *lessac* (NEURAL/alan, JAIMLA/jenny,
northern_english_male) are research-licensed at the base — they stay in use as mindX's own expressions but are **not
mintable**. Download a model from `huggingface.co/rhasspy/piper-voices` and check its md5 against the catalogue; keep
its `MODEL_CARD`, which is the licence record.

## 2 · Write a recipe

`voices/recipes/<id>.recipe.json` — see `codephreak.recipe.json`:

| key | what |
|---|---|
| `text` | the words every candidate speaks — write them in the voice's own register |
| `character` | one line: who this voice is (it travels into the `.voaice`) |
| `bases` | `{id: {model, lineage, licence}}` — `lineage` is `open` or `inhouse`; the best of each lineage is kept |
| `deliveries` | piper settings per delivery: `length_scale` (pace), `noise_scale`, `noise_w`, `sentence_silence` |
| `finish` | `eq` (peaking filters: `f`, `q`, `gain_db`), `compress` (`threshold_db`, `ratio`, `attack_ms`, `release_ms`), `level` (`target_dbfs`, `peak_dbfs`) |
| `fitness` | named terms; a band term has `lo`, `hi`, `falloff`; a ramp term has `full`; every term has a `weight`, and the weights sum to 1 |

Fitness terms the builder knows: **f0** (median pitch, Hz), **liveliness** ((p90 − p10) / median of pitch — how much
the voice moves), **hnr** (harmonic-to-noise ratio, dB — clarity), **centroid** (spectral centroid, Hz — presence),
**wps** (words per second — pace). Fix them **before** you listen; change them afterwards only with a reason written
in the recipe (`why`).

## 3 · Build, listen, choose

```bash
python tools/build_voice.py RECIPE --models DIR --out DIR [--piper PATH] [--python PATH] [--only CANDIDATE]
```

Out come `<candidate>.wav`, `<candidate>.voaice`, `scores.json`, and the winners: `<id>.voaice` (primary lineage) and
`<id>_<lineage>.voaice`. Open **`web/builder.html`** in a browser, drop `scores.json` and the `.wav` files onto it:
every candidate plays side by side with its scores, the measured winner is marked, and **choose** exports the chosen
candidate's recipe — a person can overrule the number, and the export says so.

## 3b · Stage 2 — shape a body into a unique voice

`tools/shape_voice.py` takes stage 1's renders and shapes the chosen body, using what the realm's voices taught:
**LEADER** (authority from pitch and pace, one voice shaped), **OVERLORD** (an octave layer low-passed so it is felt,
kept light; an exciter for edge; a diffuse room, never an echo), **SAVANTE** (selected by fitness, and distinct from the
cast). Each variant is pitch-shifted (resample + WSOLA, duration kept), layered, excited, roomed, EQ'd, levelled,
measured, and scored — with **uniqueness**: the distance to the nearest measured voice in `voices/` (log f0, log
centroid, liveliness).

```bash
python tools/shape_voice.py voices/recipes/codephreak.shape.json --build build/codephreak --out build/codephreak-shape --cast voices
```

The shape recipe names the bodies (stage-1 candidates), the grid (pitch, octave gain, exciter, room) and its own
fitness. Needs numpy **and scipy** (filters, convolution). `scores.json` from stage 2 opens in `web/builder.html` like
stage 1's. Professor Codephreak departs from **NEURAL** (the operator's template of an excellent voice): its clarity and
presence kept, its flat delivery improved, its pitch raised into the empty place in the cast (110–135 Hz, between the
male cluster at 83–107 Hz and SAVANTE at 150 Hz).

## 4 · Keep it honest

- A `.voaice` is measured or it is null — never a plausible number.
- The recipe goes into the `.voaice` (`recipe` block): base, licence, lineage, delivery, finish, fitness, parts,
  `mintable`.
- A voice built on a restricted base is published as mindX's own expression, never as a mintable card.
