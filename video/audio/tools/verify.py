#!/usr/bin/env python3
"""QA the delivered VO: format, per-file and whole-VO loudness, head/tail
silence, and a verbatim STT check against script.md. Usage: verify.py [--no-stt]"""
import json, os, re, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
VO = os.path.join(os.path.dirname(HERE), "vo")
sys.path.insert(0, HERE)


def sh(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, **kw)


def lufs(args):
    r = sh(["ffmpeg", "-hide_banner", "-nostats"] + args + ["-af", "ebur128=peak=true", "-f", "null", "-"], text=True)
    return (float(re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)[-1]),
            float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", r.stderr)[-1]))


def norm(t):
    t = t.lower().replace("recognize", "recognise").replace("standstore", "stan store")
    t = t.replace("stand store", "stan store").replace("stand page", "stan page")
    t = t.replace("215", "two hundred fifteen").replace("29", "twenty nine")
    return re.sub(r"[^a-z0-9' ]+", " ", t.replace("-", " ")).split()


timing = json.load(open(os.path.join(VO, "timing.json")))
files = [os.path.join(VO, s["id"] + ".wav") for s in timing["shots"]]
ok = True
for s, f in zip(timing["shots"], files):
    info = sh(["ffprobe", "-v", "error", "-show_entries", "stream=sample_rate,channels,bits_per_raw_sample",
               "-of", "csv=p=0", f], text=True).stdout.strip()
    x = np.frombuffer(sh(["ffmpeg", "-v", "error", "-i", f, "-f", "f32le", "-"]).stdout, np.float32)
    env = np.abs(x)
    thr = env.max() * 10 ** (-40 / 20)
    nz = np.where(env > thr)[0]
    head, tail = nz[0] / 48000, (len(x) - nz[-1]) / 48000
    i, pk = lufs(["-i", f])
    line = f"{s['id']} {info} dur={s['duration']:.2f} I={i:.1f} LUFS peak={pk:.1f} head={head*1000:.0f}ms tail={tail*1000:.0f}ms"
    if "--no-stt" not in sys.argv:
        tr = sh(["python3", os.path.join(HERE, "stt.py"), "elevenlabs/scribe-v2", f], text=True).stdout.split("\t", 1)[-1].strip()
        match = norm(tr) == norm(s["text"])
        ok &= match
        line += f" verbatim={'OK' if match else 'MISMATCH: ' + tr}"
    print(line)
args = []
for f in files:
    args += ["-i", f]
r = sh(["ffmpeg", "-hide_banner", "-nostats"] + args + ["-filter_complex",
       "".join(f"[{k}:a]" for k in range(len(files))) + f"concat=n={len(files)}:v=0:a=1,ebur128", "-f", "null", "-"], text=True)
print("whole VO (concatenated) integrated:", re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)[-1], "LUFS;",
      "total", timing["total_vo_seconds"], "s;", "verbatim all OK" if ok else "CHECK MISMATCHES")
