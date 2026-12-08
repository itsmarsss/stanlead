#!/usr/bin/env python3
"""Synthesise the v2 SFX pack from scratch (numpy + scipy, no samples, so the
output is our own work / CC0). Writes ../sfx/*.wav (48 kHz stereo 24-bit),
../sfx/index.json, and prints peak / loudness / spectral-centroid stats.

Aesthetic: dark navy graph space, glowing nodes, glass cards, light threads.
Everything is soft and dark: gentle low-passes, little energy above ~6-8 kHz
except tiny transient detail, short convolution "rooms" made of decaying noise
for stereo width.

  python3 video/audio/v2/tools/make_sfx.py
"""
import json, os, subprocess
import numpy as np
from scipy import signal

SR = 48000
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "sfx")
rng = np.random.default_rng(2026)
PEAK_DB = -3.0


# ---------------------------------------------------------------- helpers
def secs(d):
    return int(round(d * SR))


def tvec(d):
    return np.arange(secs(d)) / SR


def filt(x, kind, f, order=2):
    sos = signal.butter(order, f, btype=kind, fs=SR, output="sos")
    return signal.sosfilt(sos, x)


def env(n, attack, tau, hold=0.0):
    """Linear-ish (raised-sine) attack, optional hold, exponential decay."""
    t = np.arange(n) / SR
    a = np.where(t < attack, np.sin(0.5 * np.pi * np.clip(t / max(attack, 1e-6), 0, 1)) ** 2, 1.0)
    d = np.exp(-np.maximum(t - attack - hold, 0) / tau)
    return a * d


def pink(n):
    w = rng.standard_normal(n)
    f = np.fft.rfft(w)
    f /= np.sqrt(np.maximum(np.arange(len(f)), 1))
    p = np.fft.irfft(f, n)
    return p / (np.abs(p).max() + 1e-12)


def white(n):
    return rng.standard_normal(n) / 3.0


def stft_shape(x, gain_fn, nper=1024):
    """Time-varying spectral filter. gain_fn(freqs[:,None], times[None,:]) -> mask.
    Times are in seconds relative to the start of x."""
    hop = nper // 4
    pad = np.concatenate([x, np.zeros(nper)])
    f, t, Z = signal.stft(pad, fs=SR, nperseg=nper, noverlap=nper - hop, boundary="zeros")
    m = gain_fn(np.maximum(f[:, None], 1.0), t[None, :])
    _, y = signal.istft(Z * m, fs=SR, nperseg=nper, noverlap=nper - hop, boundary=True)
    return y[: len(x)]


def band_sweep(x, fc_of_t, bw_oct):
    """Gaussian (log-frequency) band-pass whose centre follows fc_of_t(t)."""
    return stft_shape(x, lambda f, t: np.exp(-0.5 * (np.log2(f / fc_of_t(t)) / bw_oct) ** 2))


def lp_sweep(x, fc_of_t, order=2):
    return stft_shape(x, lambda f, t: 1.0 / np.sqrt(1 + (f / fc_of_t(t)) ** (2 * order)))


def osc(freq, n=None):
    """Sine with per-sample frequency (array) or constant."""
    if np.isscalar(freq):
        return np.sin(2 * np.pi * freq * np.arange(n) / SR)
    return np.sin(2 * np.pi * np.cumsum(freq) / SR)


def place(buf, x, at):
    i = secs(at)
    j = min(len(buf), i + len(x))
    buf[i:j] += x[: j - i]


