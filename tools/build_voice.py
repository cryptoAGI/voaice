#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later OR Apache-2.0
# Copyright (c) 2026 Professor Codephreak · PYTHAI — https://github.com/Professor-Codephreak
"""build_voice — make a voaice from a recipe: render every candidate, finish it, measure it, score it, keep the best.

    python tools/build_voice.py RECIPE.json [--models DIR] [--out DIR] [--piper PATH] [--only CANDIDATE]

A recipe is data (see voices/recipes/*.recipe.json): the words, the bases (piper models, with their lineage and
licence), the deliveries (piper's pace and noise settings), the finish (EQ, compression, level) and the fitness — named
terms with targets and weights, fixed BEFORE anything is heard. Output, in --out:

    <candidate>.wav        the finished render (22.05 kHz mono, 16-bit)
    <candidate>.voaice     measured by tools/voaice.py (format voaice/1: f0, the eight metrics, the vprint)
    scores.json            every candidate, every term, sorted; the winner per lineage
    <id>.voaice            the winner of each lineage, with the recipe it came from — the voice itself

Needs numpy and the standard library (plus a piper binary); scipy, when present, makes the EQ fast. The finish is done
here, not by ffmpeg or sox.
Open web/builder.html and drop scores.json and the .wav files onto it to listen, compare and choose.
"""
from __future__ import annotations

import argparse, json, math, os, subprocess, sys, time, wave
from pathlib import Path

import numpy as np
try:                                    # scipy makes the EQ fast; numpy alone still works
    from scipy.signal import lfilter as _lfilter
except Exception:                       # pragma: no cover
    _lfilter = None

HERE = Path(__file__).resolve().parent


# ── audio I/O and the finish (numpy only) ─────────────────────────────────────────────────────────────────────────
def read_wav(p):
    with wave.open(str(p), "rb") as w:
        sr, n, ch = w.getframerate(), w.getnframes(), w.getnchannels()
        x = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float64) / 32768.0
    if ch > 1:
        x = x.reshape(-1, ch).mean(axis=1)
    return x, sr


def write_wav(p, x, sr):
    y = np.clip(x, -1.0, 1.0)
    with wave.open(str(p), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((y * 32767.0).astype(np.int16).tobytes())


def resample(x, sr, to):
    if sr == to:
        return x
    n = int(round(len(x) * to / sr))
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)


def biquad_peak(x, sr, f, q, gain_db):
    """RBJ peaking EQ, direct form I. A per-sample loop: slow in Python, but only seconds for a short audition."""
    A = 10 ** (gain_db / 40); w0 = 2 * math.pi * f / sr; al = math.sin(w0) / (2 * q); c = math.cos(w0)
    b0, b1, b2 = 1 + al * A, -2 * c, 1 - al * A
    a0, a1, a2 = 1 + al / A, -2 * c, 1 - al / A
    b0, b1, b2, a1, a2 = b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0
    if _lfilter is not None:
        return _lfilter([b0, b1, b2], [1.0, a1, a2], x)
    y = np.empty_like(x); x1 = x2 = y1 = y2 = 0.0
    for i, v in enumerate(x):
        o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1, y2, y1 = x1, v, y1, o
        y[i] = o
    return y


def compress(x, sr, threshold_db=-18.0, ratio=2.5, attack_ms=8.0, release_ms=120.0):
    """Feed-forward compressor on a smoothed peak envelope (vectorised gain, looped envelope)."""
    a_att = math.exp(-1 / (sr * attack_ms / 1000)); a_rel = math.exp(-1 / (sr * release_ms / 1000))
    env = np.empty_like(x); e = 0.0
    for i, v in enumerate(np.abs(x)):
        e = a_att * e + (1 - a_att) * v if v > e else a_rel * e + (1 - a_rel) * v
        env[i] = e
    lvl = 20 * np.log10(np.maximum(env, 1e-9))
    over = np.maximum(lvl - threshold_db, 0.0)
    return x * 10 ** (-(over - over / ratio) / 20)


def level(x, target_dbfs=-18.0, peak_dbfs=-1.5):
    """Level by the RMS of voiced frames (a speech-loudness stand-in for LUFS), then cap the peak."""
    fr = 1024; n = len(x) // fr
    rms = np.sqrt((x[: n * fr].reshape(n, fr) ** 2).mean(axis=1)) if n else np.array([np.sqrt((x ** 2).mean())])
    voiced = rms[rms > 0.01] if (rms > 0.01).any() else rms
    g = 10 ** (target_dbfs / 20) / max(float(np.sqrt((voiced ** 2).mean())), 1e-9)
    y = x * g
    pk = np.abs(y).max() or 1.0
    cap = 10 ** (peak_dbfs / 20)
    return y * (cap / pk) if pk > cap else y


def finish(x, sr, spec):
    for eq in spec.get("eq", []):
        x = biquad_peak(x, sr, eq["f"], eq.get("q", 1.0), eq["gain_db"])
    if spec.get("compress"):
        x = compress(x, sr, **spec["compress"])
    lv = spec.get("level", {})
    return level(x, lv.get("target_dbfs", -18.0), lv.get("peak_dbfs", -1.5))


# ── fitness: named terms with targets, fixed before listening ─────────────────────────────────────────────────────
def band(v, lo, hi, falloff):
    return 1.0 if lo <= v <= hi else max(0.0, 1 - min(abs(v - lo), abs(v - hi)) / falloff)


