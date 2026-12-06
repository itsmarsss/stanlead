# Build in Public post drafts

Drafts for #34, refreshed after the first real run (Sun Dec 6). Each one is drawn from a real DEVLOG or DECISIONS entry, and every number in it comes from that entry (the source is under each post). Edit freely, but don't add a number that isn't in the source. Post a link to each as a comment on #34. **The final post goes up by Sun 3:30 PM.**

Posts 9–16 are tonight's arc (Sun Dec 6): the surname rule, the rejected count, shared places, memory, texting StanLead, the message linter, asking who you know, and the first real run. Suggested order: 9 → 10 → 14 → 15 → 16 → 13 → final (11 and 12 are mock-data only; post them last or skip).

Rules: no names of real people found in runs, testers or judges without their OK (the live-run quotes below are anonymised on purpose; "Marcus Chen" and "Priya Raman" are our made-up test personas). Screenshots marked *mock data* show the synthetic fixture (Maya Lee, Glow Recipe, etc.); say so in the post or crop the names.

Tag the event and Stan on each post.

---

## 1 · The first live run

> Our first real end-to-end run of StanLead took 112 seconds, and 3 of the 9 people it found around the target belonged to someone else with the same name.
>
> Two fixes later, the same goal: 41 seconds, targets properly scored, 0 wrong-person links.
>
> The lesson: checking that a quote is on a page proves the sentence exists. It doesn't prove the page is about your person.

**Source:** DEVLOG Sat Dec 5, ~7 PM (Mars + Claude), "first live end-to-end runs".
**Image:** `dev/docs/images/restyle/after-desktop-orbit.jpg` (*mock data*), or a fresh screenshot of a live orbit.

---

## 2 · The namesake bug (D30)

> Bug of the night: our quote check passed a link that was real, just about the wrong person.
>
> Run 1 found one "verified" connection for a target. The page did list both names side by side. It never mentioned the company the target works at. Different person, same name. 5 of 6 follow-up searches chased namesakes.
>
> The fix: a page only counts for a target if it names their company. Run 6, same goal: 0 namesake links.
>
> We lose a few real links this way. A missing link costs a little. A link to the wrong person breaks the whole promise.

**Source:** DEVLOG Sat Dec 5, 11:55 PM (Tim), "first live runs, namesakes and data brokers"; DECISIONS D30.
**Image:** the honesty counter's **rejected** list open (`dev/docs/images/restyle/after-desktop-orbit.jpg` shows the counter, *mock data*).

---

## 3 · No data brokers, ever (D31)

> After fixing namesakes, the biggest "circles" around our targets came from people-data broker sites, with email domains and part of a phone number in the quotes.
>
> Those are now blocked as a source, always, whatever the settings say. Company sites, press and public org charts stay.
>
> Run 6: 0 broker pages. Cost of a fresh run: $0.025 to $0.036.

**Source:** DEVLOG Sat Dec 5, 11:55 PM; DECISIONS D31.
**Image:** none in `dev/docs/images/`. Text-only post, or a screenshot of the sources list on a live run.

---

## 4 · It works for any goal (D34)

> We built StanLead with creators in mind, and the research showed it: every search looked for podcasts, panels and campaigns.
>
> So we took that out. Now the goal decides what a connection looks like. For "find a small web design agency to rebuild our company website" it searched for case studies, clients and testimonials, and found the founder of a local agency with a 0.9 fit.
>
> Same tool for a brand deal, an investor, a contractor or a mentor.

