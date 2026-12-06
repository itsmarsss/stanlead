#!/usr/bin/env python3
"""Generate N takes per VO line for one engine config, then STT-verify each.

Usage: gen_takes.py CFG OUTDIR NTAKES [SHOT,SHOT...]
CFG is a key of CONFIGS below. Writes OUTDIR/CFG/<ID>_t<n>.(mp3|wav) plus
.words.json, and OUTDIR/CFG/report.json with duration, wpm, transcript, match.
"""
import concurrent.futures as cf, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
INSTR = ("Read the text exactly as written, adding or dropping no words. "
         "You are the narrator of a calm, warm product launch video: confident, "
         "friendly and grounded, like a trusted peer explaining something useful. "
         "Measured, unhurried pace (about 140 words per minute), natural pauses at "
         "punctuation, a light smile in the voice, no hype, no salesy energy.")
CONFIGS = {
    "el_v4_eric": ("elevenlabs/eleven-v4", "eric", "1.0", None),
    "el_v3_chris": ("elevenlabs/eleven-v3", "chris", "0.95", None),
    "el_v2_matilda": ("elevenlabs/eleven-multilingual-v2", "matilda", "0.9", None),
    "gem_aoede": ("google/gemini-3.8-flash-tts", "Aoede", "1.0", INSTR),
}


def norm(t):
    t = t.lower().replace("recognize", "recognise").replace("standstore", "stan store")
    t = t.replace("stand store", "stan store").replace("stan's", "stan").replace("stand page", "stan page")
    t = t.replace("215", "two hundred fifteen").replace("29", "twenty nine")
    t = re.sub(r"[^a-z0-9' ]+", " ", t.replace("-", " "))
    return t.split()


def dur(p):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                 "-of", "csv=p=0", p], capture_output=True, text=True).stdout)


def main():
    cfg, outdir, n = sys.argv[1], sys.argv[2], int(sys.argv[3])
    only = sys.argv[4].split(",") if len(sys.argv) > 4 else None
    model, voice, speed, instr = CONFIGS[cfg]
    d = os.path.join(outdir, cfg)
    os.makedirs(d, exist_ok=True)
    lines = json.load(open(os.path.join(HERE, "lines.json")))
    jobs = [(l, t) for l in lines if not only or l["id"] in only for t in range(1, n + 1)]

    def one(job):
        l, t = job
        base = os.path.join(d, f"{l['id']}_t{t}")
        cmd = ["python3", os.path.join(HERE, "tts.py"), model, voice, speed, base, l["text"]]
        if instr:
            cmd.append(instr)
        for attempt in range(3):
            r = subprocess.run(cmd, capture_output=True, text=True)
            if r.returncode == 0:
                break
        if r.returncode:
            return {"id": l["id"], "take": t, "error": r.stderr[-300:]}
        f = next(base + e for e in (".mp3", ".wav") if os.path.exists(base + e))
        tr = subprocess.run(["python3", os.path.join(HERE, "stt.py"), "elevenlabs/scribe-v2", f],
                            capture_output=True, text=True).stdout.split("\t", 1)[-1].strip()
        du = dur(f)
        return {"id": l["id"], "take": t, "file": f, "dur": round(du, 2),
                "wpm": round(len(l["text"].split()) / du * 60),
                "match": norm(tr) == norm(l["text"]), "transcript": tr}

    with cf.ThreadPoolExecutor(8) as ex:
        res = list(ex.map(one, jobs))
    old = []
    rp = os.path.join(d, "report.json")
    if os.path.exists(rp):
        old = [r for r in json.load(open(rp)) if (r["id"], r["take"]) not in {(x["id"], x["take"]) for x in res}]
    json.dump(sorted(old + res, key=lambda r: (r["id"], r["take"])), open(rp, "w"), indent=1)
    for r in res:
        print(cfg, r["id"], r["take"], r.get("dur"), r.get("wpm"), r.get("match"),
              "" if r.get("match") else r.get("transcript", r.get("error")))


main()