def room(l, r, rt=0.6, mix=0.25, lp=4500, predelay=0.012, width=1.0):
    """Cheap stereo reverb: convolve with decorrelated exponentially decaying
    noise (low-passed so the tail stays dark). Output is longer by rt*1.2."""
    m = secs(rt * 1.2)
    t = np.arange(m) / SR
    dec = np.exp(-6.9 * t / rt) * np.clip(t / 0.004, 0, 1)
    ir = []
    for k in range(2):
        nz = rng.standard_normal(m) * dec
        nz = filt(nz, "lowpass", lp, 2)
        nz = filt(nz, "highpass", 120, 1)
        nz /= np.sqrt(np.sum(nz ** 2)) + 1e-12
        ir.append(np.concatenate([np.zeros(secs(predelay)), nz]))
    ir_m = 0.5 * (ir[0] + ir[1])
    ir_l = ir_m + width * 0.5 * (ir[0] - ir[1])
    ir_r = ir_m - width * 0.5 * (ir[0] - ir[1])
    ext = len(ir[0])
    dl = np.concatenate([l, np.zeros(ext)])
    dr = np.concatenate([r, np.zeros(ext)])
    wl = np.concatenate([signal.fftconvolve(l, ir_l), np.zeros(1)])[: len(dl)]
    wr = np.concatenate([signal.fftconvolve(r, ir_r), np.zeros(1)])[: len(dr)]
    # scale wet to roughly match dry energy
    g = np.sqrt((np.sum(l ** 2) + np.sum(r ** 2)) / (np.sum(wl ** 2) + np.sum(wr ** 2) + 1e-12))
    return dl + mix * g * wl, dr + mix * g * wr


def pan(x, p):
    """Equal-power pan, p in [-1, 1] (scalar or per-sample)."""
    a = (np.asarray(p) + 1) * np.pi / 4
    return x * np.cos(a), x * np.sin(a)


def soft_clip(x, drive=1.5):
    return np.tanh(drive * x) / np.tanh(drive)


def dark(l, r, fc=7000):
    """Final gentle 2nd-order low-pass + DC/rumble high-pass."""
    out = []
    for x in (l, r):
        x = filt(x, "lowpass", fc, 2)
        x = filt(x, "highpass", 25, 2)
        out.append(x)
    return out


# ---------------------------------------------------------------- sounds
def node_ping(f0):
    """Soft glassy FM ping: carrier f0, modulator 3.5*f0 with decaying index,
    plus a quiet inharmonic glass partial and a sub-octave warmth."""
    d = 0.75
    n = secs(d)
    t = tvec(d)
    idx = 1.2 * np.exp(-t / 0.05)
    mod = np.sin(2 * np.pi * 3.5 * f0 * t)
    car = np.sin(2 * np.pi * f0 * t + idx * mod)
    x = car * env(n, 0.003, 0.16)
    x += 0.18 * osc(f0 * 2.76, n) * env(n, 0.002, 0.05)
    x += 0.25 * osc(f0 * 0.5, n) * env(n, 0.006, 0.12)
    x = filt(x, "lowpass", 5000, 2)
    l, r = pan(x, 0.0)
    l, r = room(l, r, rt=0.55, mix=0.35, lp=3500, width=1.0)
    return dark(l, r), 0.003


def thread_zip():
    """Light thread drawing: filtered-noise sweep upward with fine zip
    granulation and a faint tonal glide, panning slightly L->R."""
    d = 0.7
    n = secs(d)
    t = tvec(d)
    nz = white(n)
    fc = lambda tt: 500 * (6.0 ** np.clip(tt / 0.55, 0, 1) ** 1.3)
    sw = band_sweep(nz, fc, 0.28)
    # zip grains: amplitude modulation whose rate accelerates 25 -> 70 Hz
    rate = 25 + 45 * (t / d) ** 1.2
    am = 0.55 + 0.45 * np.sin(2 * np.pi * np.cumsum(rate) / SR) ** 8
    shape = np.clip(t / 0.5, 0, 1) ** 1.6 * np.exp(-np.maximum(t - 0.5, 0) / 0.05)
    x = sw * am * shape
    gl = 620 * (2.2 ** np.clip(t / 0.55, 0, 1))
    tone = (osc(gl) + 0.3 * osc(2 * gl)) * shape * 0.3
    x = x / (np.abs(x).max() + 1e-9) + tone
    l, r = pan(x, -0.35 + 0.7 * t / d)
    l, r = room(l, r, rt=0.3, mix=0.15, lp=4000)
    return dark(l, r, 7000), 0.5


