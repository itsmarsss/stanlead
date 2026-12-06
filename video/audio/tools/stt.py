#!/usr/bin/env python3
"""Verbatim check: transcribe clips via OpenRouter /api/v1/audio/transcriptions.

Usage: stt.py MODEL clip [clip ...]   -> prints "clip<TAB>transcript"
"""
import json, os, sys, uuid, urllib.request, urllib.error


def api_key():
    if os.environ.get("OPENROUTER_API_KEY"):
        return os.environ["OPENROUTER_API_KEY"]
    env = os.path.join(os.path.dirname(__file__), *[".."] * 6, ".env.local")
    for line in open(os.path.normpath(env)):
        if line.startswith("OPENROUTER_API_KEY="):
            return line.split("=", 1)[1].strip().strip('"')


def transcribe(model, path, words=False):
    """Return the transcript text, or (with words=True) the full verbose JSON
    including word timestamps."""
    b = uuid.uuid4().hex
    parts = []
    fields = [("model", model), ("response_format", "verbose_json" if words else "json"), ("language", "en")]
    if words:
        fields.append(("timestamp_granularities[]", "word"))
    for k, v in fields:
        parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    ctype = "audio/mpeg" if path.endswith(".mp3") else "audio/wav"
    parts.append(f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="{os.path.basename(path)}"\r\nContent-Type: {ctype}\r\n\r\n'.encode()
                 + open(path, "rb").read() + b"\r\n")
    parts.append(f"--{b}--\r\n".encode())
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/audio/transcriptions", data=b"".join(parts),
        headers={"Authorization": "Bearer " + api_key(),
                 "Content-Type": f"multipart/form-data; boundary={b}"})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            d = json.load(r)
            return d if words else d.get("text", "").strip()
    except urllib.error.HTTPError as e:
        return "ERROR " + e.read().decode()[:300]


if __name__ == "__main__":
    model, *clips = sys.argv[1:]
    for c in clips:
        print(os.path.basename(c), transcribe(model, c), sep="\t")
