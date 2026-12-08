#!/usr/bin/env python3
"""Build the example vouch (scratch TTS voice as "Jordan", labelled "example voice").

Usage: vouch.py [take.mp3]   (default: auditions/vouch_chris.mp3, ElevenLabs v4 "chris")
Writes v2/vouch-example.wav (48 kHz mono 24-bit, -16 LUFS) and v2/vouch-timing.json
(same shot schema as vo/timing.json, one shot with id "VOUCH").
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(V2, "..", "tools"))
import process as P  # noqa: E402
import stt  # noqa: E402

TEXT = ("Hey Maya, it's Jordan. Kay's the real deal. We did that panel together at Creator Week, "
        "and her audience really trusts her. You two should talk.")
raw = sys.argv[1] if len(sys.argv) > 1 else os.path.join(V2, "auditions", "vouch_chris.mp3")
info = json.load(open(raw.rsplit(".", 1)[0] + ".words.json"))
y, ew, added = P.build(raw, info)
out = os.path.join(V2, "vouch-example.wav")
P.normalise_write(y, out)
d = len(y) / P.SR
sw = TEXT.split()
assert len(sw) == len(ew), (len(sw), len(ew))
words = []
for s, w in zip(sw, ew):
    s0 = round(min(max(0.0, w["start"]), d), 3)
    words.append({"text": s, "start": s0, "end": round(min(max(s0, w["end"]), d), 3)})
shot = P.shot_entry({"id": "VOUCH", "in": "1:21.2", "text": TEXT}, words, d,
                    source_take=os.path.basename(raw), pause_added_s=round(added, 2), speaker="Jordan Park (fictional)",
                    label="example voice")
shot["file"] = "vouch-example.wav"
heard = stt.transcribe("elevenlabs/scribe-v2", out)
timing = {"engine": f"ElevenLabs via OpenRouter /api/v1/audio/speech ({info['model']})", "voice": info["voice"],
          "sample_rate": P.SR, "channels": 1, "format": "WAV PCM 24-bit", "loudness_target_lufs": P.TARGET,
          "head_tail_pad_s": P.PAD,
          "timestamps": "word-level from the TTS engine's alignment, shifted onto the final trimmed file; seconds from file start",
          "note": "Scratch TTS voice for the fictional Jordan Park; show the on-screen label 'example voice'. No real person's voice.",
          "stt_check": heard, "total_vo_seconds": round(d, 3), "shots": [shot]}
json.dump(timing, open(os.path.join(V2, "vouch-timing.json"), "w"), indent=1)
print(round(d, 3), "s", "| heard:", heard)
