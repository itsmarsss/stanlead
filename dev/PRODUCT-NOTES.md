# Product notes — Sat night / Sun morning, Dec 6 2026

What Mars and the agent discussed while the overnight build ran. Decisions that changed code are also in `DECISIONS.md` (D37–D49); this file keeps the reasoning and the calls that did not become code.

## 1. What we are pitching

**One sentence:** Bridge gets a creator their first brand deal through people they already know.

**Why creator-first.** Stan sponsors the event, Stan people judge, and Stan's business is audience → income. The brand-deal goal is the creator's income moment and every feature built tonight pays off on it: the store says what she sells, the orbit finds the brand's people, shared places give her something to say, the style card makes the ask hers, the honesty counter proves none of it is invented.

**What narrowed and what did not.** The surface narrowed (front door, examples, pitch, Path Card as a media kit, D45). The engine stays goal-agnostic (D34): agencies, investors, mentors run through the same eight steps, and that answers "does it only do brand deals?" with a live yes-and.

## 2. Does it still satisfy the prompt?

Yes. The prompt's three parts map directly:

| Prompt | Where it is on screen |
|---|---|
| Pick who you want to reach | Three target tabs at the brand; she picks one, or names a person in the goal |
| See who can introduce you | The orbit, her taps, the ranked You → friend → target path |
| Things to talk about tied to the goal | Talking points from verified hooks and shared places |

Two stage rules so a literal judge cannot dock the requirements score: make the moment she clicks between target tabs visible ("pick"), and keep the earn-a-link plan out of the story (a plan with no introducer is not "through people you know").

## 3. Voice is table stakes

Every team has voice input and model-written messages. Lead with what tooling does not give a team in 24 hours:

1. Proof, not plausibility: every link quote-checked; the rejected count on screen.
2. It works live: five measured rounds, a preflight doctor, deterministic targets on a warm cache, a fallback chain.
3. The judge participates: they text Bridge from their own phone.
4. Built on Stan: the store is the input; the card is her media kit.
5. Recognition, not import: we never ask for contacts.

The pitch opens on the reply and the rejected links, not the mic. "Your voice" is one flip and one line.

## 4. Not locked into Stan

- **Using it:** name or link + goal. Links can be anything (personal site, Linktree, Substack, YouTube) or nothing. A Stan link adds offers/audience to the spec and the "Book a call" button; without it the button falls back to Calendly/cal.com or is absent. Text Bridge needs a phone number and a sentence.
- **Being found:** targets and orbits come from public search and public pages. Bridge never queries Stan; nobody needs an account anywhere to appear.

Framing for the room: built with creators and Stan in mind, works for anyone with a goal, finds anyone with a public footprint.

## 5. Friction

"Uploading LinkedIn is crazy." Agreed. The LinkedIn export and the mutuals screenshot are optional boosters, never in the main path, never mentioned on stage. The front door is now a goal plus one link (D48): the name is read off the page, about is optional. On Text Bridge: two texts. If a judge asks "how do you know who I know": "you tell us by tapping; we never ask for your contacts."

## 6. What the orbit is for

Not just qualification. It is the user's memory doing the work:

1. Finding possible introducers without her contacts: she recognises people around the target.
2. Gathering the proof: every person arrives with a checked source; rejects are counted.
3. Collecting what to talk about: hooks and shared places come from the same pages.

Only tapped people become paths (rule 2), so the orbit is also the consent gate. The deeper dig (ranking, why, messages, card) happens after the tap.

## 7. She does not need to know the target

Order of operations: goal → Bridge finds who can say yes (three named deciders with sources and fit) → the orbit around each → she recognises people. The other direction (crawl outward from her) was v2 and failed on sparse public data about ordinary people.

## 8. The real risk: recognition yield

The flow assumes she spots someone she knows. **Unmeasured.** All five live rounds used fictional personas; every tap was simulated. Issue #2 (P0 spike, ten real goals with real people) never ran.

Why it is plausible for creators specifically: the people around an indie brand's partnerships lead are other creators who worked with the brand, agencies and co-panelists, i.e. her peer group; lead affinity (D39) pushes the orbit toward her city, platforms and collaborators; the design never dead-ends (direct opener + dated plan).

Mitigation shipped: **ask, don't hope (D49).** "Anyone you already know in this world? Names." Each name is searched against each target's world; a verified link means a tap, because she declared it. Verified live: a given name was found, tapped, and every path went through her.

**Human task before 10 AM:** each teammate runs one real goal of their own and reports whether they recognised anyone. That decides whether the pitch opens on a warm intro or on the honest "warmest possible cold approach" line. Both are defensible; guessing is not.

## 9. A local browser agent on her accounts? No.

Proposed: a local agent that logs into her LinkedIn/Instagram to read her network. Decision: not before the freeze, and not as a login-and-browse agent after.

- Breaks rule 6 and the platforms' terms (LinkedIn forbids any automation incl. on your own connections and bans the user's account; Instagram/TikTok likewise). PR #67's research marked passive capture a red line.
- The judges are a creator platform; "do you log into my creators' accounts?" must be answered no.
- Flaky, slow, most likely thing to die on stage.

The version that works, post-hackathon: official creator APIs with consent (Instagram professional-account API for tagged posts/mentions/collaborators; YouTube API for collaborations and featured channels), the way Stanley connects to a creator's account; plus a local, consented click-to-save. Pitch line for "what's next": "with your permission, Bridge reads your collaborations through the platforms' own creator APIs, never by logging in as you."

## 10. Handoff to the frontend (Tim)

Backend fields and events waiting on UI, all additive:

- Input: drop the name/about questions when a link is present (D48); optional "Anyone you already know here?" names (D49); example goals creator-first.
- Orbit: `place.shared` cue chip; `edge.added` chip updates; `Target.stale` "may no longer fit" label on the target tab; "You told Bridge…" pill already renders.
- Results: `Edge.displayQuote ?? evidenceQuote` on receipts, `alsoAt` for syndicated copies; `Person.honorific`; `Fallback.note`.
- Path Card target view: the card API's `creator` block (offers, audience, proof) as the media kit.
- Halftone UI: `halftone-integrate` = #73 + main with the a11y fixes re-applied (D36 reserved).

## 11. Human-only before the demo

- Pin a demo run on the hosted DB (`--pin demo`); doctor fails until then.
- Set `PUBLIC_BASE_URL` to the HTTPS deploy (card links, vouch mic on phones).
- BlueBubbles smoke test at the Mac (#59, Sun 8 AM); `/dev/phone` is the fallback.
- `npm run doctor` 2 h and 15 min before; `npm run warm` with the demo goal while Search shows PASS; `caffeinate -dims` on the demo laptop (the Mac slept mid-run tonight).
- Fill the [BRACKETS] in `dev/demo/*` (real target, bridge, vouch, user tally).
- Final Build in Public post before 4:30 PM.
