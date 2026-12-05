# Devlog

Newest entries at the top. Short is fine. Good entries double as Build in Public material, so mark anything that would make a good clip or screenshot with 📸.

**Template**

```
## Sat Dec 5, 7:40 PM — <name>
**Did:** what got done (link issues: #13)
**Numbers:** timings, edge counts, rejection rate, token use — anything measured
**Broke / learned:** surprises, bugs, things that didn't work
**Next:** what you're doing next
📸 (optional) clip or screenshot idea
```

---

## Sat Dec 5, 10:30 AM — spec v3 and issues

**Did:**
- Two critical review passes on the plan ([plan-compare.html](plan-compare.html) has the first one). Moved to the **v3 recognition flow**: research the target's side, stream the people around them, and let the user tap who they know (D14–D27 in DECISIONS.md).
- Rewrote `dev/docs/` for v3 and created 34 scoped GitHub issues plus a pinned tracker, grouped into milestones M1–M4.
- Hosting is now one Railway instance with a volume (Path Cards must open on phones; the mic needs HTTPS).

**Biggest open risk:** do people actually recognise anyone near their target? The spike (#2) measures it on 10 real goals by **1 PM**.

**Next:** #1 scaffold, and #2 spike in parallel. Ask the mentor for the full theme.

---

## Sat Dec 5, morning — planning

**Did:**
- Wrote the build plan and technical design (v2); exported them to markdown in `dev/docs/` (7 files + 4 diagrams).
- Resolved 13 gaps and conflicts in the original design (D1–D13).
- Set up `dev/` with AGENTS.md / CLAUDE.md, the backlog, this log, DECISIONS.md, SETUP.md and env.example.
