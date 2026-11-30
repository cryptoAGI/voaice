#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later OR Apache-2.0
# Copyright (c) 2026 Professor Codephreak · PYTHAI — https://github.com/Professor-Codephreak
"""clone — finish vCLONE: capture → reference → the clone speaks → measured against the capture → .voaice.

    python tools/clone.py CAPTURE.wav --id myvoice --label MYVOICE \\
        [--endpoint https://deltaverse.pythai.net] [--text "…"] [--persona savante] [--out voices/myvoice.voaice]

What it does, in order — and what it sends where:
  1. measures the capture (tools/voaice.py): this is the identity; nothing leaves the machine for this step.
  2. uploads the capture to <endpoint>/voicey/ref — **the recording goes to that server** (by default the operator's own
     voaice service, mindx.pythai.net / deltaverse.pythai.net, which keeps it to clone from). Clone only a voice whose
     owner has agreed.
  3. asks <endpoint>/voicey?ref=<id>&text=… for the test line in the cloned voice (audio.cpp pocket_tts — the family
     that takes --voice-ref), and the same line WITHOUT the ref as a control (a preset voice).
  4. measures both and compares each with the capture by spectral-envelope distance (log band energies over voiced
     frames, 40 bands to 8 kHz, cosine distance) and by f0. The clone is **verified** only if it lands clearly closer to
     the capture than the preset does (clone distance ≤ 0.6 × preset distance).
  5. writes the .voaice: `measured` and `vprint` from the capture (the identity), and `synthesis` filled — engine,
     endpoint, ref id, the sha256 of the capture, the test line, the sha256 of the clone's audio, both distances, the
     verdict. A clone that fails verification is still written, with `synthesis.verified: false` and the reason.

Needs numpy (scipy not required). The endpoint must accept your origin for browser use; from this tool it is plain HTTP.
"""
from __future__ import annotations

import argparse, hashlib, json, math, subprocess, sys, time, urllib.parse, urllib.request, wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
TEST_LINE = "Take it, own it, use it, share it. This is my voice, measured and cloned, and the numbers say how close it came."


def read_wav(p):
    with wave.open(str(p), "rb") as w:
        sr, n, ch, sw = w.getframerate(), w.getnframes(), w.getnchannels(), w.getsampwidth()
        raw = w.readframes(n)
    if sw != 2:
        raise SystemExit(f"{p}: need 16-bit PCM WAV (got {8 * sw}-bit)")
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0
    return (x.reshape(-1, ch).mean(axis=1) if ch > 1 else x), sr


def envelope(x, sr, bands=40, fmax=8000.0, frame=1024, hop=512):
    """Mean log band energy over voiced frames: the spectral envelope, what makes a voice sound like itself."""
    win = np.hanning(frame)
    n = 1 + max(0, (len(x) - frame) // hop)
    frames = np.stack([x[i * hop: i * hop + frame] * win for i in range(n)]) if n else np.zeros((1, frame))
    rms = np.sqrt((frames ** 2).mean(axis=1))
    voiced = frames[rms > max(0.01, 0.1 * rms.max())]
    if not len(voiced):
        voiced = frames
    spec = np.abs(np.fft.rfft(voiced, axis=1)) ** 2
    freqs = np.fft.rfftfreq(frame, 1 / sr)
    edges = np.geomspace(80.0, min(fmax, sr / 2), bands + 1)
    env = np.array([spec[:, (freqs >= lo) & (freqs < hi)].sum(axis=1).mean() if ((freqs >= lo) & (freqs < hi)).any() else 1e-12
                    for lo, hi in zip(edges[:-1], edges[1:])])
    e = np.log10(env + 1e-12)
    return e - e.mean()


def distance(a, b):
    return float(1 - np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12))


def measure(wav, vid, label, text, out):
    subprocess.run([sys.executable, str(HERE / "voaice.py"), "measure", str(wav), "--id", vid, "--label", label,
                    "--engine", "capture", "--text", text, "--at", time.strftime("%Y-%m-%d"), "--out", str(out)],
                   check=True, capture_output=True)
    return json.loads(Path(out).read_text())


