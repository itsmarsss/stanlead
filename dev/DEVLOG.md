# Devlog

Newest entries at the top. Short is fine. Good entries double as Build in Public material, so note anything that would make a good clip or screenshot with 📸.

**Template**

```
## Sat Dec 5, 7:40 PM — <name>
**Did:** what got done (link backlog items)
**Numbers:** timings, edge counts, rejection rate, token use — anything measured
**Broke / learned:** surprises, bugs, things that didn't work
**Next:** what you're doing next
📸 (optional) clip or screenshot idea
```

---

## Sat Dec 5, morning — planning

**Did:**
- Wrote the build plan and technical design; exported to markdown in `dev/docs/` (7 files + 4 diagrams).
- Resolved 13 gaps/conflicts in the original design (D1–D13, `dev/docs/03-architecture.md`). Biggest ones: ranking rules now follow the tech tab (company link 0.35, no ×0.6); Vercel isn't a viable backup (SQLite + paused runs need a long-lived process); new `GET /api/run/:id/events` for reconnecting; creator handles count as aliases for A.
- Set up `dev/` with AGENTS.md / CLAUDE.md, BACKLOG.md, this log, DECISIONS.md, SETUP.md and env.example.

**Next:** scaffold the app (F0), pick models and search provider, start B1/B2 in parallel.