def glass_whoosh(d=0.7):
    """Frosted-glass card passing: band-passed noise with a doppler-ish
    rise-then-fall centre, a slow comb shimmer and faint high glints."""
    n = secs(d)
    t = tvec(d)
    pk = 0.52 * d
    nl, nr = pink(n), pink(n)
    fc = lambda tt: 450 + 1900 * np.exp(-0.5 * ((tt - pk) / (0.22 * d)) ** 2)
    bl, br = band_sweep(nl, fc, 0.7), band_sweep(nr, lambda tt: fc(tt) * 1.06, 0.7)
    amp = np.exp(-0.5 * ((t - pk) / (0.2 * d)) ** 2)
    amp *= np.clip(t / 0.03, 0, 1)
    # shimmer: faint inharmonic glints around 3-4.5 kHz with random flicker
    sh = np.zeros(n)
    for f in (3150, 3720, 4410):
        flick = filt(np.abs(rng.standard_normal(n)), "lowpass", 25, 2)
        sh += osc(f, n) * flick
    sh = sh / (np.abs(sh).max() + 1e-9) * 0.07 * amp ** 1.5
    p = -0.6 + 1.2 * np.clip(t / d, 0, 1)
    l = bl * amp * np.cos((p + 1) * np.pi / 4) * 1.4 + sh * 0.8
    r = br * amp * np.sin((p + 1) * np.pi / 4) * 1.4 + sh * 1.2
    l, r = room(l, r, rt=0.45, mix=0.2, lp=4000)
    return dark(l, r, 6000), pk


def stamp_thunk():
    """Rubber stamp landing: pitch-dropping low thud, rubbery mid body and a
    short paper slap, tiny room."""
    d = 0.42
    n = secs(d)
    t = tvec(d)
    f = 55 + 55 * np.exp(-t / 0.02)
    thud = osc(f) * env(n, 0.0015, 0.075)
    body = osc(190 + 60 * np.exp(-t / 0.01)) * env(n, 0.001, 0.025) * 0.5
    slap = filt(white(n), "bandpass", [900, 3200], 2) * env(n, 0.0005, 0.010) * 1.4
    paper = filt(white(n), "bandpass", [300, 1200], 2) * env(n, 0.001, 0.035) * 0.8
    x = soft_clip(thud * 0.9 + body + slap + paper, 1.3)
    buf = np.zeros(n + secs(0.02))
    place(buf, x, 0.02)
    l, r = pan(buf, 0.0)
    l, r = room(l, r, rt=0.25, mix=0.18, lp=3000)
    return dark(l, r, 6500), 0.02


def shard(f, q, dur):
    """One glass shard: a click of noise ringing through a narrow resonator
    (noise-excited, so it reads as glass rather than a sine bell)."""
    m = secs(dur)
    exc = white(m) * env(m, 0.0003, 0.0015)
    bw = f / q
    sos = signal.butter(1, [f - bw / 2, f + bw / 2], btype="bandpass", fs=SR, output="sos")
    y = signal.sosfilt(np.vstack([sos, sos]), exc)
    return y / (np.abs(y).max() + 1e-9)


