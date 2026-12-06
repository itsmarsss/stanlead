#!/usr/bin/env python3
"""Deck-walkthrough VO: one wav per deck step (ElevenLabs v4 "matilda" via OpenRouter).

Usage: make.py [gen] [build]   (default both). Reads lines.json; writes takes/, vo/D<deck>-s<step>.wav,
steps.json (ordered, for pacing) and timing.json (v1 timing.json schema; script_in = "0:00").
"""
import concurrent.futures as cf, difflib, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.join(HERE, "..", "tools")
sys.path.insert(0, TOOLS)
import process as P  # noqa: E402
import stt  # noqa: E402

P.AUDIO = HERE
P.VO = os.path.join(HERE, "vo")
TAKES = os.path.join(HERE, "takes")
lines = json.load(open(os.path.join(HERE, "lines.json")))
for l in lines:
    l["id"] = f"D{l['deck']:02d}-s{l['step']}"
    l["in"] = "0:00"


def gen(l):
    r = subprocess.run(["python3", os.path.join(TOOLS, "tts.py"), "elevenlabs/eleven-v4", "matilda", "1.0",
                        os.path.join(TAKES, l["id"]), l["text"]], capture_output=True, text=True)
    return (r.stdout + r.stderr).strip().splitlines()[-1]


def norm(t):
    t = t.lower().replace("recognize", "recognise").replace("stan lead", "stanlead").replace("29", "twenty nine").replace("9", "nine")
    return re.sub(r"[^a-z0-9 ]+", " ", t.replace("-", " ").replace("'", "")).split()


def build(l):
    info = json.load(open(os.path.join(TAKES, l["id"] + ".words.json")))
    y, ew, added = P.build(os.path.join(TAKES, l["id"] + ".mp3"), info)
    out = os.path.join(P.VO, l["id"] + ".wav")
    P.normalise_write(y, out)
    d = len(y) / P.SR
    sw = l["text"].split()
    if len(ew) != len(sw):
        raise SystemExit(f"{l['id']}: word count mismatch {len(ew)} vs {len(sw)}")
    words = []
    for s, w in zip(sw, ew):
        s0 = round(min(max(0.0, w["start"]), d), 3)
        words.append({"text": s, "start": s0, "end": round(min(max(s0, w["end"]), d), 3)})
    heard = stt.transcribe("elevenlabs/scribe-v2", out)
    ratio = difflib.SequenceMatcher(a=norm(l["text"]), b=norm(heard)).ratio()
    shot = P.shot_entry(l, words, d, source_take=l["id"], pause_added_s=round(added, 2))
    shot.update({"deck": l["deck"], "step": l["step"], "stt": heard, "stt_match": round(ratio, 3)})
    return shot


if __name__ == "__main__":
    todo = sys.argv[1:] or ["gen", "build"]
    os.makedirs(TAKES, exist_ok=True)
    os.makedirs(P.VO, exist_ok=True)
    spoken = [l for l in lines if l["text"].strip()]
    if "gen" in todo:
        with cf.ThreadPoolExecutor(8) as ex:
            for r in ex.map(gen, spoken):
                print(r)
    if "build" in todo:
        with cf.ThreadPoolExecutor(6) as ex:
            shots = {s["id"]: s for s in ex.map(build, spoken)}
        steps = []
        for l in lines:
            s = shots.get(l["id"])
            steps.append({"deck": l["deck"], "step": l["step"], "file": f"vo/{l['id']}.wav" if s else None,
                          "text": l["text"], "dur": s["duration"] if s else 0})
        json.dump(steps, open(os.path.join(HERE, "steps.json"), "w"), indent=1)
        ordered = [shots[l["id"]] for l in spoken]
        total = round(sum(s["duration"] for s in ordered), 2)
        timing = {"engine": "ElevenLabs via OpenRouter /api/v1/audio/speech (elevenlabs/eleven-v4)", "voice": "matilda",
                  "sample_rate": P.SR, "channels": 1, "format": "WAV PCM 24-bit", "loudness_target_lufs": P.TARGET,
                  "head_tail_pad_s": P.PAD,
                  "timestamps": "word-level from the TTS engine's alignment, shifted onto the final trimmed file; seconds from file start",
                  "total_vo_seconds": total,
                  "srt_assumption": "none: shots are paced per deck step by steps.json; script_in is a placeholder",
                  "overlap_warnings": [], "shots": ordered}
        json.dump(timing, open(os.path.join(P.VO, "..", "timing.json"), "w"), indent=1)
        for s in ordered:
            flag = "" if s["stt_match"] >= 0.9 else "  <-- CHECK"
            print(s["id"], s["duration"], s["stt_match"], s["stt"], flag)
        print("total", total, "s;", sum(len(l["text"].split()) for l in spoken), "words")
