# 02 · Demo, real users, Build in Public, risks

Spec **v3 (recognition flow)**.

## The demo

Three things happen in 4 minutes: **proof** that it worked for real, one **prepared run** replayed from the cache (real pipeline output, compressed), and a **live run on a judge's own goal**. Nothing is hard-coded.

### 4-minute script

| Time | Beat | On screen | Say |
|---|---|---|---|
| 0:00 | **Proof first** | A phone: the real reply from the real target we reached through StanLead | "Twelve hours ago we didn't know how to reach her." |
| 0:15 | The insight | Blank input screen | "You already know someone who knows the person you want to meet. You just can't remember who." |
| 0:25 | Goal | Speak the demo goal (pinned run replays) | the goal |
| 0:35 | Who can say yes | Target tabs appear: the decision-maker, not the most famous name | "It aims for the person who can actually say yes." |
| 0:50 | Who's around them | The orbit fills, the honesty counter ticks. Click one source: the page opens with the quote highlighted | "Every link has a quote as proof. Click it, there it is. These seven? It tried to make them up. We threw them out." |
| 1:20 | Recognition | A chip glows ("We think you know them"); tap it, Know well, a 5-second voice note | "You don't have to remember your network. You recognise it." |
| 1:40 | The path + things to talk about | Results: the path with receipts, Fit %, the weakest link; the Things to talk about tab; the ask in your voice (flip the Generic toggle once) | "It writes the favour so Jordan can do it in a minute, in your voice." |
| 2:10 | The vouch | The real Path Card: Jordan's real voice vouch plays; the ladder at Vouched; Maya's view with "Book a call" on Stan | "A real person vouching for you. That's the difference between a warm intro and spam." |
| 2:35 | **Judge's turn** | `?live=1`: "What do you want this year?" They tap names they know | Narrate the orbit filling |
| 3:35 | Close | Numbers + the line | "Any goal. A source for every link. Someone who actually knows you, vouching." |

Pitch line for Stan judges: *"Stan built an AI Head of Content. We built the AI Head of Partnerships."*

### How the demo maps to the system

| Beat | What actually happens |
|---|---|
| Goal | The presenter loads `/?demo=<label>`, so the profile is pre-filled; they only speak the goal |
| Orbit | `mode: "auto"` finds the pinned run and replays phase 1 at 0.35× the original gaps (~20 s) |
| Tap | Real taps on the replayed people; if they match the original taps, phase 2 replays too, otherwise it runs live (mostly cached) |
| Vouch | The card lookup checks the source run, so the real card with the real vouch appears (D25) |
| Judge's turn | `?live=1`, a fresh run; they tap anyone they recognise. If nobody: earn a link, still useful |

### Preparation (owned by #24 and #33)

