#!/usr/bin/env python3
"""Listening proxy: send labelled audio clips to an audio-capable LLM via
OpenRouter and ask it to rank / check them.

Usage: judge.py MODEL "prompt" clip1 [clip2 ...]
"""
import base64, json, os, sys, urllib.request

sys.path.insert(0, os.path.dirname(__file__))


def api_key():
    if os.environ.get("OPENROUTER_API_KEY"):
        return os.environ["OPENROUTER_API_KEY"]
    env = os.path.join(os.path.dirname(__file__), *[".."] * 6, ".env.local")
    for line in open(os.path.normpath(env)):
        if line.startswith("OPENROUTER_API_KEY="):
            return line.split("=", 1)[1].strip().strip('"')


model, prompt, *clips = sys.argv[1:]
content = [{"type": "text", "text": prompt}]
for i, c in enumerate(clips):
    fmt = c.rsplit(".", 1)[1]
    content.append({"type": "text", "text": f"Clip {chr(65 + i)}:"})
    content.append({"type": "input_audio", "input_audio": {
        "data": base64.b64encode(open(c, "rb").read()).decode(), "format": fmt}})
body = {"model": model, "messages": [{"role": "user", "content": content}]}
req = urllib.request.Request(
    "https://openrouter.ai/api/v1/chat/completions",
    data=json.dumps(body).encode(),
    headers={"Authorization": "Bearer " + api_key(), "Content-Type": "application/json"})
with urllib.request.urlopen(req, timeout=300) as r:
    d = json.load(r)
for i, c in enumerate(clips):
    print(f"Clip {chr(65 + i)} = {os.path.basename(c)}")
print(d["choices"][0]["message"]["content"])
print("usage:", d.get("usage", {}).get("cost"))