def shatter(tail=True):
    """Hero: a glass/light-thread shatter. Weighty low impact + low-mid body,
    a crackling noise body and dense granular crunch over ~350 ms, a snapping
    thread glide, then noise-excited glass shards thinning out over ~1 s into
    a short dark tail. All kept dark (<6.5 kHz)."""
    d = 1.7
    n = secs(d)
    L, R = np.zeros(n), np.zeros(n)
    t0 = 0.02
    # 1) low impact + low-mid body (weight)
    m = secs(0.7)
    tt = np.arange(m) / SR
    imp = osc(40 + 55 * np.exp(-tt / 0.03)) * env(m, 0.002, 0.16) * 1.1
    imp += filt(white(m), "lowpass", 300, 2) * env(m, 0.001, 0.06) * 2.5
    imp += filt(white(m), "bandpass", [150, 600], 2) * env(m, 0.001, 0.09) * 1.8
    imp = soft_clip(imp, 1.5)
    place(L, imp, t0); place(R, imp, t0)
    # 2) crack transient: band-limited noise burst, decorrelated L/R
    m = secs(0.1)
    for buf in (L, R):
        c = filt(white(m), "bandpass", [600, 4500], 2) * env(m, 0.0004, 0.016) * 2.4
        place(buf, c, t0 + rng.uniform(0, 0.0012))
    # 3) shatter body: band-passed noise gated by a random crackle, ~150 ms
    m = secs(0.5)
    for buf in (L, R):
        b = filt(white(m), "bandpass", [500, 4000], 2)
        crackle = (filt(rng.standard_normal(m), "lowpass", 180, 2) > 0.0).astype(float)
        crackle = filt(crackle, "lowpass", 900, 1)
        b *= (0.35 + 0.65 * crackle) * env(m, 0.002, 0.07) * 1.3
        place(buf, b, t0 + 0.003)
    # 4) granular crunch: many short grains, density decaying
    for k in range(420):
        at = t0 + 0.004 + rng.exponential(0.09)
        if at > t0 + 0.5:
            continue
        g = secs(rng.uniform(0.003, 0.018))
        fc = rng.uniform(700, 3200) if rng.random() < 0.75 else rng.uniform(250, 700)
        gr = filt(white(g + 64), "bandpass", [fc / 1.4, fc * 1.4], 2)[64:] * np.hanning(g)
        a = 0.8 * np.exp(-(at - t0) / 0.14) * rng.uniform(0.25, 1.0)
        gl, gr_ = pan(gr * a, rng.uniform(-0.85, 0.85))
        place(L, gl, at); place(R, gr_, at)
    # 5) thread snap: a quick falling glide, felt more than heard
    m = secs(0.12)
    tt = np.arange(m) / SR
    snap = osc(1100 * np.exp(-tt / 0.035) + 220) * env(m, 0.001, 0.03) * 0.15
    sl, sr = pan(snap, -0.2)
    place(L, sl, t0 + 0.004); place(R, sr, t0 + 0.004)
    # 6) glass shards: noise-excited narrow resonators, thinning out
    last = 1.1 if tail else 0.5
    for k in range(150):
        at = t0 + 0.02 + rng.exponential(0.22)
        if at > t0 + last:
            continue
        f = rng.uniform(1400, 3800)
        p = shard(f, rng.uniform(25, 60), rng.uniform(0.04, 0.12))
        if rng.random() < 0.5:                    # some shards have a 2nd mode
            p = p + 0.5 * shard(f * rng.uniform(1.4, 1.7), 40, len(p) / SR)[: len(p)]
        a = 0.2 * np.exp(-(at - t0) / 0.35) * rng.uniform(0.2, 1.0)
        pl, pr = pan(p * a, rng.uniform(-0.9, 0.9))
        place(L, pl, at); place(R, pr, at)
    # 7) settling debris: soft sparse crackle under the tail
    m = secs(0.9)
    for buf in (L, R):
        sparse = (rng.random(m) < 0.004) * rng.standard_normal(m)
        deb = filt(sparse, "bandpass", [900, 3500], 2) * env(m, 0.03, 0.22) * 0.6
        place(buf, deb, t0 + 0.06)
    L, R = filt(L, "lowpass", 6500, 2), filt(R, "lowpass", 6500, 2)
    if tail:
        L, R = room(L, R, rt=0.8, mix=0.32, lp=3200, predelay=0.012)
    else:
        L, R = L[: secs(0.7)], R[: secs(0.7)]
        L, R = room(L, R, rt=0.3, mix=0.15, lp=3200)
    return dark(L, R, 6500), t0


def bell(f0, n, tau):
    """Warm bell-ish chime: fundamental + soft octave + 3rd harmonic + tiny FM."""
    t = np.arange(n) / SR
    idx = 0.6 * np.exp(-t / 0.04)
    x = np.sin(2 * np.pi * f0 * t + idx * np.sin(2 * np.pi * 2 * f0 * t)) * env(n, 0.004, tau)
    x += 0.30 * osc(2 * f0, n) * env(n, 0.003, tau * 0.5)
    x += 0.10 * osc(3.01 * f0, n) * env(n, 0.002, tau * 0.25)
    x += 0.20 * osc(0.5 * f0, n) * env(n, 0.02, tau * 0.8)
    return x