- [ ] Pick the demo A (a teammate, ideally a creator with a public footprint) and a **specific, real** goal. Not the obvious "skincare brand deal".
- [ ] Find a real path with the pipeline, without hand-editing. Fix prompts and sources, never the output.
- [ ] **By ~11 PM Saturday:** create the real Path Card and send the real ask to the real bridge, so B can vouch overnight and D has time to reply.
- [ ] Pin the demo run and 2 backups (one creator goal, one job goal).
- [ ] Live-run 5 random goals and note the time to the first person; have a filler line ready.
- [ ] Record a 60-second screen capture of the whole flow as the final fallback.
- [ ] The demo-day checklist in [07 § Demo-day operations](07-cache-ops-testing.md#demo-day-operations).

### Fallbacks, in order

1. **The live run is slow:** keep narrating over the orbit filling. If there's no first person by 3:20, switch to a backup tab ("here's one we ran this morning").
2. **The live run fails:** use a cached backup.
3. **The hosted app or Wi-Fi fails:** switch to the local copy (offline replay). Voice and live runs won't work; type and replay.
4. **Everything fails:** play the 60-second recording and narrate over it.

Be open if a judge asks: *"The first run is a real run replayed from the cache to fit 4 minutes; yours is live."*

## Real users at the event (#26)

The strongest proof no other team will have: **people at this hackathon used it**.

- **When:** Saturday evening (whatever works by then; even the CLI) and **Sunday 8–10 AM**, with the full flow on the hosted URL.
- **How:** walk up to people (participants, mentors, volunteers), ask "Who do you want to reach this year?", run it with them, and let them tap. 5 minutes each.
- **Record, with permission:** their goal (anonymised if they want), whether they recognised anyone near the target, whether they'd send the ask, and a 10-second reaction clip for Build in Public.
- **The number for the pitch:** "N people here tried it; M recognised someone near their target; K sent the ask."
- **Never** send anything for them, and don't show a stranger's orbit on social media without their OK.

## Build in Public (#34)

The **$5,000 Build in Public prize** doesn't depend on judging. One person owns it and posts about every 3 hours on the platform where the team has the most followers. The final post goes up by **Sunday 3:30 PM** (the rule is before judging starts at 4:30 PM).

| When | Post | Format |
|---|---|---|
| Sat morning | Selfie for the private-room contest: where we are and what we're competing for (post #1) | Photo |
| Sat midday | The problem + the insight: "you don't need to import your network; you recognise it" | Thread or short video |
| Sat afternoon | The spike result: "we showed teammates the people around their dream contact; here's how many they knew" | Screenshot + numbers |
| Sat evening | The orbit filling for the first time | 10-second screen clip |
| Sat late night | "We used our own tool to ask a real person for a real intro" (no names without permission) | Screenshot + story |
| Sun morning | Real users at the event: reactions | Short video |
| Sun ~1 PM | A bug we hit: the AI tried to invent a connection and the quote check caught it | Short video |
| Sun 3:30 PM | Final: 60-second demo, what we learned, the team | Video |

Habits: film 10-second clips as you go; tag the event and Stan; reply to every comment.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| **Users recognise nobody near the target** | No path on a judge's goal | Measured first (#2). Targets favour people in the user's world; org ring for company paths; earn a link; boosters (#30, #31) if the spike says so |
| LLM invents relationships | A fake link shown to a judge kills credibility | Code-checked quotes (exact or 90% fuzzy, names within 600 chars); receipts open the source; eval blocks on any failure |
| Too much scope for ~29 hours | Half-built features everywhere | Issues with clear "done when"; P0 before P1; freeze Sunday 10 AM |
| Slow live research | Dead air in the demo | People stream in from ~30 s, so the wait becomes tapping; one lead round only; page caps; cached backups |
| Target is famous or unreachable | An empty orbit | The spec aims for the decision-maker (producer, booker, partnerships lead); named targets get reachable deciders added |
| Same person under different names | Duplicate chips, missed paths | Incremental people index (handles, name + org, initials); merges collapse chips |
| Creator known by handle | Missed matches | Handles from URLs and link-in-bio pages; handles accepted as names in extraction |
| Path Card mic fails on a phone | No vouch | HTTPS hosting; MIME-type detection; level buttons work without audio |
| Search API credits run out | Pipeline stalls | Two providers with automatic switch-over; everything cached |
| OpenRouter credits run out | Every run fails | ~280k tokens per run; check `/credits` before the eval and spike; cached demo still works |
| Venue Wi-Fi | Demo fails | Phone hotspot; local offline replay; recorded video |
| Privacy perception ("creepy") | A judge pushes back | Public sources only, shown on every claim; no central database; the user decides who to ask and sends everything |

## Likely judge questions

- **"Isn't this LinkedIn mutual connections?"** LinkedIn shows people you clicked "connect" with. It doesn't tell you who to reach for a goal, who actually knows them or how (with a source), or the creator world: collabs, podcasts, panels. And it never writes the ask or gets your friend to vouch.
- **"Isn't this Happenstance or Boardy?"** They search the accounts you link, or an AI does the intro. StanLead starts from a goal, needs no account linking, shows a public source for every link, and the intro carries a real person's voice, not an AI's.
- **"Do you scrape LinkedIn?"** No. We never open LinkedIn pages. Like anyone using a search engine, we see public search results, and we cite them as such.
- **"What if I don't know anyone near them?"** It tells you honestly and gives you three specific public steps to earn the link, each tied to something the target actually did.
- **"Is this creepy?"** Everything shown is already public and sourced. Nothing is stored centrally. You choose who to ask, and you send every message yourself.
- **"How do you know it works?"** We used it ourselves last night (here's the reply), and N people at this event tried it today.
- **"What stops it making things up?"** Every connection's quote is checked against the page in code before it's shown. Click any source and the page opens at that sentence. The counter shows how many it threw out.
- **"Why voice?"** How well you know someone is easier to say than to type, and a friend's voice is what makes an intro feel warm.
