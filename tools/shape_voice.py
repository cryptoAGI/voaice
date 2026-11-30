#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later OR Apache-2.0
# Copyright (c) 2026 Professor Codephreak · PYTHAI — https://github.com/Professor-Codephreak
"""shape_voice — stage 2 of the builder: turn a rendered body into a unique voice, by measurement.

    python tools/shape_voice.py SHAPE_RECIPE.json --build DIR --out DIR [--cast voices] [--python PATH]

Stage 1 (build_voice.py) chooses a body. Stage 2 shapes it, using what the realm's voices taught:
  - LEADER: authority from pitch and pace (shape the voice, do not replace it);
  - OVERLORD: presence from an OCTAVE layer, low-passed so it is felt, not heard — kept light, because a heavy octave
    makes the pitch tracker flip octaves and the "liveliness" it reports is then the effect, not the voice (OVERLORD
    measures 1.07); an EXCITER for edge; a diffuse ROOM, never an echo (a planted echo is measurable);
  - SAVANTE: selected by fitness, and DISTINCT from the cast — so uniqueness is a scored term, measured against every
    `.voaice` in --cast with the same tool.
Every variant: pitch shift (resample + WSOLA, duration kept) → octave layer → exciter → room → EQ → level, then
tools/voaice.py measure, then the score. Needs numpy and scipy.
"""
from __future__ import annotations

import argparse, itertools, json, math, subprocess, sys, time
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve, lfilter

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from build_voice import read_wav, write_wav, biquad_peak, compress, level, band   # noqa: E402


def wsola(x, rate, frame=1024, hop=256, tol=256):
    """Time-stretch by `rate` (>1 = longer) keeping pitch: waveform-similarity overlap-add."""
    win = np.hanning(frame); out_len = int(len(x) * rate) + frame
    y = np.zeros(out_len); wsum = np.zeros(out_len)
    pos_out, prev = 0, None
    while True:
        pos_in = int(pos_out / rate)
        if pos_in + frame + tol >= len(x):
            break
        if prev is None:
            best = pos_in
        else:                                   # find the segment most like the natural continuation of the last one
            lo, hi = max(0, pos_in - tol), min(len(x) - frame, pos_in + tol)
            ref = x[prev + hop: prev + hop + frame]
            if len(ref) < frame:
                break
            cands = np.lib.stride_tricks.sliding_window_view(x[lo: hi + frame], frame)[:: 16]
            best = lo + 16 * int(np.argmax(cands @ ref))
        y[pos_out: pos_out + frame] += x[best: best + frame] * win
        wsum[pos_out: pos_out + frame] += win
        prev, pos_out = best, pos_out + hop
    return (y / np.maximum(wsum, 1e-6))[: int(len(x) * rate)]


def pitch_shift(x, factor):
    """Raise (factor>1) or lower pitch, duration kept: resample by 1/factor, then WSOLA back to length.
    Formants move with the pitch, as in LEADER's ×0.88 — a different person, not a squeezed one, at small factors."""
    if abs(factor - 1) < 1e-6:
        return x
    n = int(round(len(x) / factor))
    r = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)
    y = wsola(r, len(x) / n)
    return np.pad(y, (0, max(0, len(x) - len(y))))[: len(x)]


def octave_layer(x, sr, gain, cutoff=900.0):
    if gain <= 0:
        return x
    o = pitch_shift(x, 0.5)
    o = sosfilt(butter(4, cutoff, "lowpass", fs=sr, output="sos"), o)
    return x + gain * o


def exciter(x, sr, gain, lo=2500.0, hi=6000.0):
    if gain <= 0:
        return x
    b = sosfilt(butter(2, [lo, hi], "bandpass", fs=sr, output="sos"), x)
    h = np.tanh(4 * b) / 4
    h = sosfilt(butter(2, lo, "highpass", fs=sr, output="sos"), h)
    return x + gain * h


def room(x, sr, wet, seconds=0.45, decay=0.11, seed=7):
    """A diffuse room: decaying noise, no discrete reflection (no echo)."""
    if wet <= 0:
        return x
    rng = np.random.default_rng(seed); t = np.arange(int(sr * seconds)) / sr
    ir = rng.standard_normal(len(t)) * np.exp(-t / decay); ir /= np.sqrt((ir ** 2).sum())
    r = fftconvolve(x, ir)[: len(x)]
    return (1 - wet) * x + wet * r


def cast_points(cast_dir, exclude=()):
    pts = []
    for f in sorted(Path(cast_dir).glob("*.voaice")):
        d = json.loads(f.read_text()); m = d.get("measured")
        if not m or any(str(d.get("id", "")).startswith(e) for e in exclude):   # its own earlier builds are not cast
            continue
        f0 = m["f0"]
        pts.append({"id": d.get("id"), "f0": f0["median"], "centroid": m["metrics"]["spectralCentroid"],
                    "live": (f0["p90"] - f0["p10"]) / max(f0["median"], 1e-9)})
    return pts


