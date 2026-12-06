# Decisions

**D1–D13** were made while writing the v2 spec. They're listed, with which ones were later replaced, in [docs/03-architecture.md § Design decisions log](docs/03-architecture.md#design-decisions-log).

**D14–D27** below make up the **v3 recognition flow**, approved Sat Dec 5, ~10:30 AM, after two critical review passes (see [plan-compare.html](plan-compare.html) for the earlier comparison of Bridge and Keystone).

---

### D14 · Recognition, not recall or import
**Context:** v2 found A's network by searching the public web for A, which is exactly where an ordinary user's relationships are thinnest. The overlap of A's circle with the target's was likely empty on a random goal.
**Decision:** Research the **target's** side (where public evidence is rich) and show those people to the user, who taps the ones they know. A tap confirms A → B; the B → D link already has a source. Research on A's public footprint survives only as suggestions (D19).
**Spec:** 05 § Step 4, § Know taps; 06 § Orbit view.

### D15 · One orbit screen; taps stream during research
**Decision:** The research feed, confirmation cards and ranking screen merge into one **orbit** screen. People appear as they're verified, and the user taps while research continues, so the wait becomes the interaction. **Find my path** (`POST /api/run/:id/paths`) starts phase 2 and stops any research still running. There is no pause state (replaces D13).
**Spec:** 03 § Run state machine; 04 § Routes; 06 § Screens.

### D16 · Named targets
**Decision:** If the goal names a person ("get on Ali Abdaal's podcast"), they become a target, plus 1–2 reachable people who decide for them (producer, booker, partnerships lead).
**Spec:** 05 § Step 2, § Step 3.

### D17 · LinkedIn search results as snippet evidence
**Decision:** LinkedIn search results (title + snippet) are allowed as evidence for "who holds this role at this org", parsed by `lib/linkedin.ts`. **LinkedIn pages are never requested** (changes D12).
**Spec:** 05 § Web search, § LinkedIn search results.

### D18 · One hosted instance with a volume
**Context:** The live pipeline needs the internet anyway; Path Cards must open on other people's phones at any hour; phones need HTTPS for the mic.
**Decision:** Railway (or Fly), exactly one instance, a persistent volume at `/data`. A local copy is kept only for offline replay (replaces D4).
**Spec:** 03 § Process model; 07 § Hosting.

### D19 · "We think you know them" suggestions
**Decision:** A's public footprint (own links, collab and podcast searches, handles) is extracted with the same prompt. People found both there and in an orbit glow as suggestions, with the receipt. Suggestions never create a path without a tap.
**Spec:** 05 § A-side suggestions.