def http(url, data=None, ctype=None, timeout=600):
    req = urllib.request.Request(url, data=data, method="POST" if data is not None else "GET",
                                 headers={"User-Agent": "voaice-clone/1", **({"Content-Type": ctype} if ctype else {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read(), dict(r.headers)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("capture"); ap.add_argument("--id", required=True); ap.add_argument("--label", required=True)
    ap.add_argument("--endpoint", default="https://deltaverse.pythai.net"); ap.add_argument("--text", default=TEST_LINE)
    ap.add_argument("--persona", default="savante", help="persona the control (preset) line is spoken as")
    ap.add_argument("--transcript", default="", help="what the capture says (kept in provenance)")
    ap.add_argument("--out"); ap.add_argument("--work", default="build/clone")
    a = ap.parse_args()
    work = Path(a.work); work.mkdir(parents=True, exist_ok=True)
    cap = Path(a.capture); cap_bytes = cap.read_bytes()
    if cap_bytes[:4] != b"RIFF" or cap_bytes[8:12] != b"WAVE":
        raise SystemExit("the capture must be a RIFF/WAVE file (web/capture.html writes one)")

    print("1/4 measuring the capture (local)…", flush=True)
    ident = measure(cap, a.id, a.label, a.transcript, work / "capture.voaice")
    xc, src = read_wav(cap); env_c = envelope(xc, src)

    print(f"2/4 uploading the capture to {a.endpoint}/voicey/ref — the recording goes to that server…", flush=True)
    body, _ = http(f"{a.endpoint}/voicey/ref", data=cap_bytes, ctype="audio/wav", timeout=120)
    ref = json.loads(body)
    ref_id = ref.get("ref") or ref.get("id")
    if not ref_id:
        raise SystemExit(f"the endpoint did not return a ref: {body[:200]!r}")

    print("3/4 the clone speaks, and a preset says the same line as the control (slow: cloning is ~6× realtime)…", flush=True)
    q = urllib.parse.urlencode({"persona": a.persona, "text": a.text})
    clone_wav, clone_h = http(f"{a.endpoint}/voicey?{q}&ref={urllib.parse.quote(ref_id)}")
    ctrl_wav, ctrl_h = http(f"{a.endpoint}/voicey?{q}")
    (work / "clone.wav").write_bytes(clone_wav); (work / "control.wav").write_bytes(ctrl_wav)

    print("4/4 measuring the clone and the control against the capture…", flush=True)
    xk, srk = read_wav(work / "clone.wav"); xp, srp = read_wav(work / "control.wav")
    d_clone, d_ctrl = distance(env_c, envelope(xk, srk)), distance(env_c, envelope(xp, srp))
    m_clone = measure(work / "clone.wav", a.id + "_clone", a.label + " (clone)", a.text, work / "clone.voaice")["measured"]
    f0_c, f0_k = ident["measured"]["f0"]["median"], m_clone["f0"]["median"]
    backend = clone_h.get("X-Voaice-Backend") or clone_h.get("x-voaice-backend") or ""
    verified = bool(d_clone <= 0.6 * d_ctrl and "pocket_tts" in backend)
    why = ("clone lands closer to the capture than the preset" if verified else
           f"not verified: backend '{backend}'" if "pocket_tts" not in backend else
           f"clone distance {d_clone:.3f} is not ≤ 0.6 × preset distance {d_ctrl:.3f}")

    v = ident
    v["engine"], v["model"] = "voaice", "vclone"
    v["provenance"]["source"] = f"capture {cap.name} (sha256 {hashlib.sha256(cap_bytes).hexdigest()})"
    v["provenance"]["tool"] = "tools/clone.py voaice/1"
    v["synthesis"] = {
        "engine": backend or "unknown", "endpoint": f"{a.endpoint}/voicey?ref=", "ref": ref_id,
        "ref_sha256": hashlib.sha256(cap_bytes).hexdigest(), "ref_seconds": ref.get("seconds"),
        "test_text": a.text, "clone_sha256": hashlib.sha256(clone_wav).hexdigest(),
        "control": {"persona": a.persona, "backend": ctrl_h.get("X-Voaice-Backend") or ctrl_h.get("x-voaice-backend")},
        "envelope_distance": {"clone_vs_capture": round(d_clone, 4), "preset_vs_capture": round(d_ctrl, 4),
                              "method": "cosine distance of mean log band energy, 40 log-spaced bands 80 Hz–8 kHz, voiced frames"},
        "f0_median": {"capture": round(f0_c, 1), "clone": round(f0_k, 1)},
        "verified": verified, "why": why, "checked_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "consent": "clone only a voice whose owner agreed; the reference is stored by the endpoint's operator",
    }
    v.pop("_why", None)
    out = Path(a.out or f"voices/{a.id}.voaice")
    out.write_text(json.dumps(v, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"verified": verified, "why": why, "clone_vs_capture": round(d_clone, 4),
                      "preset_vs_capture": round(d_ctrl, 4), "backend": backend, "out": str(out)}, indent=1))


if __name__ == "__main__":
    main()