def terms_of(meas, seconds, words):
    f0 = meas["f0"]
    return {"f0": f0["median"], "liveliness": (f0["p90"] - f0["p10"]) / max(f0["median"], 1e-9),
            "hnr": meas["metrics"]["harmonicNoiseRatio"], "centroid": meas["metrics"]["spectralCentroid"],
            "wps": words / seconds}


def score(values, fitness):
    parts, total = {}, 0.0
    for name, t in fitness.items():
        v = values[name]
        s = band(v, t["lo"], t["hi"], t["falloff"]) if "lo" in t else min(1.0, max(0.0, v / t["full"]))
        parts[name] = round(s, 3); total += t["weight"] * s
    return round(total, 4), parts


# ── build ──────────────────────────────────────────────────────────────────────────────────────────────────────────
def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("recipe"); ap.add_argument("--models", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--piper", default="piper"); ap.add_argument("--python", default=sys.executable)
    ap.add_argument("--only")
    ap.add_argument("--fresh", action="store_true", help="re-render candidates that are already built")
    a = ap.parse_args()
    R = json.loads(Path(a.recipe).read_text(encoding="utf-8"))
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    text, words, sr_out = R["text"], len(R["text"].split()), R.get("sample_rate", 22050)
    assert abs(sum(t["weight"] for t in R["fitness"].values()) - 1.0) < 1e-6, "fitness weights must sum to 1"
    rows = []
    for bid, base in R["bases"].items():
        for did, d in R["deliveries"].items():
            cid = f"{bid}-{did}"
            if a.only and a.only != cid:
                continue
            raw, wav, vo = out / f"{cid}.raw.wav", out / f"{cid}.wav", out / f"{cid}.voaice"
            t0 = time.time()
            if wav.exists() and vo.exists() and not a.fresh:      # already built and measured: reuse, re-score
                x, _ = read_wav(wav); seconds = len(x) / sr_out
                meas = json.loads(vo.read_text())["measured"]
                vals = terms_of(meas, seconds, words); total, parts = score(vals, R["fitness"])
                rows.append({"candidate": cid, "base": bid, "model": base["model"], "lineage": base["lineage"],
                             "licence": base.get("licence"), "delivery": did, **d, "seconds": round(seconds, 2),
                             "build_s": 0.0, "fitness": total, "values": {k: round(v, 3) for k, v in vals.items()}, "parts": parts, "reused": True})
                print(f"{cid:22} fitness {total:.3f}  (reused)", flush=True)
                continue
            subprocess.run([a.piper, "-m", str(Path(a.models) / f"{base['model']}.onnx"), "-f", str(raw),
                            "--length_scale", str(d["length_scale"]), "--noise_scale", str(d["noise_scale"]),
                            "--noise_w", str(d["noise_w"]), "--sentence_silence", str(d["sentence_silence"])],
                           input=text.encode(), check=True, capture_output=True)
            x, sr = read_wav(raw); raw.unlink()
            x = finish(resample(x, sr, sr_out), sr_out, R["finish"])
            write_wav(wav, x, sr_out)
            seconds = len(x) / sr_out
            subprocess.run([a.python, str(HERE / "voaice.py"), "measure", str(wav), "--id", R["id"], "--label", R["label"],
                            "--engine", "piper", "--model", base["model"], "--text", text, "--at", time.strftime("%Y-%m-%d"),
                            "--out", str(vo)], check=True, capture_output=True)
            meas = json.loads(vo.read_text())["measured"]
            vals = terms_of(meas, seconds, words)
            total, parts = score(vals, R["fitness"])
            rows.append({"candidate": cid, "base": bid, "model": base["model"], "lineage": base["lineage"],
                         "licence": base.get("licence"), "delivery": did, **d, "seconds": round(seconds, 2),
                         "build_s": round(time.time() - t0, 1), "fitness": total,
                         "values": {k: round(v, 3) for k, v in vals.items()}, "parts": parts})
            print(f"{cid:22} fitness {total:.3f}  " + "  ".join(f"{k} {vals[k]:.2f}" for k in vals), flush=True)
    rows.sort(key=lambda r: -r["fitness"])
    winners = {}
    for r in rows:
        winners.setdefault(r["lineage"], r)
    for lineage, r in winners.items():                   # the voice itself: the measured winner + its recipe
        v = json.loads((out / f"{r['candidate']}.voaice").read_text())
        vid = R["id"] if lineage == R.get("primary_lineage", "open") else f"{R['id']}_{lineage}"
        v["id"] = vid
        v["label"] = R["label"] + ("" if vid == R["id"] else f" ({lineage})")
        v["recipe"] = {"built_by": "tools/build_voice.py", "recipe": R["id"], "candidate": r["candidate"], "model": r["model"],
                       "licence": r["licence"], "lineage": lineage, "delivery": {k: r[k] for k in ("length_scale", "noise_scale", "noise_w", "sentence_silence")},
                       "finish": R["finish"], "fitness": r["fitness"], "parts": r["parts"],
                       "mintable": lineage == "open", "character": R.get("character")}
        (out / f"{vid}.voaice").write_text(json.dumps(v, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    (out / "scores.json").write_text(json.dumps({"recipe": R, "built": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                                                 "scores": rows, "winners": {k: v["candidate"] for k, v in winners.items()}},
                                                indent=1, ensure_ascii=False), encoding="utf-8")
    print("winners:", {k: f"{v['candidate']} ({v['fitness']})" for k, v in winners.items()})


if __name__ == "__main__":
    main()
