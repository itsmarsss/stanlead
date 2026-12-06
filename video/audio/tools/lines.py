#!/usr/bin/env python3
"""Extract the locked VO lines (shot ID, in-time, text) from video/script.md
into tools/lines.json. Re-run whenever script.md changes."""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
s = open(os.path.join(HERE, "..", "..", "script.md")).read()
sec = s[s.index("## Timeline"):s.index("## Cuts")]
out = []
for line in sec.splitlines():
    if not line.startswith("| ") or line.startswith("| ID") or line.startswith("|---"):
        continue
    cols = [c.strip() for c in line.strip().strip("|").split("|")]
    sid, tin, vo = cols[0], cols[1], cols[3]
    if vo in ("—", "-", ""):
        continue
    out.append({"id": sid, "in": tin, "text": vo.strip('"“”')})
json.dump(out, open(os.path.join(HERE, "lines.json"), "w"), indent=1)
for o in out:
    print(o["id"], o["in"], len(o["text"].split()), o["text"])
print("total words", sum(len(o["text"].split()) for o in out))
