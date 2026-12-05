# Human spot check (#25)

A teammate opens 10 random edges from a live eval report (`eval/reports/<timestamp>.json` → the run id →
`GET /api/run/<id>` → `edges`) and confirms each source says what the edge claims. The automated check
proves the quote is on the page; this checks that the quote means what the link says.

Run: `<report file>` · checked by: `<name>` · date: `<date>`

| # | From → To | Relation | Source URL | Quote on the page? | Says what the edge claims? | Notes |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |
| 4 | | | | | | |
| 5 | | | | | | |
| 6 | | | | | | |
| 7 | | | | | | |
| 8 | | | | | | |
| 9 | | | | | | |
| 10 | | | | | | |

Result: `__ / 10` correct. Anything wrong: file a `bug` issue with the edge and the page.
