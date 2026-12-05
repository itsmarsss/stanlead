# Decisions

Decisions **D1–D13** were made while writing the spec and are listed in [docs/03-architecture.md § Design decisions log](docs/03-architecture.md#design-decisions-log). Summary:

| # | Decision |
|---|---|
| D1 | Ranking uses the tech-tab rules: buttons set closeness, company link = 0.35, no ×0.6 |
| D2 | `GET /api/run/:id/events?after=N` for reconnecting |
| D3 | In-memory run registry + SQLite snapshot per step |
| D4 | No Vercel backup; second laptop + recorded video instead |
| D5 | Path kind `"known"` when A is already publicly connected to D |
| D6 | A and Ds match on aliases (@handles) in the extractor |
| D7 | `Edge.side` removed; `foundVia` for debugging |
| D8 | Mention ids before resolution, stable ids after |
| D9 | Page date source order: search API → meta → JSON-LD → `<time>` → unknown |
| D10 | Speech recognition `continuous: true`, stop on release |
| D11 | Editing spec chips aborts phase 1 and reruns from step 3 |
| D12 | Skip linkedin.com; Jina Reader for social sites; snippet as last resort |
| D13 | `awaiting_confirm` expires after 30 min, still resumable |

---

## New decisions (D14+)

Add one whenever the team changes how something works. If it changes the spec, update the spec file in the same commit.

**Template**

```
### D14 · <short title>
**Date / who:** Sat 11 PM, <name>
**Context:** what came up
**Decision:** what we're doing
**Spec updated:** docs/0X-....md § ...  (or "n/a")
```