def path_lock():
    """Path complete: a soft mechanical latch click, then a warm two-note
    major chime (D5 then F#5 over a quiet D4/A4 bed) with a gentle tail."""
    d = 1.2
    n = secs(d)
    L, R = np.zeros(n), np.zeros(n)
    t0 = 0.02
    # latch: two tiny clicks (engage + seat)
    for at, g, fc in ((t0, 1.0, 2200), (t0 + 0.028, 0.6, 1500)):
        m = secs(0.03)
        tt = np.arange(m) / SR
        c = filt(white(m), "bandpass", [fc / 1.6, fc * 1.6], 2) * env(m, 0.0003, 0.003) * 1.2
        c += osc(fc * 0.5, m) * env(m, 0.0005, 0.004) * 0.5
        c += osc(260, m) * env(m, 0.001, 0.008) * 0.4
        place(L, c * g, at); place(R, c * g * 0.92, at)
    # chime
    D5, Fs5, A4, D4 = 587.33, 739.99, 440.0, 293.66
    m = n
    c1 = bell(D5, m, 0.42) * 0.55
    c2 = bell(Fs5, m, 0.5) * 0.5
    bed = (osc(D4, m) * 0.5 + osc(A4, m) * 0.3) * env(m, 0.05, 0.4) * 0.22
    l1, r1 = pan(c1, -0.25)
    l2, r2 = pan(c2, 0.25)
    place(L, l1, t0 + 0.045); place(R, r1, t0 + 0.045)
    place(L, l2, t0 + 0.165); place(R, r2, t0 + 0.165)
    place(L, bed, t0 + 0.045); place(R, bed, t0 + 0.045)
    L, R = filt(L, "lowpass", 5500, 2), filt(R, "lowpass", 5500, 2)
    L, R = room(L, R, rt=1.0, mix=0.3, lp=3500)
    return dark(L, R, 6500), t0


def tap():
    """Soft UI tap: damped 1.3/2.1 kHz tick + tiny noise + low body."""
    n = secs(0.06)
    x = 0.7 * osc(1300, n) * env(n, 0.0006, 0.008)
    x += 0.25 * osc(2100, n) * env(n, 0.0004, 0.004)
    x += filt(white(n), "bandpass", [2000, 5000], 2) * env(n, 0.0004, 0.002) * 0.5
    x += 0.45 * osc(170, n) * env(n, 0.001, 0.012)
    l, r = pan(x, 0.0)
    return dark(l, r, 7000), 0.0


def phone_rotate():
    """Phone rotating in from depth: slow pink-noise whoosh opening and closing
    with a low body swell (70->95 Hz) peaking with it."""
    d = 1.0
    n = secs(d)
    t = tvec(d)
    pk = 0.62
    shape = np.exp(-0.5 * ((t - pk) / 0.2) ** 2)
    shape *= np.clip(t / 0.05, 0, 1)
    fc = lambda tt: 220 + 1500 * np.exp(-0.5 * ((tt - pk) / 0.2) ** 2)
    nl, nr = pink(n), pink(n)
    al, ar = lp_sweep(nl, fc, 3), lp_sweep(nr, lambda tt: fc(tt) * 1.05, 3)
    al, ar = filt(al, "highpass", 140, 1), filt(ar, "highpass", 140, 1)
    body = osc(70 + 25 * t / d) + 0.3 * osc(2 * (70 + 25 * t / d))
    body *= shape ** 1.3 * 0.35
    p = 0.4 - 0.5 * t / d
    l = al * shape * 1.6 * np.cos((p + 1) * np.pi / 4) + body
    r = ar * shape * 1.6 * np.sin((p + 1) * np.pi / 4) + body
    l, r = room(l, r, rt=0.5, mix=0.2, lp=3000)
    return dark(l, r, 6000), pk


def message_pop():
    """Soft bubble pop: fast upward sine sweep with a rounded body, tiny tick."""
    d = 0.16
    n = secs(d)
    t = tvec(d)
    f = 380 + 720 * (1 - np.exp(-t / 0.018))
    x = osc(f) * env(n, 0.002, 0.035)
    x += 0.25 * osc(2 * f) * env(n, 0.001, 0.015)
    x += filt(white(n), "bandpass", [1500, 4000], 2) * env(n, 0.0004, 0.002) * 0.25
    buf = np.zeros(n)
    place(buf, x, 0.003)
    l, r = pan(buf, 0.0)
    l, r = room(l, r, rt=0.2, mix=0.15, lp=4000)
    return dark(l, r, 6500), 0.003


def tick(f=1500, n=None, g=1.0):
    n = n or secs(0.04)
    x = 0.6 * osc(f, n) * env(n, 0.0004, 0.003)
    x += 0.3 * osc(f * 0.47, n) * env(n, 0.0006, 0.004)
    x += filt(white(n), "bandpass", [2200, 5200], 2) * env(n, 0.0003, 0.0015) * 0.35
    return x * g


