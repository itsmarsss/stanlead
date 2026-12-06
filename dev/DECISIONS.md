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

### D37 · Page reads hedge Jina and stop at a 10 s deadline
**Date / who:** Sun Dec 6, Mars
**Context:** The orbit ends when idle, but live runs still used the whole 40 s because of stragglers: one page read took 18 s (8 s direct timeout, then Jina serially, then the snippet, then skipped as a namesake) after the orbit's useful work was done at ~25 s.
**Decision:** `fetchPage` gives the direct fetch 5 s to its final headers and 8 s in all; Jina starts after 3 s (at once if direct fails or comes back short) and the first body of 300+ characters wins, the other request is aborted. Each read has a 10 s deadline, after which both are aborted and the search snippet (if 200+ characters) is used. The read resolves at once when the step signal aborts, even if a request ignores it. Blocked hosts (`isBlocked`: `BLOCK_DOMAINS`, D31's data brokers) are never requested; no new deny list. Caching is unchanged: failures and snippet stand-ins for 1 hour, aborted reads not at all. Pages that need 10+ s are lost to the snippet; that trade is deliberate, since a page that slow costs more of the 40 s than it usually adds.
**Spec:** docs/05-pipeline.md § Page reading, § Step 4 → When the step ends; docs/07-cache-ops-testing.md § Concurrency, timeouts and errors

### D39 · The orbit leans toward A's world: lead affinity and shared places (deterministic)
**Date / who:** Sun Dec 6, Mars (approved by the team lead from #54; Idea 3 stays out)
**Context:** #54 Ideas 1 and 2. The lead round followed any lead in the model's order, so the orbit wasn't steered toward people A might know. And a shared event, org, school or show is real common ground even when no shared person exists, but nothing found it. The issue's principle: everything that ranks or decides is deterministic code; the model only proposes, at temperature 0.
**Decision:** (1) **Lead affinity** (`lib/affinity.ts`, pure): `prompts/leads.ts` still proposes up to 3 queries; code scores each with one const table (`AFFINITY`): +4 names an `aLinked` person or handle, +3 one of A's orgs (normOrg tokens), +2 A's school or city, +1.5 a platform A is active on, 0–2 for topic keyword Jaccard against A's topics, −1 per page already read from the domain the lead goes back to. Queue priority = base + affinity, highest first, ties in the model's order. The feed explains it when affinity > 0: "Following lead: Creator Week 2025 panel — mentions Toronto, like you". Step 1 gains optional `schools`, `locations`, `platforms`, `topics` (platforms also read in code from the hosts of A's own links). (2) **Shared places** (`lib/places.ts`, pure): the orbit prompt (targets and A side) also returns `places: [{ name, type, quote }]`. Each must pass the unchanged `verifyQuote`, its quote must name the place, and a person owns it only if named within 600 characters of the quote (the focal person, and on a target's page each person linked to the target from that page). A dropped place is a `debug` event (`place:dropped`). Matching is code only: normOrg for orgs and schools; lowercase words keeping the year for events, shows and campaigns; same family and year; equal ignoring spaces or token Jaccard ≥ 0.8 ("Creator Week 2025" = "CreatorWeek 2025" ≠ "Creator Week 2023"). Matches go to `snap.places` and a new `place.shared` event (for a later cue chip), and into the hooks the talking points read (`hooksWithPlaces`), so a talking point can cite them. All type and event changes are additive. The weights are starting guesses; the eval can zero them.
**Spec:** docs/05-pipeline.md § Step 1, § Step 4 → Lead-following round, Lead affinity, Shared places, Orbit extraction prompt; docs/04-api-and-events.md § Core types, § SSE events; docs/03-architecture.md § Run snapshot

### D42 · A first-person quote on the author's own page names the author (handle or byline match)
**Date / who:** Sun Dec 6, Mars (second live smoke)
**Context:** `name_missing` was the largest rejection reason (37 of 96). Much of it was the target's own words on the target's own page: "It is an honour and pleasure welcome my good friend Ruwan Fernando … on the podcast this week" on `linkedin.com/in/marnone`, "Thank you to Victoria Giardina for having me on the show" on Emma Wesel's post. The author's name is in the title, byline or URL handle, not within 600 characters of the quote, so five of Mike Arnone's guests were lost from his own profile. The same smoke showed two team-page faults: Tiller's `/company` gave 9 "linked" edges whose quotes were roster lines that never name the target ("Vishu Mahajan, Head of Design"; they passed only because everyone on a team page is within 600 characters of everyone else), and Veza's `/about-us` read as "Jamal HaymourCROLeads…", so no name matched.
**Decision:** (1) `pageAuthorMatch(page, person)` in `lib/verify.ts` (pure) says the focal person wrote the page, deterministically: **"handle"** when the URL's handle (LinkedIn `/in/<slug>` or `/posts/<slug>_…`, a social profile via `handleFromUrl`, `<h>.medium.com`, `medium.com/@h`, `bsky.app/profile/<h>`) is one of their known handles: `person.handles`, or a LinkedIn `/in/` slug in `person.urls` spelled from their name ("marnone", "mike-arnone-4b2a1"; a profile where someone *else* mentioned them doesn't count); **"byline"** when the title says "by {full name}" (ending there or at a separator), a LinkedIn profile result's title names them (`parseLinkedInTitle`), a LinkedIn post result's title reads "{full name} on LinkedIn" / "{full name}'s Post" / "… | {full name}", or one of the first lines of the text is "By {full name}". Full name means D35's `findName` forms (the name, a multi-word alias, "first last", "F. Last"), never a bare surname: "by Sarah Arnone" or "by Arnone" never match Mike Arnone, nor does "by Mike Arnone Smith". It is never set on a team, people, staff, about, company or directory page (`isTeamPage`, by path or title) or a listing page (`/search`, `/tag/`, `/topics/`, `/category/` …). (2) `acceptEdge(quote, a, b, text, author?)` is unchanged without `author`. With it, a quote that fails **only** because `a`'s name is missing or far may pass when the quote is in the first person ("I", "me", "my", "we" and their contractions), carries no other voice (no double quotes, no "says"/"said"), and names `b` **inside the quote itself** (`findName` on the quote). Everything else (20 characters, quote on the page, `b`'s name) is still required. (3) Such an edge records the additive `Edge.authorMatch: "handle" | "byline"`, so the UI can say "from Mike's own post"; the dev assertion and the eval (`checkAuthorMatches`, and `checkEdges` passes the match) recompute it from the cached page and fail the edge if it doesn't reproduce. (4) LinkedIn stays title + snippet only (rule 6): the handle and title come from the search result. (5) A "linked" quote that never names the focal person and is a roster line ("Name, Role", ≤ 8 words after the name) or sits on a team page (`rosterNotLink` in `lib/steps/extract.ts`) is not an edge: it goes to the org-ring check (`orgEvidenceOk`, D30) when the focal has an org ring, else it is rejected as `name_missing`. (6) `fetchPage` puts a line break inside every block element before Readability, so cards no longer glue name, role and bio. (7) The orbit prompt asks for whole-sentence "linked" quotes of 8+ words containing the other person's full name (never "Dr."), allows first-person sentences only on the focal person's own page, and returns team-list role lines as "org" entries ("Jane Roe, Head of Design").
**Why this isn't a loosening:** the extra acceptance needs proof in code that the page is the author's (their handle in the URL, or their full name as the byline), and the other party must be named in the very sentence; a third-party page, a namesake byline, a team page or another speaker's "I" never qualifies. The team-page routing only removes edges that passed before. Recall still drops for a first-person post whose author can't be shown from the URL or title; that trade is deliberate, as in D30 and D35.
**Spec:** docs/05-pipeline.md § Page reading, § Quote verification, § Step 4 → Orbit extraction prompt, Per extracted person; docs/04-api-and-events.md § Core types
