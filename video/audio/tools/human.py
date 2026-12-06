#!/usr/bin/env python3
"""Swap in human VO takes and rebuild timing.json + captions.srt.

1. Put takes in video/audio/vo/human/ named S01.wav, S02.wav ... (any of
   .wav/.m4a/.mp3/.aif works; only the shots you re-recorded are needed).
2. python3 video/audio/tools/human.py

Each take: mono 48 kHz, 80 Hz high-pass, trimmed to the speech with 80 ms
head/tail, loudness -16 LUFS, then written to vo/<ID>.wav (replacing the
scratch, which stays in vo/scratch/). Word timings come from an STT pass
(ElevenLabs Scribe v2 via OpenRouter) aligned to the locked script words, so
captions keep the script spelling. Shots without a human take keep the
scratch file and its timings. Prints a verbatim check per take.
"""
import difflib, glob, json, os, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np
import process as P
import stt

HUMAN = os.path.join(P.VO, "human")
SCRATCH = os.path.join(P.VO, "scratch")
NUM = {"215": "two hundred fifteen", "29": "twenty-nine", "3": "three", "4": "four", "9": "nine"}


def tok(w):
    w = NUM.get(w.strip(".,:;?!\"'"), w).replace("recognize", "recognise").replace("Recognize", "Recognise")
    return [t for t in "".join(c if c.isalnum() or c in "' " else " " for c in w.lower().replace("-", " ")).split() if t]


def align(script_words, stt_words):
    """Map each script word to a (start, end) using STT word times; unmatched
    script words are interpolated between matched neighbours."""
    s_tok, s_idx = [], []
    for i, w in enumerate(script_words):
        for t in tok(w):
            s_tok.append(t); s_idx.append(i)
    h_tok, h_time = [], []
    for w in stt_words:
        ts = tok(w["word"])
        if not ts:
            continue
        span = (w["end"] - w["start"]) / len(ts)
        for k, t in enumerate(ts):
            h_tok.append(t); h_time.append((w["start"] + k * span, w["start"] + (k + 1) * span))
    times = [None] * len(script_words)
    sm = difflib.SequenceMatcher(a=s_tok, b=h_tok, autojunk=False)
    for blk in sm.get_matching_blocks():
        for k in range(blk.size):
            i = s_idx[blk.a + k]
            st, en = h_time[blk.b + k]
            times[i] = (min(st, times[i][0]), max(en, times[i][1])) if times[i] else (st, en)
    known = [i for i, t in enumerate(times) if t]
    if not known:
        raise SystemExit("STT matched nothing; check the take")
    for i, t in enumerate(times):
        if t:
            continue
        lo = max((k for k in known if k < i), default=None)
        hi = min((k for k in known if k > i), default=None)
        a = times[lo][1] if lo is not None else 0.0
        b = times[hi][0] if hi is not None else a + 0.3
        gap = [k for k in range(len(times)) if (lo is None or k > lo) and (hi is None or k < hi)]
        step = (b - a) / max(1, len(gap))
        j = gap.index(i)
        times[i] = (a + j * step, a + (j + 1) * step)
    return times, sm.ratio()


def main():
    lines = {l["id"]: l for l in json.load(open(os.path.join(HERE, "lines.json")))}
    old = json.load(open(os.path.join(P.VO, "timing.json")))
    old_shots = {s["id"]: s for s in old["shots"]}
    os.makedirs(SCRATCH, exist_ok=True)
    for f in glob.glob(os.path.join(P.VO, "S*.wav")):
        dst = os.path.join(SCRATCH, os.path.basename(f))
        if not os.path.exists(dst):
            shutil.copy2(f, dst)
    takes = {os.path.splitext(os.path.basename(f))[0].upper(): f
             for f in glob.glob(os.path.join(HUMAN, "S*.*"))}
    if not takes:
        raise SystemExit(f"no takes in {HUMAN}")
    shots = []
    for sid, l in lines.items():
        if sid not in takes:
            if sid in old_shots:
                shots.append(old_shots[sid])
            continue
        x = decode_hp(takes[sid])
        mask = P.silent_mask(x)
        voiced = np.where(~mask)[0]
        head = max(0.0, voiced[0] * P.FRAME - P.PAD)
        tail = min(len(x) / P.SR, (voiced[-1] + 1) * P.FRAME + P.PAD)
        y = x[int(head * P.SR):int(tail * P.SR)].copy()
        fi, fo = int(0.01 * P.SR), int(0.03 * P.SR)
        y[:fi] *= np.linspace(0, 1, fi)
        y[-fo:] *= np.linspace(1, 0, fo)
        out = os.path.join(P.VO, f"{sid}.wav")
        P.normalise_write(y, out)
        d = stt.transcribe("elevenlabs/scribe-v2", out, words=True)
        if isinstance(d, str):
            raise SystemExit(f"{sid}: STT failed: {d}")
        sw = l["text"].split()
        times, ratio = align(sw, [w for w in d.get("words", []) if w.get("type", "word") == "word"])
        dur = len(y) / P.SR
        words = [{"text": w, "start": round(max(0, a), 3), "end": round(min(dur, b), 3)} for w, (a, b) in zip(sw, times)]
        shots.append(P.shot_entry(l, words, dur, source_take=os.path.basename(takes[sid]) + " (human)"))
        flag = "OK" if ratio > 0.97 else "CHECK WORDING"
        print(f"{sid}: {dur:.2f}s match={ratio:.2f} {flag}  heard: {d.get('text', '')}")
    order = list(lines)
    shots.sort(key=lambda s: order.index(s["id"]))
    humans = sum(1 for s in shots if "(human)" in s.get("source_take", ""))
    P.finish(shots, f"{humans} human take(s); remaining shots: {old['engine']}",
             "human" if humans == len(shots) else f"mixed: human + {old['voice']}",
             "word-level; human takes timed by STT (ElevenLabs Scribe v2) aligned to the script words, scratch shots by the TTS engine; seconds from file start")


def decode_hp(path):
    r = P.sh(["ffmpeg", "-v", "error", "-i", path, "-af", "highpass=f=80", "-ac", "1", "-ar", str(P.SR), "-f", "f32le", "-"])
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


if __name__ == "__main__":
    main()