def number_tick():
    x = tick()
    l, r = pan(x, 0.0)
    return dark(l, r, 7000), 0.0


def number_roll():
    """~1.2 s of ticks: accelerating then decelerating, last tick lands."""
    d = 1.2
    # tick rate (Hz) along the roll: 7 -> 34 -> 6
    times, tt = [], 0.0
    while tt < 1.12:
        times.append(tt)
        u = tt / 1.12
        rate = 7 + 28 * np.sin(np.pi * u) ** 1.5
        tt += 1.0 / rate
    times[-1] = max(times[-1], 1.1)
    n = secs(d) + secs(0.05)
    L, R = np.zeros(n), np.zeros(n)
    for i, at in enumerate(times):
        last = i == len(times) - 1
        f = 1450 * (1 + rng.uniform(-0.03, 0.03)) * (0.9 if last else 1.0)
        g = (1.25 if last else rng.uniform(0.75, 0.95))
        x = tick(f, secs(0.06 if last else 0.04), g)
        if last:
            x += 0.3 * osc(f * 0.5, len(x)) * env(len(x), 0.001, 0.02)
        else:
            x = filt(x, "highpass", 400, 2)
        p = 0.12 * np.sin(i * 1.7)
        xl, xr = pan(x, p)
        place(L, xl, at); place(R, xr, at)
    L, R = room(L, R, rt=0.25, mix=0.08, lp=4000)
    return dark(L, R, 7000), times[-1]


def lockup_swell():
    """Final logo lockup: 1.5 s swell (opening noise + rising pad) into a warm
    low D major chord bloom with a soft sub landing at t = 1.5 s."""
    land = 1.5
    d = 2.9
    n = secs(d)
    L, R = np.zeros(n), np.zeros(n)
    # swell
    m = secs(land)
    u = np.linspace(0, 1, m)
    fc = lambda tt: 180 * (14 ** (np.clip(tt / land, 0, 1) ** 1.7))
    al, ar = lp_sweep(pink(m), fc, 2), lp_sweep(pink(m), lambda tt: fc(tt) * 1.05, 2)
    al, ar = filt(al, "highpass", 150, 1), filt(ar, "highpass", 150, 1)
    f0 = 146.83 * 2 ** (5 / 12 * u ** 2 - 5 / 12)   # A2 -> D3 glide
    ph = 2 * np.pi * np.cumsum(f0) / SR
    pad = 0.5 * np.sin(ph) + 0.25 * np.sin(1.5 * ph) + 0.15 * np.sin(2 * ph)
    amp = u ** 2.4
    sl = (0.9 * al + 0.35 * pad) * amp
    sr = (0.9 * ar + 0.35 * pad) * amp
    k = secs(0.03)
    sl[-k:] *= np.linspace(1, 0.3, k); sr[-k:] *= np.linspace(1, 0.3, k)
    place(L, sl, 0); place(R, sr, 0)
    # bloom: D2 A2 D3 F#3 A3, saw-ish partials, low-passed
    b = n - secs(land)
    tb = np.arange(b) / SR
    chord = np.zeros(b)
    for f, g in ((73.42, 0.6), (110.0, 0.45), (146.83, 0.4), (185.0, 0.3), (220.0, 0.25), (293.66, 0.12)):
        det = 1 + rng.uniform(-0.002, 0.002)
        for h in range(1, 6):
            chord += g / h ** 1.4 * osc(f * det * h, b)
    chord = filt(chord, "lowpass", 900, 2) * env(b, 0.012, 0.75) * 0.32
    sub = osc(48 + 25 * np.exp(-tb / 0.03))
    sub *= env(b, 0.003, 0.22) * 0.8
    glow = filt(pink(b), "lowpass", 1200, 2) * env(b, 0.006, 0.12) * 0.25
    cl, cr = pan(chord, -0.3)[0], pan(chord, 0.3)[1]
    place(L, cl + sub + glow, land); place(R, cr + sub + glow, land)
    L, R = room(L, R, rt=1.4, mix=0.3, lp=2500)
    return dark(L, R, 6000), land


