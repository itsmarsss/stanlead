# StanLead launch film: v2 treatment

v1 was a narrated screen recording of mock data. The user's verdict: "stale and boring… not just a stupid show-the-app type shit." v2 is a **motion-design film** about one true story, with the real app as brief proof inserts, not the backbone.

**Lock 1:00 PM Sun Dec 6. Devpost: horizontal, 2:00 max. Target 1:40–1:50.**

## The story (fictional example; revised 7:15 AM)

**The pinned run `r_dbbaeb5f713f` (Kenny/Nikolai/Shopify) is NOT usable: the user says those were random test runs. Use none of its names, quotes, audio or numbers.**

The film tells a **clearly labelled example** in StanLead's synthetic world (the `?mock=1` fixtures, brands renamed for the video). Every *mechanism* shown is real app behaviour. The *people* are fictional, and the first frame says so ("An example. Names are fictional.").

- **You:** Kay Brooks, a beauty creator, 40k on YouTube, `stan.store/kaybeauty`. Narration is second person ("you"), not a fictional first person.
- **Goal:** a paid brand deal with an indie skincare brand.
- **Who can say yes:** Maya Lee, partnerships at **Dewline** (fictional). The other targets come from the fixture (e.g. Dev Rao at Fable Skin).
- **The gate:** the model proposes a link (Maya Lee ↔ Lena Ortiz, the fixture's real reject); the quote isn't on the cited page, so the link **shatters**. Rule: the quote must be on the page, both full names close to it, and the page must name the company.
- **Stale catch (real feature, illustrated):** one candidate's own post says they moved on, so they're flagged and moved down. Keep it brief and generic ("their own post says they left in March"), and label the whole film as an example.
- **Recognition:** you recognise **Jordan Park** (another creator) in Maya's orbit.
- **Path:** You → Jordan → Maya. The receipt is the fixture quote "Panel: Building brand-creator trust, with Maya Lee (Dewline) and Jordan Park" (Creator Week 2025, a shared place).
- **Messages:** the ask in your voice, learned from your Stan bio, using the fixture message text.
- **Vouch:** Jordan's voice vouch on the Path Card is a **scratch TTS voice clearly labelled as an example** (no real person's voice). The brand books a call on your **Stan page**.
- **Real numbers**, only on their own card: across 4 cold live runs on Dec 6, 215 pages read, 9 links kept, 29 of 38 proposed links thrown out.
- **Live proof:** one short live run on the StanLead UI with names blurred ("Live run · names blurred").

## Look and feel

- **Language:** the network itself is the hero. A dark navy 3D "graph space" (Stan navy `#131F60` → near-black). People are soft glowing nodes, pages are frosted-glass cards, and links are light threads. One continuous camera drifts and dives through it, Apple-keynote / Linear-launch calm: slow eased dollies, depth of field, light bloom on mint `#30FFB4` and purple `#6355FF`. Plus Jakarta Sans. StanLead mark: the arch between two dots (`components/Brand.tsx`), accent colour as on main.
- **Type:** kinetic typography carries the story beats. Big, few words (≤ 6 per line), per-word or per-letter reveals with masks, never more than one idea on screen.
- **UI:** key app moments are **recreated as pristine animated components** (target card with a stale stamp, quote with the highlighted sentence, the rejected link, the path, the Path Card on a phone) so they can move, morph and be lit like product shots. **Real app footage** from the pinned run appears as 2–3 s proof inserts in a floating browser, labelled "the real run", so it's never a mockup-only film.
- **Sound:** music-led, and the edit cuts on the beat. Sound design for every event: node pings, thread "zips", glass whooshes for page cards, a crunchy shatter for the thrown-out link, a soft "lock" when the path completes. The real vouch is the emotional peak, with the music pulled back under it.
- **Voice:** sparse VO (about 90–110 words), second person ("you"), calm and confident; scratch TTS, and a teammate can re-record later. Burned-in captions.

## Beat sheet (~1:45, fictional example world)

