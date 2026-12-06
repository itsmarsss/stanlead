#!/usr/bin/env python3
"""One continuous expressive take of the whole deck VO, split at step boundaries.

Usage: continuous.py gen MODEL VOICE        -> takes/cont_<voice>.mp3 (+ .words.json)
       continuous.py split VOICE            -> vo/D..-s..wav, steps.json, steps.meta.json, timing.json
"""
import json, os, re, shutil, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.join(HERE, "..", "tools")
sys.path.insert(0, TOOLS)
import process as P  # noqa: E402

P.VO = os.path.join(HERE, "vo")
# (deck, step, tagged text). Tags in [] are delivery directions, not spoken. "" = silent step.
SCRIPT = [
    (1, 0, "[warm] Your first brand deal is usually one friend away."),
    (1, 1, "StanLead helps you find that friend."),
    (2, 0, "Take Kay. She wants a brand deal, and Maya at Glow Recipe can say yes."),
    (2, 1, "So Kay sends a cold DM... it gets read, and that's it."),
    (2, 2, "[curious] But Kay knows Jordan. And Jordan knows Maya."),
    (3, 0, "Ask her who she knows, she'd blank. Show her a face? She'd know right away."),
    (3, 1, "So StanLead finds who can actually say yes, and Maya comes out on top."),
    (3, 2, "Then it maps the people around her, each one with a source."),
    (3, 3, "Kay spots Jordan, and taps."),
    (3, 4, "And now she's got real things to talk about, straight from the page."),
    (4, 0, "Most tools hand her a template."),
    (4, 1, "StanLead writes the ask in Kay's own voice, and she sends it herself."),
    (4, 2, "What it says about her gets checked,"),
    (4, 3, "so nothing made up slips through."),
    (5, 0, "[serious] And here's what we care about most: every link the AI suggests gets checked against its page."),
    (5, 1, "Quote on the page, both names right there? Verified."),
    (5, 2, "Just a surname? That doesn't count."),
    (5, 3, "And you see every rejection, with the reason. The AI suggests... [confident] the code decides."),
    (6, 0, "In our live runs, it threw out twenty-nine links,"),
    (6, 1, "and only the nine it could prove got drawn."),
    (8, 0, "[warm] So Kay sends Jordan a Path Card. He taps Intro,"),
    (8, 1, "records a quick voice note, and it lands with Maya, sources and all."),
    (8, 2, "[happy] And Maya books a call, right from Kay's Stan page."),
    (9, 0, "Don't want an app? Just text it."),
    (9, 1, "A minute later, your path is there."),
    (14, 0, "It works for any ask."),
    (14, 1, ""),
    (14, 2, "[warm] That's StanLead. Every link has a source, and a friend vouches for you."),
]
TAG = re.compile(r"\[[^\]]*\]\s*")


def clean(t):
    return TAG.sub("", t).strip()


def tagged_text(model):
    parts = [t for _, _, t in SCRIPT if t]
    txt = " ".join(parts)
    if "v3" not in model:
        txt = TAG.sub("", txt)
    return re.sub(r"\s+", " ", txt).strip()


def tok(w):
    return re.sub(r"[^a-z0-9]", "", w.lower())


def split(voice):
    base = os.path.join(HERE, "takes", f"cont_{voice}")
    info = json.load(open(base + ".words.json"))
    ws = [w for w in info["words"] if tok(w["text"]) and "[" not in w["text"] and "]" not in w["text"]]
    # map engine words to script words in order
    steps = [(d, s, clean(t)) for d, s, t in SCRIPT]
    script_words = [(i, w) for i, (_, _, t) in enumerate(steps) for w in t.split()]
    if len(ws) != len(script_words):
        print("WARN word count", len(ws), len(script_words))
    full = os.path.join(base + "_norm.wav")
    x = P.decode(base + ".mp3")
    P.encode(x, full)
    P.normalise_write(P.decode(full), full + ".n.wav")
    y = P.decode(full + ".n.wav")
    first, last = {}, {}
    for (i, sw), w in zip(script_words, ws):
        first.setdefault(i, w["start"])
        last[i] = w["end"]
    spoken = [i for i, (_, _, t) in enumerate(steps) if t]
    old = os.path.join(P.VO, "old2")
    os.makedirs(old, exist_ok=True)
    for f in os.listdir(P.VO):
        if f.endswith(".wav"):
            shutil.move(os.path.join(P.VO, f), os.path.join(old, f))
    out_steps, shots = [], []
    for i, (d, s, t) in enumerate(steps):
        sid = f"D{d:02d}-s{s}"
        if not t:
            out_steps.append({"deck": d, "step": s, "file": None, "text": "", "dur": 0})
            continue
        k = spoken.index(i)
        a = max(0.0, first[i] - 0.06)
        b = (first[spoken[k + 1]] - 0.06) if k + 1 < len(spoken) else min(len(y) / P.SR, last[i] + 0.5)
        seg = y[int(a * P.SR):int(b * P.SR)].copy()
        n = int(0.005 * P.SR)
        seg[:n] *= np.linspace(0, 1, n)
        seg[-n:] *= np.linspace(1, 0, n)
        P.encode(seg, os.path.join(P.VO, sid + ".wav"))
        dur = round(len(seg) / P.SR, 3)
        words = [{"text": sw, "start": round(w["start"] - a, 3), "end": round(w["end"] - a, 3)}
                 for (j, sw), w in zip(script_words, ws) if j == i]
        shots.append(P.shot_entry({"id": sid, "in": "0:00", "text": t}, words, dur, source_take=f"cont_{voice}",
                                  deck=d, step=s, speech_end=round(last[i] - a, 3)))
        out_steps.append({"deck": d, "step": s, "file": f"vo/{sid}.wav", "text": t, "dur": dur})
    json.dump(out_steps, open(os.path.join(HERE, "steps.json"), "w"), indent=1)
    total = round(sum(x["dur"] for x in out_steps), 3)
    json.dump({"continuous": True, "source_take": f"takes/cont_{voice}.mp3", "model": info["model"], "voice": voice,
               "note": "steps were cut from one continuous take; each dur includes the pause before the next step, so dwell = dur",
               "total_seconds": total}, open(os.path.join(HERE, "steps.meta.json"), "w"), indent=1)
    timing = {"engine": f"ElevenLabs via OpenRouter /api/v1/audio/speech ({info['model']}), one continuous take split per step",
              "voice": voice, "sample_rate": P.SR, "channels": 1, "format": "WAV PCM 24-bit",
              "loudness_target_lufs": P.TARGET, "head_tail_pad_s": 0.06, "continuous": True,
              "timestamps": "word-level from the TTS engine's alignment, relative to each step's segment start",
              "total_vo_seconds": total, "srt_assumption": "none: paced per step by steps.json",
              "overlap_warnings": [], "shots": shots}
    json.dump(timing, open(os.path.join(HERE, "timing.json"), "w"), indent=1)
    for st in out_steps:
        print(st["deck"], st["step"], st["dur"], st["text"])
    print("total", total, "s")


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "gen":
        model, voice = sys.argv[2:4]
        r = subprocess.run(["python3", os.path.join(TOOLS, "tts.py"), model, voice, "1.0",
                            os.path.join(HERE, "takes", f"cont_{voice}"), tagged_text(model)], capture_output=True, text=True)
        print((r.stdout + r.stderr)[-600:])
    else:
        split(sys.argv[2])
