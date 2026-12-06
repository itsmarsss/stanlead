# Launch video script (v2, locked for production)

The 2:00 hero cut, rendered in code (`video/app`, Remotion) from real UI footage, generated graphics and a scratch voiceover. Plan and reasoning: [README.md](README.md).

**Data rule.** Every UI shot uses the synthetic mock world (`?mock=1`), with fictional brand names swapped in for the video (§ Names). Those frames carry a small **mock data** badge. The live numbers (215 / 9 / 29) appear only on their own card, never in a frame with mock names. Nothing is invented: every UI frame is the real app.

**Voice.** Second person ("you"), calm, confident, no hype words. ~140 wpm.

## Names (video world)

| Role | Name |
|---|---|
| Creator (you) | Kay Brooks, beauty creator, 40k on YouTube |
| Target | Maya Lee, partnerships at **Dewline** (fictional; the fixture says Glow Recipe) |
| Other brands | **Fable Skin** (fixture: Topicals), Lumen Skin (already fictional) |
| Bridge | Jordan Park |
| Shared place | Creator Week 2025 |

## Timeline (v2: Devpost limit is 2:00 max, horizontal; target 1:45–1:52)

v2 changes from research: name the product and the prompt in the first 4 s, Stan Store by ~0:20, shorter VO (~200 words), S07+S08 merged, chapter cards 1.2 s, S14 cut to a 5 s labelled beat, a "what's next" line on the end card ("keeps going" is a judging criterion).

Times are targets; the edit follows the VO's real length. IDs are used for file names (`S05.mp4`, `vo/S05.wav`).

| ID | In | Picture | VO | On screen |
|---|---|---|---|---|
| S01 | 0:00 | Bridge mark + "Reach anyone through people you already know" (2 s), then the hook card on a clean frame | "Bridge helps creators reach anyone through people they already know. Our own AI proposed these connections. We threw out three of every four." | Card: "Our own AI proposed these connections. / We threw out 3 of every 4." |
| S02 | 0:09 | Problem animation: a DM to a brand marked *Seen*, no reply; then a friend node lighting up between creator and brand | "Cold DMs to brands get ignored. Deals go to creators someone vouched for." | — |
| C1 | 0:15 | Chapter card, 1.2 s | — | **1 · Pick who you want to reach** |
| S05 | 0:16 | Input: Stan link, goal typed, **Find who can say yes**, feed line, target tabs | "Paste your Stan Store link and a goal. Bridge reads who you are off your page, and finds the people at the brand who can say yes, each with a public source." | Callout on the link: "your Stan Store" |
| C2 | 0:27 | Chapter card, 1.2 s | — | **2 · See who can introduce you** |
| S08 | 0:28 | Orbit filling (S07 footage, sped up with badge) → source chip → evidence with the quote highlighted (push-in) → the **rejected** list | "Then it maps who's around them, and every link has to prove itself in code: the quote must be on the page, with both names beside it. Links that fail are thrown out, and shown to you." | Badge if sped up |
| S09 | 0:42 | Stat card (live numbers), footnote readable for 2 s+ | "Across four live runs: two hundred fifteen pages read, nine links kept, twenty-nine rejected." | **215 pages read · 9 links verified · 29 rejected**, footnote "4 cold live runs, Dec 6 2026" |
| S10 | 0:49 | Jordan Park's chip glows → popover → **Know well** → **Find my path** | "You don't remember your network. You recognise it. Tap who you know." | — |
| C3 | 0:55 | Chapter card, 1.2 s | — | **3 · Get things to talk about** |
| S12 | 0:56 | Path You → Jordan → Maya with receipts; Things to talk about (shared place); flip Your voice / Generic | "You get the path, with proof on every step, something real you share, and the ask in your own voice. You send it. Bridge never sends anything." | Callout: "learned from your own writing" |
| S13 | 1:08 | Phone frame: Path Card (bridge view → vouch), then target view, **Book a call** → stan.store URL | "Your friend vouches by voice on a Path Card, and the brand books a call right on your Stan page." | URL callout "stan.store/…" |
| S14 | 1:16 | Phone frame: Text Bridge thread, sped up, 5 s | "No app? Just text it." | "Text Bridge · simulated phone, real pipeline" |
| S15 | 1:21 | End card | "Bridge. A source for every link, and someone who knows you, vouching for you." | Bridge · "Reach people through people you already know" · [TEAM NAMES] · [REPO URL] · [APP URL] · "Next: your collaborations via creator platform APIs, with your permission" · "Built at HackAI 3.0, Toronto" |

S07 still exists as footage (the orbit filling) and is used inside S08 and in the cuts.

## Cuts

- **Hero** 1920×1080, 1:45–1:52, never over 2:00 (Devpost hard limit). Captions burned in.
- **BIP60** 1920×1080 and 1080×1920, under 60 s: S01, S08, S10, S12, S15 (drop S05, S13, S14, chapter cards). Captions burned in. In 9:16 keep text out of the bottom third and the right edge.
- **Teaser15** 1080×1920: caption hook in the first 2 s ("Our AI proposed 38 links. 29 failed the check."), S08 rejected list → S09 card → end mark.
