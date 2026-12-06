#!/usr/bin/env python3
"""Generate one take per v2 line for one voice (ElevenLabs v4 via OpenRouter).

Usage: gen.py VOICE [SPEED] [TAKE] [IDS]   -> v2/tools/takes/<VOICE>/<ID>_t<TAKE>.mp3 + .words.json
"""
import concurrent.futures as cf, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
TTS = os.path.join(HERE, "..", "..", "tools", "tts.py")
voice = sys.argv[1]
speed = sys.argv[2] if len(sys.argv) > 2 else "1.0"
take = sys.argv[3] if len(sys.argv) > 3 else "1"
only = sys.argv[4].split(",") if len(sys.argv) > 4 else None
out = os.path.join(HERE, "takes", voice)
os.makedirs(out, exist_ok=True)
lines = [l for l in json.load(open(os.path.join(HERE, "lines.json"))) if not only or l["id"] in only]


def one(l):
    r = subprocess.run(["python3", TTS, "elevenlabs/eleven-v4", voice, speed,
                        os.path.join(out, f"{l['id']}_t{take}"), l["text"]], capture_output=True, text=True)
    return (r.stdout + r.stderr).strip().splitlines()[-1]


with cf.ThreadPoolExecutor(5) as ex:
    for r in ex.map(one, lines):
        print(r)