def impact_low():
    """Sub boom for hard cuts: 55->32 Hz pitch drop, soft low thump noise,
    gentle saturation so it reads on small speakers."""
    d = 1.2
    n = secs(d)
    t = tvec(d)
    x = osc(32 + 40 * np.exp(-t / 0.04)) * env(n, 0.002, 0.32)
    x += filt(white(n), "lowpass", 220, 2) * env(n, 0.001, 0.06) * 2.5
    x = soft_clip(x, 1.8)
    x = filt(x, "lowpass", 1200, 2)
    buf = np.zeros(n)
    place(buf, x, 0.01)
    l, r = pan(buf, 0.0)
    l, r = room(l, r, rt=0.6, mix=0.15, lp=800)
    return dark(l, r, 4000), 0.01


def riser():
    """1.5 s riser: band-passed noise sweeping up + gliding pad, ends clean."""
    d = 1.5
    n = secs(d)
    u = np.linspace(0, 1, n)
    fc = lambda tt: 250 * (9 ** (np.clip(tt / d, 0, 1) ** 1.4))
    al, ar = lp_sweep(pink(n), fc, 3), lp_sweep(pink(n), lambda tt: fc(tt) * 1.04, 3)
    al, ar = filt(al, "highpass", 160, 1), filt(ar, "highpass", 160, 1)
    f0 = 220 * 2 ** (7 / 12 * u ** 2)
    ph = 2 * np.pi * np.cumsum(f0) / SR
    pad = 0.6 * np.sin(ph) + 0.2 * np.sin(2 * ph + 0.4 * np.sin(0.5 * ph))
    pad = filt(pad, "lowpass", 1200, 2)
    amp = u ** 2.2
    l = (1.3 * al + 0.22 * pad) * amp
    r = (1.3 * ar + 0.22 * pad) * amp
    k = secs(0.025)
    l[-k:] *= np.linspace(1, 0, k); r[-k:] *= np.linspace(1, 0, k)
    l, r = dark(l, r, 6000)
    return [l, r], d


# ---------------------------------------------------------------- output
KW = [signal.tf2sos([1.53512485958697, -2.69169618940638, 1.19839281085285],
                    [1.0, -1.69065929318241, 0.73248077421585])[0],
      signal.tf2sos([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621])[0]]


def loudness(st):
    """Max momentary loudness (400 ms window, BS.1770 K-weighting), LUFS.
    Short clips are zero-padded to 400 ms, like ffmpeg's M meter."""
    win = secs(0.4)
    st = np.concatenate([st, np.zeros((win, 2))])
    ms = 0
    for c in range(2):
        y = signal.sosfilt(np.array(KW), st[:, c])
        ms = ms + np.convolve(y ** 2, np.ones(win) / win, "valid")
    return float(-0.691 + 10 * np.log10(ms.max() + 1e-12))


def centroid(st):
    x = st.mean(1)
    S = np.abs(np.fft.rfft(x * np.hanning(len(x))))
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return float((S * f).sum() / (S.sum() + 1e-12)), float(
        10 * np.log10((S[f > 8000] ** 2).sum() / ((S ** 2).sum() + 1e-12) + 1e-12))


def finish(name, lr, sync, lead=None, tail_db=-60, end_clean=False):
    l, r = (np.asarray(v, float) for v in lr)
    st = np.stack([l, r], 1)
    st /= np.abs(st).max() + 1e-12
    a = np.abs(st).max(1)
    on = np.argmax(a > 10 ** (-50 / 20))
    off = len(a) - np.argmax(a[::-1] > 10 ** (tail_db / 20))
    if lead is not None:            # keep a fixed pre-roll before the onset
        start = max(on - secs(lead), 0)
    else:
        start = on
    if end_clean:
        off = len(a)
    st = st[start:off].copy()
    sync = max(sync - start / SR, 0.0)
    fi, fo = secs(0.005), secs(0.008 if end_clean else 0.01)
    if lead is None and start > 0:
        st[:fi] *= np.linspace(0, 1, fi)[:, None]
    st[-fo:] *= np.linspace(1, 0, fo)[:, None]
    st *= 10 ** (PEAK_DB / 20) / np.abs(st).max()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f64le", "-ar", str(SR), "-ac", "2", "-i", "-",
                    "-c:a", "pcm_s24le", os.path.join(OUT, name)], input=st.astype(np.float64).tobytes(), check=True)
    return st, round(sync, 3)