**Source:** DEVLOG "research works for any goal (D34)" (Tim + Claude, Sun Dec 6) (PR #65, merged).
**Image:** `dev/docs/images/motion/after-desktop-input-v2.jpg` (the input screen with the agency, contractor and investor examples).

---

## 5 · The motion pass (D33)

> StanLead felt static: an empty goal box, and blank space while research ran.
>
> Now the empty box types out example goals behind a little typing bubble (Tab takes one), people drift into the orbit as they're verified, and the counters count up. Every animation is opacity and transform only, so nothing on the page jumps, and with reduced motion turned on you get the final state at once.

**Source:** DEVLOG Sun Dec 6 (Tim + Claude), "motion, typing suggestion, skeletons (D33)"; DECISIONS D33. Measured: layout shift 0 at rest at 1440 × 900 and 375 × 812.
**Image:** `dev/docs/images/motion/typing.gif`. Alt: `dev/docs/images/motion/after-desktop-autocomplete.jpg` (ghost-text autocomplete).

---

## 6 · Before and after the restyle (D32)

> Our first redesign got rejected in review: "agentic" and lopsided. Second try: one font, one grid, one card shape, and a lot less text.
>
> Side effect we measured: while people stream into the orbit, the phone layout used to shift 0.49. Now 0.12. At rest, 0.

**Source:** DEVLOG Sun Dec 6, early (Tim + Claude), "visual restyle and shorter copy (D32)"; DECISIONS D32.
**Image:** `dev/docs/images/restyle/before-desktop-orbit.jpg` next to `dev/docs/images/restyle/after-desktop-orbit.jpg` (*mock data*). Phone: `before-mobile-orbit.jpg` / `after-mobile-orbit.jpg`.

---

## 7 · LinkedIn's export changes on Dec 20

> Heads-up for anyone building on LinkedIn data exports: from Dec 20, 2026, Connections.csv drops the Company and Position columns.
>
> StanLead lets you upload that file to light up people you already know. Without a company, we now only match on an exact full name (two or more words, never surname-only), label it "your LinkedIn connection (no company in export)", and never use it to place someone at a company. The file is read in your browser; only names and a few fields reach our server.

**Source:** DEVLOG Sun Dec 6 (Mars + Claude), "connections CSV without a company column"; DECISIONS D29 (what reaches the server); the Dec 20 change is in `dev/research/passive-graph-engine.md` (LinkedIn help 50191).
**Image:** `dev/docs/images/restyle/after-desktop-18-boosters-used.jpg` (*mock data*).

---

## 8 · What we won't build: passive scraping

> We researched a browser extension that would quietly watch your Instagram, LinkedIn and inbox to build your network. We're not building it.
>
> It breaks the platforms' terms (LinkedIn's names browser plugins), it fails Chrome Web Store's Aug 2026 "strictly necessary" rule, and Canada's privacy commissioner already ruled against shadow profiles of non-users in 2018.
>
> The honest version: a graph built only from things people chose to give. Starting with the one we already have, a friend's voice vouch on a Path Card.