### D20 · Path Card, consent ladder and voice vouch (from Keystone)
**Decision:** The output travels as one card. The bridge view has 4 vouch options and a voice recording; the target view has the path, the vouch audio, the opener and **Book a call** (A's Stan Store). Ladder: Found → Confirmed → Vouched → Accepted. For the demo, the **real** bridge records the **real** vouch; a teammate plays the bridge only as a fallback.
**Spec:** 04 § Routes (cards); 06 § Path Card pages; 07 § Database.

### D21 · Scope cuts for speed
**Decision:** Cut two-hop paths, the nickname map and LLM merge pass (resolution is incremental: handles, name + org, initials), spec-chip editing and the rerun route (replaces D11), the voice brain-dump, the separate ranking screen, the pause/expiry state, and the full budget-and-fallback machinery (steps just stop at their timeout). Mention ids are replaced by the incremental index (replaces D8).
**Spec:** 05 § Runner, § People index.

### D22 · Dormant ties
**Decision:** A voice note never lowers closeness just because it's been a long time. `lastContact: years_ago` shows a "dormant tie" badge and **doesn't change the score**.
**Spec:** 05 § Know taps and voice notes.

### D23 · Three targets, page caps
**Decision:** 3 targets (not 5), at most 10 pages per target (first wave + one lead round) and 8 for suggestions, so people appear within ~30 s live.
**Spec:** 05 § Step 4; 07 § Page caps.

### D24 · Lead-following round
**Decision:** After each target's first wave, one fast-model call proposes up to 3 follow-up searches that name a specific event, episode, campaign or team ("Creator Week 2025 panel speakers"). One round only.
**Spec:** 05 § Lead-following round.

### D25 · Cards follow replays
**Decision:** Card lookup and creation check the run **and its source run**, so a replayed demo shows the real card with the real vouch.
**Spec:** 04 § Routes; 07 § Replay.

### D26 · Taps only
**Decision:** There's no "Don't know" or "skipped" state. Untapped people are simply not used. Tapping D itself creates a `known` path.
**Spec:** 05 § Graph, § Know taps.

### D27 · Things to talk about, as its own panel
**Decision:** Requirement 3 is scored on its own, so the message call also returns `talkingPoints` (3 with B, 3 with D, tied to hooks), shown as the **first** tab of the message panel and on the target's card.
**Spec:** 05 § Step 7; 06 § Components.

---

## New decisions (D28+)

Add one whenever the team changes how something works. If it changes the spec, update the spec file in the same PR.

```
### D28 · <short title>
**Date / who:** Sat 11 PM, <name>
**Context:** what came up
**Decision:** what we're doing
**Spec:** docs/0X-....md § ...  (or "n/a")
```

### D28 · The eval runs offline by default, in-process when live
**Date / who:** Sat Dec 5, Tim
**Context:** #25 described a live-only eval over HTTP. Nobody has keys yet, a live eval costs ~280k tokens per goal, and the hallucination check needs the cached page text, which only the process that ran the goal can read reliably.
**Decision:** `npm run eval` runs offline on the fake world (free, every number labelled synthetic) and doubles as a regression test of the checks: its world has deliberate bad model outputs the audit must catch. `--live` runs `eval/goals.json` in-process like `npm run cli` and refuses without keys. No `--base` over HTTP for now.
**Spec:** docs/07-cache-ops-testing.md § Checks

### D29 · The user's own data is a labelled exception to the public-quote rule
**Date / who:** Sat Dec 5, Tim (#31, #30; #30 asked for "D28", which was taken)
**Context:** The LinkedIn connections booster (#31) and the mutuals screenshot booster (#30) add links that come from the user, not from a public page, so `acceptEdge` / `orgEvidenceOk` have no page to check them against.
**Decision:** Two new evidence kinds, additive in `lib/types.ts`: `Edge.evidenceVia: "import" | "screenshot"` and `orgEvidence.via?: "import"`. They are **user-provided, always labelled as the user's** ("your LinkedIn connections", "from your screenshot"), **never shown as public evidence** (no text-fragment link, never counted in the honesty counter's verified edges), and the eval skips them instead of re-checking them. Connections are parsed in the browser and the server only receives name, company, position, connected-on and profile URL (no email, no file). A screenshot is sent once as a data URL to the vision model, **never written to disk or cached** (the vision call bypasses the LLM cache) and dropped after extraction; the extracted names live only in that run's snapshot. Everything else still passes the checks in `lib/verify.ts`; "Know anyone at {org}?" (#29) is **not** an exception: it adds a person only with search-result org evidence.
**Spec:** docs/05-pipeline.md § Graph (company paths), § LLM wrapper; docs/04-api-and-events.md § Routes

### D30 · A target's pages must name the target's org (namesakes)
**Date / who:** Sat Dec 5, Tim (first live run)
**Context:** The first live run (goal: an indie skincare brand deal) found Rachel Aaker @ BYOMA and Kathy Yale @ Cocokind, but 3 of 4 orbit queries were name-only. "Rachel Aaker" found a fantasy novelist, an "Aaron's" ad campaign and "Ms. Rachel"; the lead round then followed those namesakes (5 of 6 leads). Worse, a namesake's page can pass `acceptEdge`, because the name really is next to the quote: the run's one "verified" link (Bill Bentley, from "DAOI Talks, Bill Bentley, Kathy Yale") came from a page that never mentions Cocokind. Separately, LinkedIn titles like "Name - Influencer Marketing Coordinator | Prev. poppi" were parsed with the headline as the org.
**Decision:** When a target has an org: (1) every first-wave name query and the hooks name query include it; (2) a page read for that target is extracted only if it names the org (`pageNamesOrg` in `lib/verify.ts`: every org word of 3+ letters as a whole word in the text or title, or the org in the host name), otherwise it uses its page of the cap and is skipped, and it can't seed leads; hook pages follow the same rule; (3) a lead query runs only if it names the org, a person already verified as linked, or 2+ words of a verified link's page title. `parseLinkedInTitle` never returns a job title, a truncated string ("…"), a "Prev." chain or "LinkedIn" as the org. (4) A candidate the goal doesn't name becomes a target only if they have an org. (5) Each target's first wave adds `site:linkedin.com/in "{org}"` (second, before the name queries use up the page cap), and a LinkedIn result whose title's current part names the org goes into the org ring through code (`linkedInColleague`, checked with `orgEvidenceOk` against title + snippet), because the orbit model returns nobody from a page that never mentions the target. Titles and snippets only, as D17. Recall drops for pages that discuss a target without naming their employer; that trade is deliberate: a missing link costs a little, a link to the wrong person breaks the product's promise. Targets with no org (a named creator) are unchanged.
**Spec:** docs/05-pipeline.md § Step 4 → First-wave queries, § Step 7 → Hooks

### D31 · People-data brokers are never a source
**Date / who:** Sat Dec 5, Tim (second live run)
**Context:** After D30, the second live run's org rings for BYOMA and Cocokind came mostly from rocketreach.co "colleagues" lists. Their quotes carried email domains and a partly masked phone number, which the app would show as evidence, and the lists mix in people whose line never names the org.
**Decision:** `lib/search.ts` always blocks people-data brokers (`DATA_BROKERS`: RocketReach, ZoomInfo, ContactOut, SignalHire, Apollo, Lusha, LeadIQ, Adapt, Spokeo, Whitepages and other people-search sites), whatever `BLOCK_DOMAINS` says, and cached search results are filtered again on read so a newly blocked domain disappears at once. Public org charts (theorg.com), company sites and press stay allowed.
**Spec:** docs/05-pipeline.md § Search

### D32 · Visual restyle: calm, modern, grid-based; shorter copy
**Date / who:** Sat Dec 5 – Sun Dec 6, Tim
**Context:** The UI worked but read as a dev tool: indigo on grey, small labels, long helper sentences, and the no-path screen ended in a small "Try another target" line. A first pass (bright creator style, display font, pill buttons) was reviewed on PR #63 and rejected as "agentic", disorganised and asymmetric. The reference became a calm, modern consumer site (Airbnb, for feel only: no logo, name, font, imagery, copy or brand colour taken).
**Decision:** One sans (Inter, self-hosted by `next/font`), a restrained type scale (section titles 22 px semibold, page titles 28–36 px, nothing oversized), a white page, hairline borders and soft shadows, one card radius (16 px) and one control radius (12 px), an 8 px spacing scale and one centred container (`.page`, max 1280 px, 16/24/40 px gutters). The pink accent (`#D61F69`) stays Bridge's own and is used sparingly. Every app screen has the same sticky top bar: logo left, the goal as a compact search pill in the middle, actions right. Orbit: equal-width target tabs, the orbit beside a sticky action panel (who you know, Find my path, the honesty counter as one quiet line) that becomes a bottom bar on phones, then two equal cards (boosters, sources checked). The live feed's pulsing dot and narration became one progress line with a thin bar; loading states are skeletons. Results: a 5/7 grid with the messages and Path Card in a sticky panel; messages use underline tabs. No-path: a header with a "Try another target" link, the three steps as equal cards, then the other targets as an equal card grid. Removed: the "how it works" strip, stat tiles, the hero glow, pill clutter and arrow/emoji decorations. Receipts keep their wording rules and still open at the quote; the user's own data (D29) is a grey pill, never green. No contract, API or pipeline change.
**Spec:** docs/06-frontend.md § Visual design, § Components → FallbackPlan

### D33 · Motion with GSAP; a live typing suggestion on the goal field
**Date / who:** Sun Dec 6, Tim
**Context:** After D32 the layout was calm but felt static: an empty goal field, fixed example cards, and spinners or blank space while data arrived.
**Decision:** Add `gsap` and `@gsap/react` (about 30 kB gzipped; CSS alone can't stagger elements as they stream in, count numbers or follow the pointer cleanly) for screen fades, people staggering into the orbit, path cards rising in, the progress bar, count-ups and button press feedback. All motion is opacity and transform only (no layout shift), 150–400 ms, and skipped under `prefers-reduced-motion` (final state shown). The empty goal field shows an iMessage-style typing bubble, then types an example goal, holds, deletes it and moves on; focus or typing stops it, and Tab or a click takes the example shown. The examples cover any goal (agencies, contractors, investors, podcasts, mentors, brand deals, job intros, lawyers), each with an icon; three example cards rotate through them, tilt toward the pointer and type the goal in when picked. Data that is still loading shows skeletons sized like the content.
**Follow-up (autocomplete and limits):** Once the user is writing, the goal field shows grey ghost text after the caret from a curated client-side list (`lib/client/suggest.ts`: whole-goal templates, phrase tails, then a guiding ending such as " in Austin for a small office" when a goal names a role but nothing specific). No network call per keystroke. Tab or → at the end takes it, Esc dismisses it, typing narrows it. Text fields enforce the API's limits (goal 500, name 100, about 200, know-a-name 80): a counter appears from 80%, extra characters are blocked, a paste keeps what fits, and a rejected insert shakes the counter, turns it red and announces "Limit reached" politely. Under reduced motion it turns red without the shake.
**Follow-up (positioning and polish):** Bridge is for a person reaching a business, an organisation or another person, not for a business finding customers, so no example or suggestion is about finding customers, clients, leads, buyers or prospects; B2B asks like "find an agency to rebuild our website" stay. The submit button sits on its own, centred under the form. A quiet line under "Add your links" says why (voice samples and people you've worked with). Hover states take a playful, polished feel (a springy lift, an icon that pops, a "Use this goal →" caption, a nudging arrow, a faint dot grid behind the hero) without moving the form or making the page a catalogue.
**Spec:** docs/06-frontend.md § Visual design → Motion, § Screens → Input

### D34 · Research is goal-agnostic: the goal sets the kinds of tie
**Date / who:** Sun Dec 6, Tim
**Context:** Bridge finds people for any goal: a contractor or agency for a business, an investor, a mentor, a podcast host, a brand partner. The research steps had creator and media vocabulary built in: wave queries searched "podcast OR interview OR panel" and "partnered OR collaborated OR campaign" for every target, the lead and orbit prompts listed panels, episodes and campaigns, hooks searched campaigns, and the org-ring cap preferred marketing and creator roles. A live run on a non-creator goal also picked a podcast *guest* as a target, and a path explanation said the user "collaborated with" someone they only know.
**Decision:** The spec (step 2) returns `ties`: 2 search phrases for how people in this field publicly show they worked together ("case study" OR client for an agency; coauthor OR lab for research). The wave queries use them, with a generic default. The orbit and lead prompts list ties of every kind (worked together, client or vendor, hired, invested, co-authored, same event). Hooks search talks, posts and announcements. The org-ring cap prefers the spec's own roles, then deciders. The fit prompt scores a person's own role: someone only mentioned next to a decider scores at most 0.3. The path explanation gets who each edge connects. `TargetSpec.ties` is an optional, additive field.
**Spec:** docs/05-pipeline.md § Step 2, § Step 3 → Fit, § Step 4 → First-wave queries, § Orbit extraction prompt, § Hooks

### D35 · A surname alone never counts as naming a person; A-side searches are anchored
**Date / who:** Sun Dec 6, Tim (two live CLI runs)
**Context:** `findName` matched a person's bare last name, so `acceptEdge`'s "both names within 600 characters of the quote" rule passed whenever any same-surname word was nearby. On the A side, whose searches were the bare name, that stored namesake links as verified: "Marcus Chen" → Dave Ramsey from a quote that never names him, "Priya Raman" → Julie Sweet via "Priya and Accenture CEO, Julie Sweet", and an 89-char quote without the linked person's name.
**Decision:** (1) `findName` accepts the full name, an alias or handle, "first last" without a middle name, and the initial form "F. Last"; never a bare surname or first name (no first-name-only rule even when the page names the person in full elsewhere: if the full name is within 600 characters, it already matches; if not, the first name is too weak). This is a tightening of the quote check, as rule 1 allows. (2) A-side name queries carry an anchor: A's org (quoted) if known, else up to two distinctive words from the about line, capitalised words first; with neither, the name searches are skipped (A's own links and the creator handle search still run). (3) LinkedIn titles lose trailing credentials and all-lowercase names are title-cased. Recall drops for prose that names someone by surname only far from their full name; that trade is deliberate, as in D30.
**Follow-up (Sun Dec 6):** the anchored query was the only guard on A's side, and a page that names A in full still passes `findName`: the live "Marcus Chen" (SaaS founder, Toronto) was linked to a cardiologist via a page naming "Dr. Marcus Chen". So D30 now applies to A's pages too (`pageAboutA`): an A-side search page counts only if it is one of A's own links (or a link on A's link-in-bio page), names one of A's handles, or names one of A's orgs (profile orgs, A's org, headline orgs). With no org, it must contain every anchor word the search used (not just one: "Toronto" alone admits the cardiologist); this keeps the about-word searches useful for people without an org and never admits a bare-name page. With no org, handle or anchor, the name searches don't run, so only A's own links count. A page that fails is still extracted so its links are recorded in `snap.rejected` with the new additive reason `not_about_a`; nothing from it is stored.
**Spec:** docs/05-pipeline.md § Quote verification, § A-side suggestions, § LinkedIn search results

### D36 · Halftone theme; answers collected in an NPC talk scene
**Date / who:** Sun Dec 6, Tim
**Context:** After D32/D33 the questions (goal, name, about, links; "Do you know them?"; "Know anyone at {org}?"; the vouch) were form fields. Tim asked for a hard pivot: a halftone theme and the questioning styled on his own NPC dialogue (bcfm shop, `pebble-bay/js/dialogue.js`), with free text as well as picks, the same bubbly effect every step, and easy back and forth. A first pass kept a calm SaaS page with a bubble in it; Tim overrode that: "from the entire background to the text backdrop to everything" should be the NPC interaction, avatar included. This supersedes D32's calm white look (layout, receipts and copy rules stay).
**Decision:**
- **Theme:** paper yellow and cream with ink outlines and hard offset shadows; halftone is CSS only (radial-gradient dots, masks, `background-blend-mode` + `contrast()` for true halftone grades). Card shadows are a dotted `::before` clipped to an L shape. Fonts: Inter (body), Nunito (bubbles, replies), Baloo 2 (shout words, titles). Tokens: `--bg #FFE8A0`, `--paper #FFD23F`, `--cream #FFFDF7`, `--ink #1D1A2B`, `--muted #5B566A`, accent `#D61F69` / `#B5145A`. Contrast (WCAG AA): ink on paper 11.8:1, ink on bg 14.0:1, muted on bg 5.8:1, muted on cream 6.9:1, accent on cream 4.8:1, accent-strong on bg 5.4:1, white on accent 4.9:1. Accent text sits on cream surfaces, never on the yellow page.
- **Talk scene** (`components/talk/`): the whole screen is the guide's world. A shout word drawn in hopping halftone dots behind (`DotWord`, ported), a toon guide on the left (SVG: blinks, talks while the line types, waves on each new question), a boiling hand-drawn bubble (three seeded outlines, 0.13 s apart) whose letters pop in 30 ms apart with a beat after punctuation. Under the bubble: the answer (text field or composer) and quick-reply chips with number keys. Earlier answers stay above as reply bubbles. On phones the guide sits above and the tail points up. Later questions open as the same scene in an overlay with an iris wipe.
- **Dialogue rules** (`lib/client/dialogue.ts`, pure reducer, tested): one step at a time; Enter = next (Shift+Enter newline), Back button and Alt+←/→. Nothing is lost going back. Clicking an earlier answer jumps to it and remembers where you were (`returnTo`); Enter after the edit returns there and keeps later answers, unless a step `dependsOn` the edited one (the vouch voice note depends on the level). Optional steps get Skip. Every pick also takes free text: "I know them well" → Know well, "happy to introduce them" → Intro (`parseCloseness`, `parseVouch`). Limits, autocomplete and the typing suggestion from D33 are kept. The bubble pops in again on every step, forwards or back (direction sets the tilt).
- **Accessibility:** focus moves to the new answer field; each line is announced once via `aria-live`; the animated letters are hidden from screen readers and the plain line is read instead; quick replies are a labelled group; click the bubble to finish typing. Under reduced motion the dots, bubble boil, typing, guide and iris all stop and the final state shows.
- No API, contract or `lib/steps` change: the same payloads go out. Honesty rules hold: receipts open at the quote; the user's own data (D29) is a grey pill, never a checked source. Copy stays person-first.
**Spec:** docs/06-frontend.md § Visual design