# per-class mix targets (max momentary LUFS once the suggested gain is applied)
CLASS_TARGET = {"micro": -30, "tonal": -28, "air": -28, "hit": -24, "hero": -22, "bloom": -22}

SPECS = [
    # file, builder, class, description, lead (s) or None, end_clean
    ("node_ping.wav", lambda: node_ping(880.0), "tonal",
     "Soft glassy FM ping (A5) for a node lighting up; D-major pentatonic set with _2/_3.", 0.0, False),
    ("node_ping_2.wav", lambda: node_ping(739.99), "tonal",
     "Node ping variant, F#5 (lower). Alternate with node_ping / node_ping_3 for runs of nodes.", 0.0, False),
    ("node_ping_3.wav", lambda: node_ping(987.77), "tonal",
     "Node ping variant, B5 (higher).", 0.0, False),
    ("thread_zip.wav", thread_zip, "air",
     "Light thread drawing between nodes: rising filtered-noise zip with a faint tonal glide; sync = arrival.", None, False),
    ("glass_whoosh.wav", lambda: glass_whoosh(0.7), "air",
     "Frosted glass card passing by: band-passed doppler whoosh, faint shimmer, L->R; sync = pass peak.", None, False),
    ("glass_whoosh_short.wav", lambda: glass_whoosh(0.4), "air",
     "Shorter glass card whoosh for quick card moves; sync = pass peak.", None, False),
    ("stamp_thunk.wav", stamp_thunk, "hit",
     "Rubber stamp landing: low thud + paper slap; sync = contact frame.", 0.02, False),
    ("shatter.wav", lambda: shatter(True), "hero",
     "Hero glass/thread shatter for a rejected link: low impact, granular crunch, glass particles + dark tail.", 0.02, False),
    ("shatter_short.wav", lambda: shatter(False), "hero",
     "Tighter shatter with almost no tail, for fast cuts.", 0.02, False),
    ("path_lock.wav", path_lock, "tonal",
     "Path complete: soft latch click then warm two-note D->F# major chime; chime notes at +0.045/+0.165 s after sync.", 0.02, False),
    ("tap.wav", tap, "micro",
     "Soft UI tap for on-screen button presses.", 0.0, False),
    ("phone_rotate.wav", phone_rotate, "air",
     "Phone rotating in from depth: slow whoosh with low body swell; sync = settle/peak.", None, False),
    ("message_pop.wav", message_pop, "micro",
     "Soft bubble pop for a message appearing.", 0.003, False),
    ("number_tick.wav", number_tick, "micro",
     "Single soft counter tick.", 0.0, False),
    ("number_roll.wav", number_roll, "micro",
     "Counter roll: ticks accelerate then decelerate, final tick lands at sync.", 0.0, False),
    ("lockup_swell.wav", lockup_swell, "bloom",
     "Final logo lockup: swell into a warm low D-major chord bloom with soft sub; sync = landing.", 3.0, False),
    ("impact_low.wav", impact_low, "hit",
     "Sub boom for hard cuts (needs decent speakers/headphones).", 0.01, False),
    ("riser.wav", riser, "air",
     "1.5 s riser ending clean; align the END (sync) with the cut.", None, True),
]


def main(only=None):
    os.makedirs(OUT, exist_ok=True)
    index = []
    for fname, fn, cls, desc, lead, end_clean in SPECS:
        if only and fname not in only:
            continue
        lr, sync = fn()
        st, sync = finish(fname, lr, sync, lead=lead, end_clean=end_clean)
        if end_clean:
            sync = round(len(st) / SR, 3)
        lu = loudness(st)
        c, hf = centroid(st)
        gain = round(CLASS_TARGET[cls] - lu)
        index.append({"file": fname, "duration": round(len(st) / SR, 3), "description": desc,
                      "sync": sync, "suggested_gain_db": gain})
        print(f"{fname:24s} {len(st)/SR:5.2f}s sync {sync:5.3f} peak {20*np.log10(np.abs(st).max()):5.1f} dBFS "
              f"M-max {lu:6.1f} LUFS centroid {c:6.0f} Hz >8k {hf:6.1f} dB gain {gain:+d}")
    if not only:
        with open(os.path.join(OUT, "index.json"), "w") as f:
            json.dump(index, f, indent=2)
            f.write("\n")


if __name__ == "__main__":
    import sys
    main(sys.argv[1:] or None)
