#!/usr/bin/env python3
"""Turn chosen raw TTS takes into the delivered VO set.

Usage: process.py TAKES_DIR [ID=take ...]   (default take 1 for every shot)
  e.g. python3 video/audio/tools/process.py video/audio/tools/takes/el_v4_eric
  (raw takes: tools/gen_takes.py el_v4_eric tools/takes 1; QA: tools/verify.py)

For each shot in lines.json:
  - decode to 48 kHz mono
  - breathing room: at punctuation, if the take already has a real silent gap
    there, lengthen it to a minimum (sentence 0.42 s, colon 0.32 s, comma 0.20 s).
    Only silence is inserted inside existing silence; no speech is stretched.
  - trim to the speech with 80 ms head/tail (10 ms fades)
  - loudness-normalise to -16 LUFS integrated, limiter at -2 dBFS sample peak
  - shift the engine's word timestamps onto the final file
Writes ../vo/<ID>.wav, ../vo/timing.json and ../captions.srt.
"""
import json, os, re, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIO = os.path.dirname(HERE)
VO = os.path.join(AUDIO, "vo")
PAD = 0.08
TARGET = -16.0
SR = 48000
FRAME = 0.005
MIN_PAUSE = {".": 0.42, "?": 0.42, "!": 0.42, ":": 0.32, ",": 0.20, ";": 0.25}
MAX_INSERT = 0.30


def sh(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, **kw)


def decode(path):
    r = sh(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"])
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def encode(x, path):
    sh(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
        "-c:a", "pcm_s24le", path], input=x.astype(np.float32).tobytes())


def lufs(path):
    r = sh(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128", "-f", "null", "-"], text=True)
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)[-1])