**Source:** `dev/research/passive-graph-engine.md`, executive summary (research only, nothing built; sources checked Dec 5, 2026).
**Image:** none. Use `dev/docs/images/restyle/after-desktop-card-target.jpg` (the Path Card's target view, *mock data*) to show the vouch.

---

## 9 · The namesake bug, part two: the surname rule (D35)

> Our test persona "Marcus Chen", a SaaS founder in Toronto, got linked by our own pipeline to a cardiologist. And to a famous radio host, from a quote that never named him at all.
>
> Why: the check "both names within 600 characters of the quote" accepted a bare surname. Any stray "Chen" on the page counted as Marcus.
>
> Now a surname or a first name alone never counts as naming someone, and a page about *you* only counts if it's one of your links or names your company or handle. On the next 9 live runs: 0 links on the user's side, and 14 pages correctly rejected as being about someone else with the same name.
>
> We'd rather show you nothing than show you a stranger.

**Source:** DEVLOG Sun Dec 6, "A-side edges must name the user (D35)" and "A-side pages must name the user's org (D35 follow-up)"; DECISIONS D35; `/tmp/live2-report.md`, "Before and after" (0 A-side edges, 14 `not_about_a`). The real people in those quotes (the cardiologist, the radio host, a CEO) stay unnamed.
**Image:** the honesty counter's **rejected** list open on a live run, showing a "not about you" reason. [SCREENSHOT TO TAKE: live run, crop names of real people].

---

## 10 · We throw out 3 of 4 links our own model proposes

> Across four cold live runs tonight, StanLead read 215 public pages, verified 9 links and rejected 29 candidate links its own model had proposed.
>
> That's about 3 of every 4 thrown out. A link only survives if its quote is really on the page, both full names sit close to it, and the page names the person's company. The model proposes; code decides.
>
> And we show the rejects. The "rejected" number under the orbit opens the full list, with the reason for each.
>
> Bonus bug from the same night: our "verified" counter said 58 where there were 47 distinct links, because repeated evidence counted twice. The honesty counter can't be dishonest, so it now counts distinct facts.

**Source:** `/tmp/live4-report.md`, "Pitch numbers" (four cold first runs, one per goal, after all fixes: 215 pages, 9 verified, 29 rejected; 29 of 38 thrown out). Don't mix in the earlier round-two totals from `/tmp/live2-report.md` (189 / 11 / 39, before D43). DEVLOG "one person, one id; exact honesty counts (D43)" for 58 vs 47.
**Image:** the honesty counter counting up during a live orbit, then the **rejected** list open. [SCREENSHOT TO TAKE]. Fallback: `dev/docs/images/restyle/after-desktop-orbit.jpg` (*mock data*, shows the counter).

---

## 11 · Things to talk about: places you've both been (D39)

> A shared friend is the best intro. A shared place is the next best thing to talk about.
>
> StanLead now looks for events, schools, shows and orgs on both sides: yours, and the person you want to reach. Each one needs a quote that names the place and the person, checked against the page. Then plain code matches them, same name and same year. No model gets to decide that you "both" did something.
>
> On our test data: "You and Maya both took part in Creator Week 2025," with both quotes re-verified.
>
> It also steers research toward your world: "Following lead: Creator Week 2025 panel — mentions Toronto, like you."

**Source:** DEVLOG "the orbit leans toward the user's world (D39)"; DECISIONS D39. **Mock data:** Maya and Creator Week 2025 are the synthetic fixture; no live run yet ("the weights are untuned guesses"), so don't claim it on real data unless the pinned run shows one.
**Image:** the Things to talk about tab with the shared-place line (*mock data*), or the feed line "— mentions Toronto, like you" next to the orbit (*mock data*). [SCREENSHOT TO TAKE]

---

## 12 · StanLead remembers who you know (D40)

> Every search used to start from zero. Tap "I know Jordan" once, and the next goal made you find Jordan again.
>
> Now StanLead remembers your taps. On your next goal, the moment Jordan shows up anywhere near the person you want to reach, the chip already glows: "You told StanLead you know Jordan Park (Sun Dec 6), know well."
>
> Two rules: it's labelled as yours, never as public evidence, and a memory never makes a path by itself. You still tap. Untap, or say "I don't know them", and it forgets.

**Source:** DEVLOG "Bridge remembers who you know (D40)"; DECISIONS D40. Jordan Park is the synthetic fixture (*mock data*).
**Image:** a second goal with the remembered chip glowing and its grey "You told StanLead" pill. [SCREENSHOT TO TAKE]. DEVLOG's idea: Text StanLead, second goal from the same phone, Jordan is number 1 before you reply.

---

## 13 · Text StanLead

> No app, no login: text StanLead a goal.
>
> It asks who you are in one line, texts back a numbered list of people near the person who can say yes, you reply with the numbers of the ones you know, and the path, things to talk about, the ask and a Path Card link come back as texts.
>
> On our fake phone, first text to Path Card link: 43 seconds. [Real iMessage, from a real iPhone: TIME.]
>
> It only ever replies to you, and it never sends anything to anyone else.

**Source:** DEVLOG "Text Bridge on a fake phone (#58)" and "Text Bridge over real iMessage, code half (#59)"; `/tmp/live2-report.md`, "Text Bridge" (43.3 s end to end on the sim, warm cache; a cold run is about +10 s). The real-iMessage number is a gap until #59's smoke test 3: delete the bracket rather than guess.
**Image:** the fake phone thread at `/dev/phone`, goal to Path Card link in one screen. [SCREENSHOT TO TAKE]. Better: the 60 s screen recording from imessage-setup.md smoke test 3.

---

## 14 · Our linter caught the model inventing an endorsement (D38)

> Our model wrote an opener that said "[Friend] thought we should connect." The friend hadn't agreed to anything yet. Another draft said "My card is here: [card link]". Another invited someone to a workshop that had happened ten days earlier.
>
> So messages now pass a founder's rubric, written into the prompt and checked again in code: the opener under 60 words, starting with something the person actually did; one ask; one easy out; no claimed endorsements; no placeholders; past events in the past tense.
>
> Before: 4 of 4 drafts failed, openers 91 to 114 words. After: 4 of 4 passed on the first try, 49 to 58 words.
>
> And "Your voice" now means something: a style card from your own writing. If you never open with "Hi" or sign off, neither does StanLead. Generic still does.

**Source:** `/tmp/live2-report.md`, "Message quality" (the invented endorsement, "[card link]", the Nov 25 workshop on Dec 5; the friend's real name stays out); DEVLOG "messages pass a rubric; voice from a style card (D38)" (11 live calls on two fixtures); DECISIONS D38.
**Image:** the same ask, Your voice vs Generic, side by side (DEVLOG 📸; *mock data* if taken on the fixture). [SCREENSHOT TO TAKE]

---

## 15 · Ask, don't hope (D49)

> StanLead used to hope you'd spot someone you know around the person you want to reach. Most people won't, at first.
>
> So now it asks: "Anyone you already know in this world?" Name one person. StanLead checks them against every target's world first, and if a public page links them, they're already a path.
>
> If nothing checks out, you get the most specific sourced way in, not a dead end. Nothing is invented either way.

**Source:** DECISIONS D49 (live, round six: the given name was the first orbit query; 3.6 s later she was in the target's org ring and both ranked paths went through her). No other numbers.
**Image:** the feed line "Checking [NAME], who you said you know", or the Text StanLead question. [SCREENSHOT TO TAKE] (*mock data* if taken on the fixture).

---

## 16 · The first real run

> Every test run until 3 AM used made-up personas. Then a teammate ran his own goal: a 20-minute chat with a product manager at a big Canadian tech company, about breaking into PM. One link: his GitHub.
>
> StanLead found three product people there in 25 seconds. The best fit on paper had posted his own farewell in April, so StanLead flagged him as gone. It read 58 pages, kept 7 links and threw one out, because the podcast transcript misspelled the person's surname. We don't guess.
>
> Then the part we'd never tested: he looked at the people around them and said "I know him." He tapped a friend on that team. StanLead wrote the ask, his friend opened the Path Card and recorded a voice vouch.
>
> No reply yet. But the loop closed for a real person.

**Source:** DEVLOG "first real recognition test" (run `r_dbbaeb5f713f`: 58 pages, 7 verified, 1 rejected, targets in 25 s); the stale flag is the run's `targets[0].stale` (commit 4f37a62); the vouch is card `zcbf-LQGr0` (vouched, level intro, not accepted). Names of the target, the friend and the company stay out unless they OK it (Kenny is our teammate: ask him too).
**Image:** the Path Card's ladder at Vouched, with names cropped. [SCREENSHOT TO TAKE]

---

## Final post (Sun by 3:30 PM)

> 30 hours, one question: can you reach anyone through someone you already know?
>
> StanLead: give a goal and one link. It finds the people who can say yes, shows the people around them with a checked public source for every link (and the ones it threw out: across four cold runs last night, 29 of 38), and you tap who you recognise. It writes the path, what to talk about and the ask, and your friend vouches by voice on a Path Card. Or just text it.
>
> Built for creators: the same engine runs a brand deal. Our first real user was a student: he recognised a friend near the team he wanted to reach, and that friend vouched by voice. [N more people at HackAI tried it; M recognised someone.]
>
> [60-second video]

**Source:** 29 of 38: `/tmp/live4-report.md`, "Pitch numbers" (four cold runs, one per goal); the real run: DEVLOG "first real recognition test" and card `zcbf-LQGr0` (vouched, not accepted: don't claim a reply). Fill the bracket from #26 only; delete it rather than guess.
**Video:** the 60-second cut in [pitch.md](pitch.md#60-second-cut).
