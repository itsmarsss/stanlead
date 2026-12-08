#!/usr/bin/env python3
"""Synthesise the UI SFX from scratch (no third-party samples, so no licence
questions). Writes ../sfx/*.wav at 48 kHz stereo 24-bit.

  click.wav           soft UI tap (60 ms): damped 1.6 + 2.5 kHz tick, tiny noise transient, low body
  click-soft.wav      quieter, darker variant for repeated taps
  whoosh.wav          0.8 s soft air pass-by: pink noise, smooth low-pass opening and closing
  riser.wav           1.3 s gentle swell into a chapter card, cut clean at the end (align end to the cut)
  chapter-swell.wav   1.0 s swell that lands on a soft low thump (align thump to the card)
"""
import os, subprocess
import numpy as np

SR = 48000
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "sfx")
rng = np.random.default_rng(7)


def svf_bandpass(x, fc, q):
    """Chamberlin state-variable band-pass with per-sample centre frequency."""
    lp = bp = 0.0
    y = np.empty_like(x)
    damp = 1.0 / q
    for i in range(len(x)):
        f = 2 * np.sin(np.pi * min(fc[i], SR / 6) / SR)
        hp = x[i] - lp - damp * bp
        bp += f * hp
        lp += f * bp
        y[i] = bp
    return y


def write(name, left, right=None, peak_db=-3.0):
    right = left if right is None else right
    st = np.stack([left, right], 1)
    st = st / (np.abs(st).max() + 1e-9) * 10 ** (peak_db / 20)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                    "-c:a", "pcm_s24le", os.path.join(OUT, name)], input=st.astype(np.float32).tobytes(), check=True)


def env_ad(n, attack, decay_tau):
    t = np.arange(n) / SR
    a = np.clip(t / attack, 0, 1)
    return a * np.exp(-np.maximum(t - attack, 0) / decay_tau)


def click(darker=False):
    n = int(0.06 * SR)
    t = np.arange(n) / SR
    f1, f2 = (1200, 1900) if darker else (1600, 2500)
    tone = 0.8 * np.sin(2 * np.pi * f1 * t) * env_ad(n, 0.0008, 0.010) + \
        0.35 * np.sin(2 * np.pi * f2 * t) * env_ad(n, 0.0005, 0.005)
    noise = svf_bandpass(rng.standard_normal(n), np.full(n, 4500.0 if not darker else 3000.0), 2.0)
    noise *= env_ad(n, 0.0006, 0.0025) * 0.3
    body = 0.4 * np.sin(2 * np.pi * 180 * t) * env_ad(n, 0.001, 0.012)
    return tone + noise + body


def lowpass(x, fc, order=2):
    """Cascade of one-pole low-passes with per-sample cutoff (smooth, no resonance)."""
    y = x.copy()
    for _ in range(order):
        out = np.empty_like(y)
        z = 0.0
        g = 1 - np.exp(-2 * np.pi * np.asarray(fc) / SR)
        g = np.broadcast_to(g, y.shape)
        for i in range(len(y)):
            z += g[i] * (y[i] - z)
            out[i] = z
        y = out
    return y


def pink(n):
    w = rng.standard_normal(n)
    f = np.fft.rfft(w)
    f /= np.sqrt(np.maximum(np.arange(len(f)), 1))
    p = np.fft.irfft(f, n)
    return p / np.abs(p).max()


def whoosh(dur=0.8):
    """Soft air pass-by: pink noise through a smooth low-pass that opens and closes."""
    n = int(dur * SR)
    t = np.linspace(0, 1, n)
    shape = np.sin(np.pi * t) ** 2
    fc = 180 + 1600 * shape
    nl, nr = pink(n), pink(n)
    l = lowpass(nl, fc, 3) - 0.6 * lowpass(nl, 120, 1)   # thin out rumble
    r = lowpass(nr, fc * 1.05, 3) - 0.6 * lowpass(nr, 120, 1)
    amp = np.sin(np.pi * t) ** 2.5
    pan = 0.5 + 0.3 * np.sin(np.pi * (t - 0.5))
    return l * amp * (1.2 - pan), r * amp * (0.2 + pan)


def riser(dur=1.3, thump=False):
    """Gentle swell into a card: pink noise opening up (200 Hz -> 2.4 kHz) over a
    soft sine pad (root + fifth + octave) gliding up a fourth, cut clean at the end."""
    n = int(dur * SR)
    t = np.linspace(0, 1, n)
    fc = 200 * (12 ** (t ** 1.5))
    nl, nr = pink(n), pink(n)
    air_l = lowpass(nl, fc, 3) - 0.6 * lowpass(nl, 150, 1)
    air_r = lowpass(nr, fc * 1.04, 3) - 0.6 * lowpass(nr, 150, 1)
    f0 = 220 * (2 ** (5 / 12 * t ** 2))
    ph = 2 * np.pi * np.cumsum(f0) / SR
    pad = 0.5 * np.sin(ph) + 0.25 * np.sin(1.5 * ph) + 0.15 * np.sin(2 * ph)
    pad = lowpass(pad, 1500, 1)
    amp = t ** 2.0
    l = (0.8 * air_l + 0.35 * pad) * amp
    r = (0.8 * air_r + 0.35 * pad) * amp
    tail = int(0.025 * SR)
    l[-tail:] *= np.linspace(1, 0, tail)
    r[-tail:] *= np.linspace(1, 0, tail)
    if thump:
        m = int(0.7 * SR)
        tt = np.arange(m) / SR
        th = np.sin(2 * np.pi * (62 + 30 * np.exp(-tt / 0.025)) * tt) * env_ad(m, 0.003, 0.14)
        bloom = lowpass(pink(m), 900, 2) * env_ad(m, 0.004, 0.18) * 0.5
        l = np.concatenate([l, (th + bloom) * 1.1])
        r = np.concatenate([r, (th + bloom) * 1.1])
    return l, r


os.makedirs(OUT, exist_ok=True)
write("click.wav", click(), peak_db=-9)
write("click-soft.wav", click(darker=True), peak_db=-13)
write("whoosh.wav", *whoosh(), peak_db=-8)
write("riser.wav", *riser(), peak_db=-8)
write("chapter-swell.wav", *riser(1.0, thump=True), peak_db=-6)
print("ok", sorted(os.listdir(OUT)))