def silent_mask(x):
    n = int(FRAME * SR)
    f = x[: len(x) // n * n].reshape(-1, n)
    db = 20 * np.log10(np.sqrt((f ** 2).mean(1)) + 1e-9)
    return db < db.max() - 42


def longest_run(mask, a, b):
    """Longest run of True frames in mask[a:b] -> (start, end) frame idx or None."""
    best, cur = None, None
    for i in range(max(0, a), min(len(mask), b)):
        if mask[i]:
            cur = (cur[0], i + 1) if cur else (i, i + 1)
            if not best or cur[1] - cur[0] > best[1] - best[0]:
                best = cur
        else:
            cur = None
    return best


def srt_time(t):
    ms = int(round(t * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def to_sec(tin):
    m, s = tin.split(":")
    return int(m) * 60 + float(s)


def group(words, brk):
    out, cur = [], []
    for i, w in enumerate(words):
        cur.append(w)
        if brk(cur, i):
            out.append(cur); cur = []
    if cur:
        out.append(cur)
    return [{"text": " ".join(x["text"] for x in c), "start": c[0]["start"], "end": c[-1]["end"]} for c in out]


def cues(words, max_chars=42):
    """Caption cues: one per sentence; a sentence longer than max_chars is split
    recursively at the best point near its middle (punctuation preferred)."""
    def text(ws):
        return " ".join(x["text"] for x in ws)

    def split(ws):
        if len(text(ws)) <= max_chars or len(ws) < 2:
            return [ws]
        total = len(text(ws))
        best, score = 1, None
        for k in range(1, len(ws)):
            left = len(text(ws[:k]))
            sc = abs(left - total / 2) / total
            if ws[k - 1]["text"][-1] in ",:;":
                sc -= 0.30
            if ws[k]["text"].lower() in ("a", "the", "to", "of", "your", "who", "on", "with"):
                sc += 0.05
            if ws[k - 1]["text"].lower() in ("a", "the", "to", "of", "your", "who", "can", "on", "with", "and", "at", "by", "in", "for", "has", "prove", "must", "be"):
                sc += 0.15
            if score is None or sc < score:
                best, score = k, sc
        return split(ws[:best]) + split(ws[best:])

    sents, cur = [], []
    for w in words:
        cur.append(w)
        if w["text"][-1] in ".?!":
            sents.append(cur); cur = []
    if cur:
        sents.append(cur)
    out = [c for snt in sents for c in split(snt)]
    return [{"text": text(c), "start": c[0]["start"], "end": c[-1]["end"]} for c in out]


def sentences(words):
    return group(words, lambda cur, i: cur[-1]["text"][-1] in ".?!")


def build(raw, info):
    x = decode(raw)
    ew = [dict(w) for w in info["words"]]
    mask = silent_mask(x)
    fr = lambda t: int(t / FRAME)
    # 1) lengthen pauses at punctuation, inside real silence only
    inserts = []  # (sample position, n samples)
    for i, w in enumerate(ew[:-1]):
        p = w["text"].rstrip('"”’)')[-1:]
        if p not in MIN_PAUSE:
            continue
        run = longest_run(mask, fr(w["end"] - 0.15), fr(ew[i + 1]["start"] + 0.15))
        if not run or (run[1] - run[0]) * FRAME < 0.03:
            continue
        have = (run[1] - run[0]) * FRAME
        add = min(MAX_INSERT, MIN_PAUSE[p] - have)
        if add > 0.01:
            inserts.append((int((run[0] + run[1]) / 2 * FRAME * SR), int(add * SR)))
    pieces, last = [], 0
    for pos, n in inserts:
        pieces += [x[last:pos], np.zeros(n, np.float32)]
        last = pos
    pieces.append(x[last:])
    y = np.concatenate(pieces)

    def shift(t):
        s = int(t * SR)
        return (s + sum(n for pos, n in inserts if pos <= s)) / SR

    for w in ew:
        w["start"], w["end"] = shift(w["start"]), shift(w["end"])
    # 2) trim to speech + PAD
    m2 = silent_mask(y)
    voiced = np.where(~m2)[0]
    head = max(0.0, voiced[0] * FRAME - PAD)
    tail = min(len(y) / SR, (voiced[-1] + 1) * FRAME + PAD)
    y = y[int(head * SR):int(tail * SR)].copy()
    fi, fo = int(0.01 * SR), int(0.02 * SR)
    y[:fi] *= np.linspace(0, 1, fi)
    y[-fo:] *= np.linspace(1, 0, fo)
    for w in ew:
        w["start"], w["end"] = w["start"] - head, w["end"] - head
    return y, ew, sum(n for _, n in inserts) / SR


def normalise_write(y, out):
    """Write float mono y to out as 48 kHz 24-bit WAV at TARGET LUFS (limiter -2 dBFS)."""
    tmp = out + ".tmp.wav"
    encode(y, tmp)
    gain = TARGET - lufs(tmp)
    for _ in range(4):  # limiter shaves a little loudness; iterate the make-up gain
        sh(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-af",
            f"volume={gain:.2f}dB,alimiter=limit=0.79:level=false:attack=2:release=60",
            "-ar", str(SR), "-c:a", "pcm_s24le", out])
        err = TARGET - lufs(out)
        if abs(err) < 0.1:
            break
        gain += err
    os.remove(tmp)


def shot_entry(l, words, dur, **extra):
    script_words = l["text"].split()
    shot = {"id": l["id"], "file": f"vo/{l['id']}.wav", "script_in": l["in"], "duration": round(dur, 3),
            "text": l["text"], "words_per_minute": round(len(script_words) / dur * 60)}
    shot.update(extra)
    shot.update({"sentences": sentences(words), "captions": cues(words), "words": words})
    return shot


def finish(shots, engine, voice, timestamps_desc):
    """Place shots for the SRT, write vo/timing.json and captions.srt, print a summary."""
    srt, n, prev_end = [], 1, -1.0
    for shot in shots:
        base = max(to_sec(shot["script_in"]), prev_end + 0.3)
        shot["srt_start"] = round(base, 3)
        prev_end = base + shot["duration"]
        caps = shot["captions"]
        for j, c in enumerate(caps):
            end = c["end"] + 0.25
            if j + 1 < len(caps):
                end = min(end, caps[j + 1]["start"] - 0.02)
            srt.append(f"{n}\n{srt_time(base + c['start'])} --> {srt_time(base + end)}\n{c['text']}\n")
            n += 1
    warnings = []
    for a, b in zip(shots, shots[1:]):
        endt = to_sec(a["script_in"]) + a["duration"]
        if endt > to_sec(b["script_in"]) - 0.2:
            warnings.append(f"{a['id']} VO ends at {endt:.2f}s, within 0.2 s of / after {b['id']} in-time {b['script_in']}")
    total = round(sum(s["duration"] for s in shots), 2)
    timing = {
        "engine": engine, "voice": voice, "sample_rate": SR, "channels": 1, "format": "WAV PCM 24-bit",
        "loudness_target_lufs": TARGET, "head_tail_pad_s": PAD,
        "timestamps": timestamps_desc,
        "total_vo_seconds": total,
        "srt_assumption": "captions.srt places each shot at its script.md v2 in-time, or 0.3 s after the previous VO ends if that is later (shot.srt_start); re-time in the editor if shots move",
        "overlap_warnings": warnings,
        "shots": shots,
    }
    json.dump(timing, open(os.path.join(VO, "timing.json"), "w"), indent=1)
    open(os.path.join(AUDIO, "captions.srt"), "w").write("\n".join(srt))
    for s in shots:
        print(s["id"], s["duration"], s["words_per_minute"], "wpm")
    print("total", total, "warnings", warnings)


def main():
    takes = sys.argv[1]
    pick = dict(a.split("=") for a in sys.argv[2:])
    lines = json.load(open(os.path.join(HERE, "lines.json")))
    os.makedirs(VO, exist_ok=True)
    shots, meta = [], None
    for l in lines:
        sid = l["id"]
        t = pick.get(sid, "1")
        raw = os.path.join(takes, f"{sid}_t{t}.mp3")
        info = json.load(open(os.path.join(takes, f"{sid}_t{t}.words.json")))
        meta = meta or {"model": info["model"], "voice": info["voice"]}
        y, ew, added = build(raw, info)
        normalise_write(y, os.path.join(VO, f"{sid}.wav"))
        dur = len(y) / SR
        script_words = l["text"].split()
        if len(ew) != len(script_words):
            raise SystemExit(f"{sid}: word count mismatch {len(ew)} vs {len(script_words)}")
        words = []
        for sw, w in zip(script_words, ew):
            s0 = round(min(max(0.0, w["start"]), dur), 3)
            words.append({"text": sw, "start": s0, "end": round(min(max(s0, w["end"]), dur), 3)})
        shots.append(shot_entry(l, words, dur, source_take=f"{sid}_t{t}", pause_added_s=round(added, 2)))
    finish(shots, f"ElevenLabs via OpenRouter /api/v1/audio/speech ({meta['model']})", meta["voice"],
           "word-level from the TTS engine's alignment, shifted onto the final trimmed file; seconds from file start")


if __name__ == "__main__":
    main()
