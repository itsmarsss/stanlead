# Launch video: StanLead at HackAI 3.0

> **Current version: v2** (`PLAN-v2.md`): a motion-design launch film for StanLead on a labelled fictional example. Final hero: `out/StanLead-launch-hero.mp4` (1:45, 1920×1080), rendered from `app/` with `node scripts/render.mjs HeroV2 BIP60V2 Teaser15V2`. Music credit for descriptions: 'Born Of The Sky' by Scott Buckley, released under CC-BY 4.0, www.scottbuckley.com.au. The v1 plan below is kept for history.


Plan for the submission video (due with the repo at **Sun Dec 6, 4:00 PM**) and the cuts we make from the same footage: the Build in Public final post (up by **3:30 PM**) and the fallback that plays in the room if everything breaks ([demo-day-checklist.md](../dev/demo/demo-day-checklist.md#if-things-break)). The live room pitch is [pitch.md](../dev/demo/pitch.md); this folder is the recorded version of the same story.

| File | What it is |
|---|---|
| `README.md` | This plan: hook, shot list, cuts, production, prep schedule, judge test |
| [`cards.html`](cards.html) | The edit's graphics, one per screen at 1920×1080: hook card, three chapter cards, the stat card, the end card. Open in Chrome full screen, ← → to step, `R` replays the animation; screen-record each and drop it in the timeline |

Anything in `[BRACKETS]` is a gap for a person to fill. Names follow pitch.md: on camera, use the names from the pinned live run ([CREATOR], [TARGET] at [BRAND], [BRIDGE]). If a shot uses `?mock=1`, the frame says **mock data**.

**Lock the video by 1:00 PM.** Everything below works back from that.

---

## 1. What this video has to do

A judge watches it once, maybe on mute, probably on a laptop between rooms. In about two minutes it has to land these, in order of weight:

| Judges score | What the video must show | Where |
|---|---|---|
| **Requirements** (its own score) | All three parts of the prompt, **named on screen**: pick who to reach, see who can introduce you, things to talk about | Chapter cards at 0:22, 0:36, 1:10 |
| **Functionality** ("a mockup won't be enough") | A real run on real pages, with one uncut stretch and a visible clock | Shot 6 (uncut take), Shot 11 (text timestamps) |
| **Creativity** | The honesty gate: the model proposes, code decides, rejects are on screen. Nobody else will show this | Shots 7–8 |
| Stan judges / Best for Creators | Her Stan Store link is the input; **Book a call** opens her Stan page | Shots 5, 10 |
| Most AI Native | An agent doing research you can watch: feed lines, pages read, targets picked | Shots 5–6 |
| Best Design | The orbit filling, the chip glow, the Path Card on a phone, shot clean and big | Shots 6, 9, 10 |

**The one idea the video carries:** *receipts*. Every claim on screen comes with its source, the way every link in Bridge does. That gives us a visual signature (zoom into the highlighted sentence on the source page) that we use twice, and a closing line that pays it off.

**What we leave out:** the CSV/screenshot boosters (the user said "uploading linkedin is crazy"; keep them out of the main path and the pitch), lead affinity, any number not in pitch.md's [Numbers we can say](../dev/demo/pitch.md#numbers-we-can-say), any claim about reply rates or recall.

## 2. The hook (decide by 9 AM)

The first 7 seconds decide whether a tired judge leans in. Pick one, based on what we actually have at 9 AM:

| Option | Use it if | First frame |
|---|---|---|
| **A. The vouch (default)** | [BRIDGE] recorded a real voice vouch on the Path Card | Black. A waveform. [BRIDGE]'s own voice: "[first 5 s of the real vouch]". Cut to the Path Card on a phone in a hand. |
| B. The reply | [TARGET] actually replied to the ask (#24) | The phone with the reply. Caption: "We reached [TARGET] last night. We had no way to contact them." |
| C. The rejects | Neither of the above exists | The **rejected** list scrolling. Caption: "Our own AI proposed these connections. We threw out three of every four." |

A and B are real outcomes, so they beat C. C is still stronger than any problem-statement opener, because it's the thing no other team has. Never open on the logo or the team.

## 3. Hero cut: shot list (target 2:00, hard cap [SUBMISSION LIMIT, check the form])

About 270 words of voiceover at ~140 wpm, so the picture has room to breathe. Cut every 3–5 s except Shot 6, which runs long and uncut on purpose.

| # | Time | Picture | Voiceover | On-screen text | Source |
|---|---|---|---|---|---|
| 1 | 0:00–0:07 | **Hook** (§2). Option A: waveform on black, then the Path Card on [BRIDGE]'s phone, handheld | *(the vouch plays; no VO)* | Burned-in caption of the vouch | Phone, real audio |
| 2 | 0:07–0:17 | Deck slide 02 (problem) animating | "Brand deals go to creators someone vouched for. Cold DMs get ignored. She probably knows someone who knows the partnerships lead. She just can't remember who." | — | Screen-record `deck/` slide 02 |
| 3 | 0:17–0:22 | Deck slide 01 (title): Bridge wordmark, one-liner | "This is Bridge." | "Bridge gets a creator their first brand deal through people they already know." | Deck slide 01 |
| 4 | 0:22–0:24 | **Chapter card** | — | **1 · Pick who you want to reach** | Edit |
| 5 | 0:24–0:36 | Input screen: paste [CREATOR]'s Stan link, type the goal, click **Find who can say yes**. Feed line "Reading your page… you're [CREATOR]". Three target tabs appear | "She pastes her Stan link and a goal. That's the whole form. Bridge reads who she is off her own page, then finds three people at the brand who can actually say yes, each with a public source." | Lower third on the link: "her Stan Store" | Browser capture, pinned run `?demo=demo` |
| 6 | 0:36–0:38 | **Chapter card** | — | **2 · See who can introduce you** | Edit |
| 7 | 0:38–0:52 | Orbit filling around [TARGET], **uncut**, with a small clock in the corner. Speed-ramp only if it runs past 15 s, and if so badge it "4× speed" | "Then it maps the people around them: team pages, podcasts, panels. It's reading real pages, right now." | Corner: running clock, or "4× speed" | Browser capture, live run on a warm cache |
| 8 | 0:52–1:02 | Click a source chip → the page opens at the highlighted sentence (slow push-in on the sentence). Back. Click the **rejected** number → the list opens | "Every link has to prove itself in code: the quote must be on the page, with both full names next to it. Links that fail get thrown out, and shown to you." | — | Browser capture; zoom in edit |
| 9 | 1:02–1:06 | The honesty counter, big, full frame | "Across four live runs: 215 pages read. 9 links kept. 29 rejected." | **215 pages · 9 verified · 29 rejected** with footnote "4 cold live runs, Dec 6" | Deck slide 04 or a title card |
| 10 | 1:06–1:12 | [BRIDGE]'s chip glows. Click it → **Know well** → hold mic, 5 s voice note → **Find my path · 1 tapped** | "You don't remember your network. You recognise it. She taps the one person she knows." | — | Browser capture |
| 11 | 1:12–1:14 | **Chapter card** | — | **3 · Get things to talk about** | Edit |
| 12 | 1:14–1:30 | Path You → [BRIDGE] → [TARGET], a receipt on each hop. **Things to talk about** with the shared place. Flip **Your voice / Generic** once. Open the opener | "The path, with proof on every step. Something real to talk about: they were both at [SHARED PLACE], matched from two checked pages. And the ask, written in her voice, learned from her own posts. She sends it herself. Bridge never sends anything." | Lower third on the flip: "learned from her Stan bio" | Browser capture |
| 13 | 1:30–1:44 | Real phone, real hands: [BRIDGE] opens the Path Card link, taps **Intro**, records. Cut to the laptop: target's view, hover **Book a call with [CREATOR]**, the URL shows stan.store | "Her friend opens the Path Card and vouches by voice. The brand hears a real person, sees the proof, and books a call right on her Stan page." | URL callout: "stan.store/[HANDLE]" | Phone B-roll + browser capture |
| 14 | 1:44–1:54 | iPhone screen recording of a Text Bridge thread, timestamps visible, sped up with the real elapsed time shown | "No app? Text it. A goal, your link, who you know, and the path comes back in under a minute." | "first text → Path Card link: [REAL TIME] s" | iPhone screen recording (real iMessage, else `/dev/phone` labelled "sim") |
| 15 | 1:54–2:02 | Deck slide 09 (close), then end card | "A source for every link. Someone who knows you, vouching for you." | End card: Bridge · [TEAM NAMES] · [REPO URL] · "Built at HackAI 3.0, Toronto" | Deck slide 09 + edit |

**If we're over time,** cut in this order: Shot 9 (say the numbers over Shot 8 instead), Shot 2 down to 6 s, Shot 14's VO down to "No app? Text it." Never cut the chapter cards or Shot 8.

**Shot 12 checks before recording:** the pinned run has a `place.shared` (if not, replace that sentence with a sourced talking point), and Your voice actually differs from Generic (needs a link with her writing; see pitch.md 1:40).

**Shot 14 numbers:** only say the measured time. Sim + warm cache is 43.3 s; if we record over real iMessage, use what the stopwatch says on that take, and if it's the sim, the caption says "sim".

## 4. Other cuts from the same footage

| Cut | Length | Where it goes | How |
|---|---|---|---|
| Hero | ~2:00, 16:9 | Submission form | §3 |
| BIP final post | 0:60, 16:9 + 9:16 | Build in Public final post (by 3:30 PM) | pitch.md's [60-second cut](../dev/demo/pitch.md#60-second-cut) script, using Shots 1, 5, 7–8, 10, 12, 13, 14, 15. For 9:16, reframe around the cursor and the phone; the phone shots are already vertical |
| Teaser | 0:15, 9:16 | A BIP post at ~11 AM to build interest | Shot 8 (source chip → highlighted quote → rejected list) + "Our AI proposed these. We threw out 29." + logo |
| Room fallback | the hero cut, no music | Demo laptop desktop | Export a second copy with VO only, in case we narrate live over it |

## 5. Production

### Screen capture

- **Tool:** [Screen Studio if anyone has it] (automatic zoom-to-cursor and smoothing) or OBS / QuickTime at native resolution, with zooms added in the edit. Record at **2560×1440 or higher, 60 fps** so we can push in on a source sentence without blur.
- **Clean browser:** a fresh Chrome profile, bookmarks bar hidden, no extensions, no notifications, Do Not Disturb on, zoom **125%**, window exactly 16:9 (1920×1080 at 2×). Hide the dock. Close everything with a red badge.
- **Cursor:** larger cursor (System Settings → Accessibility → Display → Pointer size, one notch up). Move slowly and deliberately; pause 1 s on anything you click so the editor has a beat.
- **One beat per take.** Record each shot on its own, 3 takes each, starting 2 s before the action and ending 2 s after. Name files `S07_t2.mov`.
- **Real data:** use the pinned live run (`?demo=demo`) for Shots 5, 10, 12 so names and phase 2 replay exactly. Shot 7 is a **live run on a warm cache** (`pnpm warm` first, same goal and link) so it's real and fast. Press `d` to make sure the debug overlay is off.
- **Uncut proof:** Shot 7 is one continuous take with a visible clock (a corner stopwatch overlay, or the menu-bar clock left visible for that shot only). That's the answer to "is this real?" without saying it.

### Phone

- **Screen:** iPhone over cable to QuickTime (File → New Movie Recording → pick the iPhone) for crisp Text Bridge and Path Card captures. Set the phone clock to look normal, full battery, Do Not Disturb, no carrier clutter if possible.
- **B-roll (Shot 13, and Shot 1 if Option A):** a real hand holding the phone, shot on a second phone at 4K/30, locked on a table or leaning on a mug, soft window light from the side, plain background. Two angles: over the shoulder, and tight on the screen. This is the one human shot in the video; don't skip it.

### Voiceover

- **Who:** [SPEAKER], the calmest voice on the team. One person for the whole VO.
- **Where:** the quietest small room (a closet full of jackets beats an empty classroom). Phone voice memo 15 cm from the mouth, slightly off-axis, or a lav if anyone has one. Record room tone for 10 s.
- **How:** read the VO column of §3 straight through 3 times, then pick up flubbed lines. Smile on the hook and the close. Leave a breath between beats; the editor will tighten.
- Record VO **before** editing picture, then cut picture to the VO.

### Music and sound

- One low, warm instrumental bed (YouTube Audio Library or another royalty-free source; note the track and licence in the description). Duck it under VO by ~15 dB, let it swell under chapter cards and the close.
- Keep real UI sound and the real vouch audio. Add a soft click on chip taps and a subtle whoosh on chapter cards, nothing more.

### Graphics

- **Colours and type from the deck:** Stan purple `#6355FF`, navy `#131F60`, mint `#30FFB4`, mist `#F2F4F8`, Plus Jakarta Sans.
- **Reuse the deck as motion graphics:** screen-record `deck/` slides 01, 02, 04 and 09 at 60 fps (`pnpm dev` in `deck/`, full screen, step through). They're already animated and on brand.
- **Chapter cards, stat card, end card:** built in [`cards.html`](cards.html); fill its `[BRACKETS]` first. Navy background, mint number, white title, 2 s, same layout all three times. This is how the Requirements score gets earned in a muted viewing.
- **Captions burned in** for every VO line (judges watch on mute). Two lines max, bottom-centre, white on a soft navy pill.
- **Thumbnail / first frame:** the orbit around [TARGET] with the counter, title "We threw out 3 of every 4 links our AI proposed".

### Edit

- [EDITOR] in [CapCut / DaVinci Resolve / iMovie], 1920×1080, 30 fps timeline (60 fps footage gives smooth push-ins).
- Order: lay the VO, place chapter cards, drop shots under each line, then trim. Push-ins (110–130%) on every click; no spinning transitions, just cuts and the occasional quick dissolve into a chapter card.
- Remove every loading pause except the one in Shot 7. Speed ramps are allowed only with a visible "N× speed" badge.
- **Export:** H.264, 1080p, ~16 Mbps, AAC 320 kbps, loudness around −14 LUFS. Upload to YouTube **unlisted** [or wherever the form wants], and keep the file on the demo laptop desktop and in the team drive.

## 6. Prep list, with owners and times

Times are Sun Dec 6 (ET). Feature freeze is 10 AM, so nothing about the product should change between capture and lock.

| By | Task | Owner |
|---|---|---|
| 8:30 AM | Pick the hook (§2): is there a real vouch? A reply? | [OWNER] |
| 8:30 AM | Pinned demo run exists on the hosted DB (`--pin demo`), has a shared place, and Your voice ≠ Generic (checklist "Night before") | [OWNER] |
| 8:30 AM | Fill [CREATOR], [TARGET], [BRAND], [BRIDGE], [SHARED PLACE], [HANDLE] in this file from the pinned run | [OWNER] |
| 9:00 AM | Fresh Chrome profile, cursor size, DND, hosted URL open at 125% | [OWNER] |
| 9:00 AM | Check the submission form: length limit, where the video goes (YouTube link? upload?), required sections | [OWNER] |
| 9:00–10:00 | Capture Shots 5, 7, 8, 10, 12, 13 (browser), 3 takes each. `pnpm warm` right before Shot 7 | [DRIVER] |
| 9:00–10:00 | Record deck slides 01, 02, 04, 09 | [OWNER] |
| 10:00–10:30 | Phone: Shot 13 B-roll with [BRIDGE] or a teammate standing in (say so if it's a teammate), Shot 14 Text Bridge recording with a stopwatch | [OWNER] |
| 10:30 | Record VO (§5) | [SPEAKER] |
| 11:00 | Post the 15 s teaser (§4) | [OWNER] |
| 10:30–12:30 | Edit hero cut | [EDITOR] |
| 12:30 | Team watches it **on mute**, then with sound. Can a stranger name all three prompt parts? Is every number in pitch.md's table? | everyone |
| 1:00 PM | **Lock.** Export, upload unlisted, test the link in a private window | [EDITOR] |
| 1:30 PM | Cut the 60 s BIP version (16:9 + 9:16) | [EDITOR] |
| 3:30 PM | BIP final post up with the 60 s video | [OWNER] |
| 4:00 PM | Submit: repo, video link, description | [OWNER] |

## 7. Before we lock: the judge test

Watch the export once on mute and once with sound, and answer each of these with a yes:

- [ ] Within 7 s, is there something real and human (a voice, a reply, or the rejects)?
- [ ] Are all three prompt parts named on screen?
- [ ] Is there one uncut stretch of a real run with a clock?
- [ ] Does the source chip → highlighted sentence moment read clearly at laptop size?
- [ ] Does the Stan Store link appear as the input and as the **Book a call** destination?
- [ ] Is every number from pitch.md's table, with its footnote on screen where it's shown?
- [ ] Is every mock or sim shot labelled, and every speed-up badged?
- [ ] Do captions cover every spoken line?
- [ ] Does it end on the line, the team and the repo URL, not on a fade to black?
- [ ] Is it under [SUBMISSION LIMIT]?

## 8. If something isn't ready

| Missing | Do this instead |
|---|---|
| No real vouch | Hook option C. In Shot 13 a teammate plays the bridge and records live; caption "teammate as [BRIDGE]" |
| No pinned live run | Record `?mock=1`, label every frame **mock data**, and drop the live numbers from Shot 9 (never show live counts next to mock names) |
| Live run slow or failing at 9 AM | Shot 7 from the pinned replay, with the caption "recorded live run, replayed", and no clock |
| BlueBubbles not working | Shot 14 on `/dev/phone`, caption "sim; the same conversation runs over iMessage" |
| No shared place in the pinned run | Shot 12 points at a sourced talking point; cut the [SHARED PLACE] sentence |
| Running out of time at noon | Ship the 60 s cut as the submission video; it already covers all three parts |