def uniqueness(v, pts, scale=0.15):
    """Distance to the nearest cast voice in (log f0, log centroid, liveliness), each in units of `scale`."""
    best, who = 1e9, None
    for p in pts:
        d = math.sqrt(((math.log(v["f0"]) - math.log(p["f0"])) / scale) ** 2 +
                      ((math.log(v["centroid"]) - math.log(p["centroid"])) / scale) ** 2 +
                      ((v["live"] - p["live"]) / scale) ** 2)
        if d < best:
            best, who = d, p["id"]
    return best, who


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("recipe"); ap.add_argument("--build", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--cast", default=str(HERE.parent / "voices")); ap.add_argument("--python", default=sys.executable)
    a = ap.parse_args()
    R = json.loads(Path(a.recipe).read_text(encoding="utf-8"))
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    assert abs(sum(t["weight"] for t in R["fitness"].values()) - 1) < 1e-6, "fitness weights must sum to 1"
    pts = cast_points(a.cast, exclude=(R["id"],))
    words = len(R["text"].split())
    G = R["grid"]; rows = []
    for body in R["bodies"]:
        x0, sr = read_wav(Path(a.build) / f"{body}.wav")
        for p, og, ex, rw in itertools.product(G["pitch"], G["octave_gain"], G["exciter"], G["room_wet"]):
            vid = f"{body}__p{p:g}_o{og:g}_x{ex:g}_r{rw:g}"
            t0 = time.time()
            y = pitch_shift(x0, p); y = octave_layer(y, sr, og); y = exciter(y, sr, ex); y = room(y, sr, rw)
            for eq in R.get("eq", []):
                y = biquad_peak(y, sr, eq["f"], eq.get("q", 1.0), eq["gain_db"])
            y = level(compress(y, sr, **R.get("compress", {})) if R.get("compress") else y,
                      R.get("level", {}).get("target_dbfs", -18.0))
            wav = out / f"{vid}.wav"; write_wav(wav, y, sr)
            vo = out / f"{vid}.voaice"
            subprocess.run([a.python, str(HERE / "voaice.py"), "measure", str(wav), "--id", R["id"], "--label", R["label"],
                            "--engine", "layered", "--model", body, "--text", R["text"], "--at", time.strftime("%Y-%m-%d"),
                            "--out", str(vo)], check=True, capture_output=True)
            m = json.loads(vo.read_text())["measured"]
            v = {"f0": m["f0"]["median"], "centroid": m["metrics"]["spectralCentroid"], "hnr": m["metrics"]["harmonicNoiseRatio"],
                 "live": (m["f0"]["p90"] - m["f0"]["p10"]) / max(m["f0"]["median"], 1e-9),
                 "octave_error_pct": m["f0"].get("octaveErrorPct", 0.0), "wps": words / (len(y) / sr)}
            v["uniqueness"], nearest = uniqueness(v, pts)
            parts, total = {}, 0.0
            for name, t in R["fitness"].items():
                val = v[name]
                s = band(val, t["lo"], t["hi"], t["falloff"]) if "lo" in t else min(1.0, max(0.0, val / t["full"]))
                parts[name] = round(s, 3); total += t["weight"] * s
            rows.append({"variant": vid, "body": body, "pitch": p, "octave_gain": og, "exciter": ex, "room_wet": rw,
                         "fitness": round(total, 4), "values": {k: round(val, 3) for k, val in v.items()},
                         "nearest_cast_voice": nearest, "parts": parts, "build_s": round(time.time() - t0, 1)})
            print(f"{vid:44} {total:.3f}  f0 {v['f0']:6.1f}  live {v['live']:.2f}  hnr {v['hnr']:5.1f}  cen {v['centroid']:5.0f}  uniq {v['uniqueness']:.2f}→{nearest}", flush=True)
    rows.sort(key=lambda r: -r["fitness"])
    win = rows[0]
    v = json.loads((out / f"{win['variant']}.voaice").read_text())
    v["id"], v["label"], v["engine"], v["model"] = R["id"], R["label"], "layered", R["id"]
    v["recipe"] = {"built_by": "tools/build_voice.py → tools/shape_voice.py", "shape_recipe": R["id"], "variant": win["variant"],
                   "body": win["body"], "departure": R.get("departure"), "shaping": {k: win[k] for k in ("pitch", "octave_gain", "exciter", "room_wet")},
                   "eq": R.get("eq"), "compress": R.get("compress"), "fitness": win["fitness"], "parts": win["parts"],
                   "nearest_cast_voice": win["nearest_cast_voice"], "uniqueness": win["values"]["uniqueness"],
                   "mintable": R.get("mintable", False), "character": R.get("character"), "lessons": R.get("lessons")}
    (out / f"{R['id']}.voaice").write_text(json.dumps(v, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    (out / "scores.json").write_text(json.dumps({"recipe": R, "built": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "cast": pts, "scores": [{**r, "candidate": r["variant"], "lineage": "shaped"} for r in rows],
        "winners": {"shaped": win["variant"]}}, indent=1, ensure_ascii=False), encoding="utf-8")
    print("winner:", win["variant"], win["fitness"], win["values"])


if __name__ == "__main__":
    main()