| # | Time | Beat | Picture | Words (VO or type) |
|---|---|---|---|---|
| 1 | 0:00–0:07 | Cold open | Black. Small type: "An example. Names are fictional." Then one small mint node breathes: you. Far away in depth, a dim cluster (the brand). | type: "You want a brand deal." |
| 2 | 0:07–0:13 | The gap | Pull back: an empty void between you and the brand. A cold DM bubble arcs across, gets "Seen", fades to nothing. | VO: "Cold DMs to brands get ignored. Deals go to creators someone vouched for." |
| 3 | 0:13–0:19 | Title | Threads draw the StanLead arch between two dots; the lockup lands. "Reach anyone through people you already know." | VO: "StanLead finds that someone." |
| 4 | 0:19–0:34 | Research their side | Paste `stan.store/kaybeauty` + goal (kinetic, a few frames). Dive into the cluster: glass page cards stream past (fixture domains: dewline.example/about, creatorweek.example/2025/panels…), sentences highlight, threads form. Three target cards rise (Maya Lee · Partnerships, Dewline; others from the fixture) with fit bars. Label "1 · who can say yes". | VO: "Paste your Stan Store link and a goal. It reads their side of the web, and finds the people who can say yes." |
| 5 | 0:34–0:40 | Stale catch | A candidate's card; their own post card slides in, "…moved on in March" highlights; stamp "Moved on" thunks; the card sinks. | VO: "If someone's moved on, it notices." |
| 6 | 0:40–0:53 | The honesty gate (hero moment) | A thread forms Maya ↔ Lena; zoom into the cited page; a scan finds no matching sentence: "quote not on the page"; the thread **shatters** into particles. Counter morphs into a rule line: "quote on the page · both names · the company". 2 s live-proof insert (blurred live run, "Live run · names blurred"). | VO: "Every link has to prove itself: the quote must be on the page. If it isn't, the link is thrown out, and shown to you." |
| 7 | 0:53–0:58 | Real numbers | A clean type card: "Across 4 live runs: 215 pages read · 29 of 38 proposed links thrown out." Hard cuts both sides. | VO: "Across our live runs, we threw out twenty-nine of thirty-eight." |
| 8 | 0:58–1:07 | Recognition | Pull back to the orbit rings around Maya: names drift; Jordan Park brightens; a tap ripple, "Know well". Label "2 · who can introduce you". | VO: "You don't remember your network. You recognise it." |
| 9 | 1:07–1:21 | The path | A thread races You → Jordan → Maya and locks with a chime; the receipt floats up ("Panel: Building brand-creator trust, with Maya Lee (Dewline) and Jordan Park"). The ask types itself, in your voice. Label "3 · what to say". | VO: "The path, with proof on every hop, and the ask written in your voice. You send it yourself." |
| 10 | 1:21–1:33 | The vouch | A phone rotates in from depth with the Path Card; ladder Found → Confirmed → Vouched; Jordan's vouch waveform (scratch voice, caption "example voice"); "Book a call with Kay" → stan.store/kaybeauty. | VO: "Your friend vouches by voice, and the brand books a call on your Stan page." |
| 11 | 1:33–1:45 | Close | A quick "Text it, too" thread pops in; the graph pulls back into a constellation that resolves into the lockup. "Built for creators on Stan." Team, repo. | VO: "StanLead. Reach anyone through people you already know." |

Cuts: **Hero** (above), **BIP60** (beats 1, 3, 6, 7, 8, 9, 10, 11), **Teaser15** 9:16 (beat 6 shatter → beat 7 numbers → lockup). Burned-in captions everywhere.

## Names

All names are fictional (fixture world). Never use real brands; the renames are Glow Recipe → Dewline, Topicals → Fable Skin, Bubble Skincare → Lumen Skin, and Dew Drops → Daily Dew Serum. No real person's name, voice or face anywhere except the team's names on the end card.

## Production: who does what

All work happens in `video/`, inside the existing Remotion project (`video/app`).

| Workstream | Owner | Output |
|---|---|---|
| A. Story data | data agent | `video/app/src/story/run.ts`: typed, real facts from the snapshot (names with the privacy flags, quotes, domains, counts, timings) |
| B. Graph space (3D) | 3D agent | `@remotion/three` scenes: void + nodes + threads + glass page cards + camera rig, frame-deterministic; beats 1–8 and 11 |
| C. Product-shot components | UI motion agent | recreated, animated: target cards + stale stamp, quote highlight, shatter, path lock, message typing, phone Path Card with waveform, text thread |
| D. Script, VO, music, SFX | audio agent | v2 VO (scratch TTS + teammate teleprompter), example vouch voice, music with a real build, rich SFX pack, timing.json |
| E. Real proof inserts | footage agent | 2–3 s clips of the StanLead UI from origin/main: mock-mode inserts (labelled) and one live run with names blurred |
| F. Direction and edit | editor agent | assembles `HeroV2`, beat timing to music, captions, renders, review filmstrips |
| G. Critic | critic agent | judge plus motion-design critique on filmstrips, two rounds |

Quality bar: every frame looks designed. Nothing static for more than 1.5 s. Motion eased (spring or cubic), with no linear moves. Text never cut or clipped. Real Chrome GPU render (`--gl=angle`), checked on filmstrips, not single stills.
