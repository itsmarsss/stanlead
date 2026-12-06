# Product notes — Sat night / Sun morning, Dec 6 2026

What Mars and the agent discussed while the overnight build ran. Decisions that changed code are also in `DECISIONS.md` (D37–D49); this file keeps the reasoning and the calls that did not become code.

## 1. What we are pitching

**One sentence:** StanLead lets you reach anyone through people you already know.

**Updated Sun morning (team lead): the demo is the real run.** Kenny's own goal (a 20-minute chat with a Shopify PM), his GitHub link, Nicolas Grasset recognised in the orbit, Nicolas's voice vouch on the Path Card (run `r_dbbaeb5f713f`, card `zcbf-LQGr0`). Creators are the sponsor-shaped use case, not the demo's story: "built for creators; our first real user is a student, and the same engine runs a creator's brand deal." The creator persona (40k followers, skincare, her Stan link) is out of the main beats; one "for creators" moment stays in the close, and the Path Card as a media kit with Book a call on her Stan page is "next / for creators". Script: `dev/demo/pitch.md`.

**Why creators still matter (the original creator-first reasoning).** Stan sponsors the event, Stan people judge, and Stan's business is audience → income. The brand-deal goal is the creator's income moment and every feature built tonight pays off on it: the store says what she sells, the orbit finds the brand's people, shared places give her something to say, the style card makes the ask hers, the honesty counter proves none of it is invented.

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
2. It works live: several live rounds overnight, a real user's run, a preflight doctor, deterministic targets on a warm cache, a fallback chain.
3. The judge participates: they text StanLead from their own phone.
4. Built for creators: the same engine runs a brand deal from her Stan link; the card as her media kit is next.
5. Recognition, not import: we never ask for contacts.

The pitch opens on Kenny's real ask and Nicolas's vouch (no reply claimed) and the rejected link, not the mic. The Your voice / Generic flip is cut: "he sends it himself; his friend's voice vouches."

## 4. Not locked into Stan

- **Using it:** name or link + goal. Links can be anything (personal site, Linktree, Substack, YouTube) or nothing. A Stan link adds offers/audience to the spec and the "Book a call" button; without it the button falls back to Calendly/cal.com or is absent. Text StanLead needs a phone number and a sentence.
- **Being found:** targets and orbits come from public search and public pages. StanLead never queries Stan; nobody needs an account anywhere to appear.

Framing for the room: built with creators and Stan in mind, works for anyone with a goal, finds anyone with a public footprint.

## 5. Friction

"Uploading LinkedIn is crazy." Agreed. The LinkedIn export and the mutuals screenshot are optional boosters, never in the main path, never mentioned on stage. The front door is now a goal plus one link (D48): the name is read off the page, about is optional. On Text StanLead: two texts. If a judge asks "how do you know who I know": "you tell us by tapping; we never ask for your contacts."

## 6. What the orbit is for

Not just qualification. It is the user's memory doing the work:

1. Finding possible introducers without her contacts: she recognises people around the target.
2. Gathering the proof: every person arrives with a checked source; rejects are counted.
3. Collecting what to talk about: hooks and shared places come from the same pages.

Only tapped people become paths (rule 2), so the orbit is also the consent gate. The deeper dig (ranking, why, messages, card) happens after the tap.

## 7. She does not need to know the target

Order of operations: goal → StanLead finds who can say yes (three named deciders with sources and fit) → the orbit around each → she recognises people. The other direction (crawl outward from her) was v2 and failed on sparse public data about ordinary people.

## 8. The real risk: recognition yield

The flow assumes she spots someone she knows. **First measurement, Sun 3:30 AM:** one real run by a teammate (DEVLOG "first real recognition test"). Kenny recognised Nicolas Grasset in the orbit around a Shopify PM, tapped him Know a bit, and Nicolas vouched by voice. One run is a yes, not a rate. Before it, every live round used fictional personas and every tap was simulated.

Why it is plausible for creators specifically: the people around an indie brand's partnerships lead are other creators who worked with the brand, agencies and co-panelists, i.e. her peer group; lead affinity (D39) pushes the orbit toward her city, platforms and collaborators; the design never dead-ends (direct opener + dated plan).

Mitigation shipped: **ask, don't hope (D49).** "Anyone you already know in this world? Names." Each name is searched against each target's world; a verified link means a tap, because she declared it. Verified live: a given name was found, tapped, and every path went through her.

**Decided:** the pitch opens on the warm intro (Kenny → Nicolas). More teammates' runs go into the real-users line only if measured.

## 9. A local browser agent on her accounts? No.

Proposed: a local agent that logs into her LinkedIn/Instagram to read her network. Decision: not before the freeze, and not as a login-and-browse agent after.

- Breaks rule 6 and the platforms' terms (LinkedIn forbids any automation incl. on your own connections and bans the user's account; Instagram/TikTok likewise). PR #67's research marked passive capture a red line.
- The judges are a creator platform; "do you log into my creators' accounts?" must be answered no.
- Flaky, slow, most likely thing to die on stage.

The version that works, post-hackathon: official creator APIs with consent (Instagram professional-account API for tagged posts/mentions/collaborators; YouTube API for collaborations and featured channels), the way Stanley connects to a creator's account; plus a local, consented click-to-save. Pitch line for "what's next": "with your permission, StanLead reads your collaborations through the platforms' own creator APIs, never by logging in as you."

## 10. Handoff to the frontend (Tim)

Backend fields and events waiting on UI, all additive:

- Input: drop the name/about questions when a link is present (D48); optional "Anyone you already know here?" names (D49); example goals creator-first.
- Orbit: `place.shared` cue chip; `edge.added` chip updates; `Target.stale` "may no longer fit" label on the target tab; "You told StanLead…" pill already renders.
- Results: `Edge.displayQuote ?? evidenceQuote` on receipts, `alsoAt` for syndicated copies; `Person.honorific`; `Fallback.note`.
- Path Card target view: the card API's `creator` block (offers, audience, proof) as the media kit.
- Halftone UI: `halftone-integrate` = #73 + main with the a11y fixes re-applied (D36 reserved).

## 11. Human-only before the demo

- Pin the demo run on the hosted DB (`./scripts/demo.sh pin`); doctor fails until then. **Re-pin after the 6 AM backend merges** and fill pitch.md's [PATH 1 TARGET] / [PATH SCORES].
- Set `PUBLIC_BASE_URL` to the HTTPS deploy (card links, vouch mic on phones).
- BlueBubbles smoke test at the Mac (#59, Sun 8 AM); until it passes, the stage uses the simulated phone (`/dev/phone`) and says so.
- `./scripts/demo.sh doctor` 2 h and 15 min before; `./scripts/demo.sh warm` while Search shows PASS; `caffeinate -dims` on the demo laptop (the Mac slept mid-run tonight).
- Fill the [BRACKETS] in `dev/demo/*` (path order and scores after the re-pin, Text StanLead time, user tally).
- Final Build in Public post before 4:30 PM.
