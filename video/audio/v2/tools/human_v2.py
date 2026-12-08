#!/usr/bin/env python3
"""Swap in human VO takes for v2 (beat IDs B02..B11) and rebuild v2/vo/timing.json + v2/captions.srt.

1. Put takes in video/audio/v2/vo/human/ named B02.wav, B04.m4a ... (.wav/.m4a/.mp3/.aif;
   only the beats you re-recorded are needed).
2. python3 video/audio/v2/tools/human_v2.py

Each take: mono 48 kHz, 80 Hz high-pass, trimmed to the speech with 80 ms head/tail,
-16 LUFS (limiter -2 dBFS), written to v2/vo/<ID>.wav. The TTS scratch is copied to
v2/vo/scratch/ first (once). Word timings come from ElevenLabs Scribe v2 aligned to the
locked script words (captions keep the script spelling). Beats without a human take keep
the scratch file and timings. Prints a verbatim check per take.
"""
import glob, json, os, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(V2, "..", "tools"))
import numpy as np  # noqa: E402
import process as P  # noqa: E402
import stt  # noqa: E402
import human as H  # noqa: E402  (v1: align() and decode_hp())

P.AUDIO = V2
P.VO = os.path.join(V2, "vo")
HUMAN = os.path.join(P.VO, "human")
SCRATCH = os.path.join(P.VO, "scratch")
H.NUM.update({"29": "twenty-nine", "38": "thirty-eight"})


def main():
    lines = {l["id"]: l for l in json.load(open(os.path.join(HERE, "lines.json")))}
    old = json.load(open(os.path.join(P.VO, "timing.json")))
    old_shots = {s["id"]: s for s in old["shots"]}
    os.makedirs(SCRATCH, exist_ok=True)
    for f in glob.glob(os.path.join(P.VO, "B*.wav")):
        dst = os.path.join(SCRATCH, os.path.basename(f))
        if not os.path.exists(dst):
            shutil.copy2(f, dst)
    takes = {os.path.splitext(os.path.basename(f))[0].upper(): f for f in glob.glob(os.path.join(HUMAN, "B*.*"))}
    if not takes:
        raise SystemExit(f"no takes in {HUMAN}")
    shots = []
    for sid, l in lines.items():
        if sid not in takes:
            if sid in old_shots:
                old_shots[sid]["script_in"] = l["in"]
                shots.append(old_shots[sid])
            continue
        x = H.decode_hp(takes[sid])
        voiced = np.where(~P.silent_mask(x))[0]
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
        times, ratio = H.align(sw, [w for w in d.get("words", []) if w.get("type", "word") == "word"])
        dur = len(y) / P.SR
        words = [{"text": w, "start": round(max(0, a), 3), "end": round(min(dur, b), 3)} for w, (a, b) in zip(sw, times)]
        shots.append(P.shot_entry(l, words, dur, source_take=os.path.basename(takes[sid]) + " (human)"))
        print(f"{sid}: {dur:.2f}s match={ratio:.2f} {'OK' if ratio > 0.97 else 'CHECK WORDING'}  heard: {d.get('text', '')}")
    order = list(lines)
    shots.sort(key=lambda s: order.index(s["id"]))
    humans = sum(1 for s in shots if "(human)" in s.get("source_take", ""))
    P.finish(shots, f"{humans} human take(s); remaining beats: {old['engine']}",
             "human" if humans == len(shots) else f"mixed: human + {old['voice']}",
             "word-level; human takes timed by STT (ElevenLabs Scribe v2) aligned to the script words, scratch beats by the TTS engine; seconds from file start")


if __name__ == "__main__":
    main()
