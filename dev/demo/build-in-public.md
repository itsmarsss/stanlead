# Build in Public post drafts

Drafts for #34. Each one is drawn from a real DEVLOG or DECISIONS entry, and every number in it comes from that entry (the source is under each post). Edit freely, but don't add a number that isn't in the source. Post a link to each as a comment on #34. **The final post goes up by Sun 3:30 PM.**

Rules: no names of real people found in runs, testers or judges without their OK. Screenshots marked *mock data* show the synthetic fixture (Maya Lee, Glow Recipe, etc.); say so in the post or crop the names.

Tag the event and Stan on each post.

---

## 1 · The first live run

> Our first real end-to-end run of Bridge took 112 seconds, and 3 of the 9 people it found around the target belonged to someone else with the same name.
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

> We built Bridge with creators in mind, and the research showed it: every search looked for podcasts, panels and campaigns.
>
> So we took that out. Now the goal decides what a connection looks like. For "find a small web design agency to rebuild our company website" it searched for case studies, clients and testimonials, and found the founder of a local agency with a 0.9 fit.
>
> Same tool for a brand deal, an investor, a contractor or a mentor.

**Source:** DEVLOG "research works for any goal (D34)" (Tim + Claude, Sun Dec 6) in PR #65. **Post only once #65 is merged.**
**Image:** `dev/docs/images/motion/after-desktop-input-v2.jpg` (the input screen with the agency, contractor and investor examples).

---

## 5 · The motion pass (D33)

> Bridge felt static: an empty goal box, and blank space while research ran.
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
> Bridge lets you upload that file to light up people you already know. Without a company, we now only match on an exact full name (two or more words, never surname-only), label it "your LinkedIn connection (no company in export)", and never use it to place someone at a company. The file is read in your browser; only names and a few fields reach our server.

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

## Final post (Sun by 3:30 PM)

> 30 hours, one question: can you reach anyone through someone you already know?
>
> Bridge: say a goal. It finds the person who can say yes, shows the people around them with a public source for every link, and you tap who you know. It writes the path, the things to talk about and the ask in your voice, and your friend vouches by voice on a Path Card.
>
> [N people at HackAI tried it; M recognised someone near their target.] [Our real intro: the ask, the vouch, the reply.]
>
> [60-second video]

**Source:** fill the brackets from #26 and #24 only; delete a bracket rather than guess.
**Video:** the 60-second cut in [pitch.md](pitch.md#60-second-cut).
