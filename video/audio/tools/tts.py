#!/usr/bin/env python3
"""Generate one TTS take via OpenRouter /api/v1/audio/speech (ElevenLabs etc).

Usage: tts.py MODEL VOICE SPEED OUT_BASENAME "text"
Writes OUT_BASENAME.mp3 and OUT_BASENAME.words.json (word timestamps, raw).
"""
import base64, json, os, sys, urllib.request

def api_key():
    if os.environ.get("OPENROUTER_API_KEY"):
        return os.environ["OPENROUTER_API_KEY"]
    env = os.path.join(os.path.dirname(__file__), *[".."] * 6, ".env.local")
    for line in open(os.path.normpath(env)):
        if line.startswith("OPENROUTER_API_KEY="):
            return line.split("=", 1)[1].strip().strip('"')
    raise SystemExit("no OPENROUTER_API_KEY")

model, voice, speed, out, text = sys.argv[1:6]
instructions = sys.argv[6] if len(sys.argv) > 6 else None
body = {"model": model, "input": text, "voice": voice}
if float(speed) != 1.0:
    body["speed"] = float(speed)
if model.startswith("elevenlabs/"):
    body["timestamp_granularities"] = ["word"]
else:
    body["response_format"] = "wav"
if instructions:
    body["instructions"] = instructions
req = urllib.request.Request(
    "https://openrouter.ai/api/v1/audio/speech",
    data=json.dumps(body).encode(),
    headers={
        "Authorization": "Bearer " + api_key(),
        "Content-Type": "application/json",
    },
)
with urllib.request.urlopen(req, timeout=180) as r:
    raw = r.read()
    ctype = r.headers.get("Content-Type", "")
if "json" in ctype:
    d = json.loads(raw)
    ext = "mp3" if "mpeg" in d.get("media_type", "audio/mpeg") else "wav"
    open(out + "." + ext, "wb").write(base64.b64decode(d["audio"]))
else:
    d = {}
    ext = "wav" if ("wav" in ctype or raw[:4] == b"RIFF") else ("mp3" if "mpeg" in ctype else "pcm")
    open(out + "." + ext, "wb").write(raw)
json.dump({"model": model, "voice": voice, "speed": float(speed), "text": text,
           "words": d.get("words", [])}, open(out + ".words.json", "w"), indent=1)
print(out, ext, "ok", len(d.get("words", [])), "words")
