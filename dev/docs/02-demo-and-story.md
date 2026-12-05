# 02 · Demo, Build in Public, risks

## Demo plan

The demo shows one prepared run of the real pipeline, replayed from the cache, then proof that we used it for real, then a live run on a goal a judge chooses. **Nothing in it is hard-coded; every result on screen came out of the actual pipeline.**

### Preparation

- [ ] Pick the demo A: the teammate with the biggest public footprint (website, podcast, GitHub, social). Run step 4 on each teammate and pick the one with the largest A circle (see [open questions](07-cache-ops-testing.md#open-questions)).
- [ ] Pick the demo goal and check by hand that a real path to a real D exists. Ideally D is connected to Stan or the judges.
- [ ] Run the pipeline on that goal until it finds the path without hand-editing. Fix prompts and sources, never the output.
- [ ] Saturday night: send the real ask to B, using the generated messages. Screenshot the sent message and any reply.
- [ ] Cache two more goals as backups: one creator goal and one job goal. Pin all three (`POST /api/run/:id/pin`).
- [ ] Test a live run on 5 random goals and note how long each takes. Have a filler line ready for the wait.
- [ ] Record a 60-second screen capture of the whole flow as the final fallback.
- [ ] Demo laptop: Chrome, mic permission granted, phone hotspot paired, app running locally, browser zoom set.

The full pre-demo technical checklist is in [07-cache-ops-testing.md § Demo-day operations](07-cache-ops-testing.md#demo-day-operations).

### 4-minute script

| Time | Beat | What's on screen | Say |
|---|---|---|---|
| 0:00 | Hook | Blank goal screen | "You know what you want. You don't know who to contact, or how to reach them warmly." |
| 0:20 | Goal | Speak the goal into the mic | "I'm a creator and I want a skincare brand deal." |
| 0:35 | Research | Live feed of targets and sources, streaming in | "It's reading the public web: team pages, podcasts, sponsorships. Every connection it finds has a quote as proof." |
| 1:15 | Confirm | Cards: "Do you know Jordan?" Tap yes, record a voice note | "Only you know who you actually know, so it asks you." |
| 1:40 | Path | Ranked paths with a source chip on every link | "Maya is the best fit you can actually reach, and Jordan is how you get there." |
| 2:10 | Messages | Ask to B, forwardable blurb, opener for D | "It writes the favor so Jordan can do it in under a minute." |
| 2:35 | Proof | Screenshot of the sent message and the reply | "We sent this last night. Here's the reply." |
| 3:00 | Live | A judge's goal, streaming | "Give us any goal." Narrate while it runs. |
| 3:45 | Close | Logo + one line | "Any goal. No imports. A source for every link." |

### How the demo maps to the system

| Beat | What actually happens |
|---|---|
| Goal | Presenter loads `/?demo=<label>`, so the profile is pre-filled; they only speak the goal |
| Research | `mode: "auto"` finds the pinned run and replays phase 1 at 0.35× the original gaps (about 25 s instead of about 80 s) |
| Confirm | The cards are real UI; the presenter taps and records a voice note live |
| Path / Messages | If the taps match the stored ones, phase 2 replays; otherwise it runs live, mostly from cache |
| Live | Judge's goal runs with `mode: "live"` (or `?live=1`) |

### Fallbacks, in order

1. **The live run is slow** → keep narrating over the streaming results, then switch to a cached backup goal at 3:35.
2. **The live run fails** → "Here's one we ran this morning" and use a cached backup.
3. **The app or Wi-Fi fails** → play the 60-second recording and narrate over it.

Be open if a judge asks: *"The first run is cached to fit in 4 minutes; the second one is live."* The debug overlay (press `d`) shows the replay flag if they want proof.

## Build in Public

The **$5,000 Build in Public prize** is the one we control most, because it doesn't depend on judging. One person owns it, posts about every 3 hours on the platform where the team has the most followers, and gets the final post up by **Sunday 3:30 PM** (the rule is before judging starts at 4:30 PM).

| When | Post | Format |
|---|---|---|
| Sat afternoon | Selfie for the private-room contest: where we are and what we're competing for. This doubles as post #1 | Photo |
| Sat evening | The problem, plus why we dropped the LinkedIn plan (it bans extensions, and contact imports are too much friction) | Thread or short video |
| Sat late night | The architecture diagram and the "a source for every link" rule | Image + caption |
| Sun ~2 AM | First real path found, shown as a screen recording | Short video |
| Sun morning | "We used our own tool to send a real intro request" + the reply, if any | Screenshot + story |
| Sun ~1 PM | A bug or failure we hit and how we fixed it | Short video |
| Sun 3:30 PM | Final post: a 60-second demo, what we learned, and the team | Video |

**Good habits:** film 10-second clips as you go so the final video is just editing; tag the event and Stan; reply to every comment, since likes and replies help reach.

Good material for the "bug we fixed" post: the extractor inventing a connection and the quote check catching it. The debug overlay's rejected-edges table makes a good screen recording.

## Risks

The biggest risk is the extractor inventing connections. **Checking each quote against the page in code is mandatory, not optional.**

| Risk | Impact | Mitigation |
|---|---|---|
| LLM invents relationships | A fake path shown to a judge kills our credibility | Check the evidence quote in code (exact or 90% fuzzy match, both names within 600 chars); show sources on screen; ask the user to confirm; `npm run eval` must show 0 failures |
| Too much scope for ~20 hours | Half-built features everywhere | Freeze features Sunday 10 AM; P1 tasks only once all P0 tasks are done |
| Live research too slow | Dead air during the demo | Run searches in parallel, cap pages, stream partial results, step time budgets, keep a cached backup |
| People with little public presence | Empty results for A or D | Company-level fallback; optional "say 10 people you know" voice brain-dump |
| Same person under different names | Duplicate or missed bridges | Match on name + org; nicknames and initials; one LLM pass to merge; the user confirms |
| Creator known by handle, not full name | A's circle comes back empty | A's aliases (handles, channel names) count as A on every page ([D6](03-architecture.md#design-decisions-log)) |
| Search API rate limits or no credits left | Pipeline stalls | Use two providers with automatic switch-over; cache every search result |
| Login-walled pages (LinkedIn, Instagram, X) | No text to extract from | Skip LinkedIn; Jina Reader for social sites; fall back to the search snippet |
| OpenRouter credits run out | Every run fails | Check `/credits` before bulk eval runs; about 340k tokens per live run; cached demo still works |
| Venue Wi-Fi | Demo fails | Phone hotspot, run the app locally, recorded fallback video |
| Losing `bridge.db` | Prepared runs gone | Back up to USB and a cloud drive after final prep |

## Likely judge questions

- **"Isn't this just Happenstance?"** Happenstance searches the accounts you link, for people you can describe. Bridge starts from a goal, needs no account linking, and shows a public source for every link.
- **"Isn't this just a browser agent doing things for you?"** The agent is the plumbing. The product is the strategy: goal → right person, searching from both ends to meet in the middle, ranking by the weakest link, and messages that give B a reason to help.
- **"Is this scraping? Is it against LinkedIn's terms?"** The core flow reads public web pages through a search API and doesn't touch LinkedIn. The optional extension only reads a page the user is already looking at, when they click.
- **"What about the target's privacy?"** We only use what's already public, we keep a source for every claim, we store no central database, and the user approves and sends every message.
- **"How do you know it works?"** We used it ourselves last night. Here's the message we sent and the reply.
- **"Why voice?"** How well you know someone is easier to say than to type. The voice note becomes both the relationship strength and the personal detail in the message.
- **"What stops it making things up?"** Every connection's quote is checked against the page in code before it's shown, and a test run re-checks every edge. Press `d` to see the edges it rejected.
- **"Was that first run real?"** Yes, it's a replay of a real run from the cache, compressed to fit 4 minutes. The second one was live.
