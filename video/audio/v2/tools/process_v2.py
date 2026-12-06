#!/usr/bin/env python3
"""v2 VO build: v1's process.py pipeline pointed at video/audio/v2/.

Usage:
  process_v2.py verify VOICE            STT-check every take in tools/takes/VOICE (Scribe v2)
  process_v2.py build VOICE [ID=take]   write v2/vo/<ID>.wav, v2/vo/timing.json, v2/captions.srt

Same pipeline and timing.json schema as v1 (48 kHz mono 24-bit, -16 LUFS,
80 ms head/tail, punctuation pauses lengthened only inside real silence).
"""
import difflib, glob, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(V2, "..", "tools"))
import process as P  # noqa: E402
import stt  # noqa: E402

P.AUDIO = V2
P.VO = os.path.join(V2, "vo")
LINES = os.path.join(HERE, "lines.json")
NUM = {"29": "twenty nine", "38": "thirty eight"}


def norm(t):
    t = t.lower().replace("recognize", "recognise").replace("stan lead", "stanlead")
    for k, v in NUM.items():
        t = t.replace(k, v)
    return re.sub(r"[^a-z0-9' ]+", " ", t.replace("-", " ")).split()


def dur(p):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p],
                                capture_output=True, text=True).stdout)


def verify(voice):
    lines = json.load(open(LINES))
    rep = {}
    for l in lines:
        for f in sorted(glob.glob(os.path.join(HERE, "takes", voice, f"{l['id']}_t*.mp3"))):
            heard = stt.transcribe("elevenlabs/scribe-v2", f)
            r = difflib.SequenceMatcher(a=norm(l["text"]), b=norm(heard)).ratio()
            rep[os.path.basename(f)] = {"dur": round(dur(f), 2), "match": round(r, 3), "heard": heard}
            print(os.path.basename(f), f"{dur(f):.2f}s", f"match={r:.2f}", heard, sep="\t")
    json.dump(rep, open(os.path.join(HERE, "takes", voice, "report.json"), "w"), indent=1)


def build(voice, pick):
    lines = json.load(open(LINES))
    os.makedirs(P.VO, exist_ok=True)
    takes = os.path.join(HERE, "takes", voice)
    shots, meta = [], None
    for l in lines:
        sid, t = l["id"], pick.get(l["id"], "1")
        info = json.load(open(os.path.join(takes, f"{sid}_t{t}.words.json")))
        meta = meta or info
        y, ew, added = P.build(os.path.join(takes, f"{sid}_t{t}.mp3"), info)
        P.normalise_write(y, os.path.join(P.VO, f"{sid}.wav"))
        d = len(y) / P.SR
        sw = l["text"].split()
        if len(ew) != len(sw):
            raise SystemExit(f"{sid}: word count mismatch {len(ew)} vs {len(sw)}")
        words = []
        for s, w in zip(sw, ew):
            s0 = round(min(max(0.0, w["start"]), d), 3)
            words.append({"text": s, "start": s0, "end": round(min(max(s0, w["end"]), d), 3)})
        shots.append(P.shot_entry(l, words, d, source_take=f"{voice}/{sid}_t{t}", pause_added_s=round(added, 2)))
    P.finish(shots, f"ElevenLabs via OpenRouter /api/v1/audio/speech ({meta['model']})", meta["voice"],
             "word-level from the TTS engine's alignment, shifted onto the final trimmed file; seconds from file start")


if __name__ == "__main__":
    cmd, voice, *rest = sys.argv[1:]
    if cmd == "verify":
        verify(voice)
    else:
        build(voice, dict(a.split("=") for a in rest))
