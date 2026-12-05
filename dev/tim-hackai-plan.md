# Merged plan: from a goal to a warm intro

Dec 5, 2026 · @Timothy Khan

## The merged concept: Keystone

**Keystone turns a spoken goal into a Path Card.** That's one shareable page that proves how you're connected to the right person and carries the vouch of the person in between. It ends in a booking on Stan.

**Pitch:** "Say what you want. Keystone finds who to meet, proves how you're connected, and gets the person in between to vouch for you, all on one card."

What's new compared with both plans:

- **The Path Card is the product.** Bridge's output is a set of messages and Ricochet's is a sequence of asks. Keystone produces one artifact that travels A → B → D. Every link on it shows its public source and its human consent. The target sees exactly why this person is reaching out.
- **The consent ladder.** Each link climbs four rungs: found in public (machine), confirmed by you (voice), vouched by the bridge (one tap or voice), accepted by the target (booking). The warmth label on the card is just how high the path has climbed, so it's always honest.
- **No imports needed, but they help.** It works from public data and a voice brain-dump on day one. Optional exports or the mutuals panel only make the ranking sharper.

## What each plan contributes

Bridge supplies the engine and the build. Ricochet supplies what happens after a path is found. Anything that needs accounts or new APIs is dropped.

| From | Kept | Changed | Dropped |
| --- | --- | --- | --- |
| Bridge | Goal → target discovery, quote-verified extractor, meet in the middle, voice confirmation, weakest-link ranking, one Next.js app with streaming and cache/replay | The "blurb B can forward" becomes the Path Card link | Nothing from the core |
| Ricochet | Vouch levels with fallback, dormant and weak-tie scoring, honest warmth labels, the Stan booking and connector credit | Public co-sign becomes the "no path" fallback, not the main route | X API, the Chrome extension (now optional), data exports as a requirement, Supabase graph store |
| New | Path Card, the consent ladder, a voice brain-dump of people you know, dormancy captured in the voice confirmation |  |  |

## How it works

&#91;embedded content: Keystone flow · 8 steps, 4 consent rungs\]

The top row is Bridge's research pipeline. The bottom row is the consent ladder from Ricochet, carried on one Path Card from you, to the bridge, to the target.

## The engine

The engine is Bridge's pipeline with three additions: dormancy in the confirmation, P\_yes in the score, and a ladder state on every link.

**Pipeline (Bridge, unchanged):** goal → target spec → 5–8 candidate targets from web search → extract A's and each target's public circles → meet in the middle (A→B→D, plus company-level paths) → confirm → rank → Path Card.

**Sourced links (Bridge, unchanged):** the extractor returns relationships with a verbatim quote. Code drops any link whose quote isn't on the page. This is the rule that keeps every path honest.

**Voice confirmation (merged):** for each possible bridge, A taps "I know them" and records a short note. The LLM pulls three things out of the note:

- How close they are: strength 1–3.
- When they last talked. Over a year means dormant, which gets a bonus.
- One personal detail to use in the ask.

**Voice brain-dump (new):** "Name 10 people you know in this space." This seeds A's circle when A has little public footprint. It replaces imports for the demo.

**Score (merged):**

```latex
\text{score} = \text{fit}(D) \times \min(\text{link strength}) \times P_{\text{yes}}(B) \times (1 + 0.3 \cdot \text{dormant}) \times 0.6^{\,\text{company-level}}
```

- Link strength: voice-confirmed with a note = 3, confirmed with no note = 2, public evidence only = 1.
- P\_yes starts at 0.6 and goes up when the note mentions past favours or regular contact.
- At most one person in the middle. With no path, the card switches to the "earn a link" fallback.

**Consent ladder states per link:** found → confirmed → vouched → accepted. The card's warmth label is the lowest state on the path.

## MVP scope for Sunday 4 PM

Bridge's P0 list stays as the core. Two screens are added on top: the bridge's vouch page and the Path Card. Both are small, and both are what makes the demo land.

| Area | Real | Mocked | Cut |
| --- | --- | --- | --- |
| Goal and target discovery | Voice or text goal, target spec, 5–8 candidates with sources |  |  |
| Circles and paths | Quote-verified extractor, meet in the middle, company-level fallback |  | Two people in the middle |
| Your network | Voice confirmation with dormancy, voice brain-dump |  | Data exports, sign-ins |
| Bridge vouch page | No-login link: Intro / Mention me / Advice only / Not now, plus a 10-second voice vouch |  |  |
| Path Card | Public page: who A is, the sourced path, B's vouch, opener for D | Stan Store booking button and connector credit | Real payments |
| No-path fallback | Drafted "earn a link" plan: 3 public interactions where D is active |  | Posting through APIs |
| Infra | Next.js, SSE streaming, cache and replay, deployed so B and D can open links on their phones |  | Accounts and login |

**Storage:** SQLite or JSON for the pipeline cache, as Bridge planned. Use one hosted table (Vercel KV or Supabase) only for Path Cards and vouches, since those must open on other people's phones.

## Build plan and team split

Keep Bridge's 12 tasks and its Sunday 10 AM feature freeze, and add three Keystone tasks. Starting Saturday morning instead of 6 PM gives about 10 extra hours, which covers the additions.

| Role | Owns | Tasks |
| --- | --- | --- |
| Pipeline lead | Search, extractor, circles, matching, meet in the middle | Bridge 3, 5, 6, 7, 8 |
| Frontend lead | Goal screen, live research feed, confirmation cards, paths view, Path Card design | Bridge 9 + K2 |
| Prompts and infra | LLM wrapper, cache, target spec, messages, voice-note parsing, scoring | Bridge 1, 2, 4, 10 + K1 |
| Story and demo | Vouch page, hosted cards, real outreach, Build in Public | K3 + demo |

**Keystone tasks:**

- **K1:** voice note → strength, last-contact date, personal detail. Done when 5 sample notes parse correctly. About 1 hour.
- **K2:** Path Card page: sourced path, vouch audio, opener, mocked Stan booking button. Done when it opens on a phone from a link. About 3 hours.
- **K3:** bridge vouch page with 4 options and voice recording. Each tap updates the card's ladder state. Done when a teammate completes it on their phone. About 2 hours.

1. **Sat 8 AM‒1 PM:** infra, search and extractor (Bridge 1–3, 6). Build in Public post #1.
2. **Sat 1–8 PM:** target spec, candidates, circles, meet in the middle (Bridge 4, 5, 7, 8). UI skeleton with streaming.
3. **Sat 8 PM–2 AM:** confirmation with K1, ranking, message chain, K2 and K3. Find the demo path.
4. **Sun 2 AM:** send the real Path Card to the real bridge (Bridge's "send the real ask" step).
5. **Sun 2–10 AM:** integrate, tune, cache two backup goals. Feature freeze at 10 AM.
6. **Sun 10 AM‒4 PM:** polish, record the fallback video, rehearse, submit, and post the final Build in Public update by 3:30 PM.

## Demo script and pitch

This is Bridge's script with the Path Card as the climax. The moment judges remember is a real bridge vouching for you on a phone, live.

1. **0:00, hook:** "You know what you want. You don't know who to contact, or how to reach them warmly."
2. **0:20, goal:** speak it: "I'm a creator and I want a skincare brand deal."
3. **0:35, research:** the live feed of targets and sourced links. "Every connection has a quote as proof."
4. **1:10, confirm:** "Do you know Jordan?" Tap yes and record: "We collabed twice, last talked in the spring."
5. **1:35, path:** the ranked path with source chips and the warmth label.
6. **1:55, the vouch:** send the Path Card. A teammate playing Jordan taps "Intro" on their phone and records a 10-second vouch. The card's ladder climbs to "vouched" on screen.
7. **2:30, the target's view:** open the card as Maya sees it: the sourced path, Jordan's voice, the opener, and "Book a call" on Stan.
8. **2:50, proof:** "We sent a real one last night. Here's the reply."
9. **3:15, live:** a judge's goal, streaming (cached backup ready).
10. **3:45, close:** "Any goal. A source for every link. A real person vouching for you."

**Against Boardy and Happenstance:** they search their own network or the accounts you link. Keystone starts from a goal, needs no imports, proves every link, and the intro carries a human vouch, not an AI's.

## Risks

Bridge's risk table still applies in full, especially the rule that code checks every evidence quote. These are the risks the merge adds.

| Risk | Mitigation |
| --- | --- |
| Path Card links must open on other phones | Deploy to Vercel early Saturday. Keep only cards and vouches in the hosted table |
| Target privacy on a public card | Cards are unlisted links, show only public sourced facts, and D sees exactly what A saw |
| Bridge says no live | A teammate plays the bridge in the demo. The real attempt is shown as proof |
| Scope creep from the merge | K1–K3 are the only additions. The "earn a link" fallback stays a drafted plan |
| A has little public footprint | Voice brain-dump of 10 people, plus the company-level fallback |

# System design

This is the production-shaped version of Keystone. It's sized so the core still ships by Sunday, and each piece scales without a rewrite.

## Architecture

&#91;embedded content: system architecture · clients, API, jobs, outside services, data\]

Clients talk only to the API. All research runs as Inngest jobs, which call outside services and write verified results to one Postgres graph that every layer reads from.

## API: GraphQL plus a streaming channel

Reads and writes go through GraphQL, because the data is a graph and each screen needs a different slice. Research runs stream over SSE subscriptions. Outside actions arrive as webhooks.

```graphql
type Person { id: ID!, name: String!, headline: String, orgs: [Org!]!, handles: [Handle!]!, links(first: Int): [Link!]! }
type Link { id: ID!, from: Person!, to: Person!, relation: String!, evidence: [Evidence!]!, rung: Rung!, strength: Int!, lastVerifiedAt: DateTime }
type Evidence { url: String!, quote: String!, fetchedAt: DateTime! }
enum Rung { FOUND CONFIRMED VOUCHED ACCEPTED }
type Path { id: ID!, target: Person!, hops: [Link!]!, score: Float!, warmth: String!, why: String! }
type Run { id: ID!, goal: String!, status: RunStatus!, targets: [Person!]!, paths: [Path!]! }
type PathCard { id: ID!, path: Path!, vouch: Vouch, opener: String!, bookingUrl: String }

type Query { run(id: ID!): Run, person(id: ID!): Person, pathCard(id: ID!): PathCard }
type Mutation {
  startRun(goal: String!, profile: ProfileInput!): Run!
  digDeeper(runId: ID!, personId: ID!): Run!
  confirmLink(personId: ID!, knows: Boolean!, voiceNoteUrl: String): Link!
  createPathCard(pathId: ID!): PathCard!
  vouch(cardId: ID!, level: VouchLevel!, voiceNoteUrl: String): PathCard!
}
type Subscription { runEvents(runId: ID!): RunEvent! }
```

- **Stack:** GraphQL Yoga with Pothos inside Next.js. graphql-sse handles subscriptions. DataLoader batches graph lookups so walking links doesn't fire one query per node.
- **Run events:** step started, target found, link found (with evidence), path ranked, run done. The UI renders them as they arrive.
- **Webhooks:** the vouch page and the Stan booking post events that move a card's rung.

## Job pipeline on Inngest

Every run is a durable Inngest function. Each step is retried and cached on its own, so a crash resumes instead of restarting. It runs locally on the demo laptop and on Vercel without timeouts.

| Function | Trigger | Steps | Priority |
| --- | --- | --- | --- |
| run.start | startRun mutation | Graph-first lookup, target spec, candidates, research agent, meet in the middle, rank | Live (highest) |
| run.digDeeper | digDeeper mutation | Research agent focused on one person, re-rank | Live |
| link.reverify | A link about to go on a Path Card is older than 30 days | Refetch source, check the quote is still there | Live |
| card.events | Vouch or booking webhook | Update rung, notify A | Live |
| prewarm.seed | Cron, every 30 min overnight | Run seed goals from the pre-warm list | Background (lowest) |
| bandit.update | After every run | Update query-type and domain estimates | Background |

- **Fast first, deeper on demand:** run.start answers from the graph database in about 2 seconds, then streams new findings. Deeper digging only happens when the user asks.
- **Concurrency:** at most 3 parallel fetches per domain and 20 per run. Cancel a run's jobs when the user leaves.
- **Budgets:** each run caps at 80 pages and $0.50 of search and LLM spend. Pre-warm has its own nightly cap. Respect robots.txt.

## Research agent

The agent looks for shared moments rather than friend lists: an episode, event, collab or campaign where both sides showed up. It pivots across platforms to find them. It searches from both ends at once and always expands the most promising lead.

**Context each step (kept small, the graph lives in the database):** the goal, A's profile, the target, the overlap found so far, the top 10 unexplored leads with their scores, what's been tried, and the budget left.

**Tools:**

| Tool | Reads | Finds |
| --- | --- | --- |
| search | Exa or Brave, with site: and exact phrases | Pages about a person, org or event |
| read\_page | Any public page (Readability or Jina) | Text for the extractor |
| youtube | Descriptions, collab tags, top comments | Collabs, guests, frequent commenters |
| podcasts | Podcast Index episodes and show notes | Co-guests and hosts |
| substack | Recommendations lists | Who recommends whom |
| events | Luma and Eventbrite pages | Hosts, speakers, sponsors |
| x\_public | Public replies and mentions (X API) | Regular public interaction |
| github | Contributors | Co-contributors |
| wayback | Archived team pages | Past coworkers (dormant ties) |
| identity\_pivot | Bio links, Linktree, Stan Store pages | The same person's other accounts |
| extract\_verify | Page text | Links with a verbatim quote, checked in code |

**Hidden connection types it hunts for:** same appearance (episode, panel, video, lineup), same era (team pages in overlapping years), public interaction (regular replies), shared third party (same sponsor, agency, manager or investor), and collab chains.

**Search policy:** best-first from both ends. Each lead is scored by how likely it is to contain someone from the other side, using the LLM's estimate times the bandit's prior for that lead type. The agent stops when a path scores above the threshold or the budget runs out.

**Boundaries:** public pages only, nothing behind a login. LinkedIn is read only through the mutuals panel while the user is viewing a profile.

## Background learning

A contextual bandit learns which leads pay off, updating after every run. It needs no GPU and no training job, so it genuinely improves over the weekend while pre-warm runs overnight.

- **Arms:** lead types (team page, podcast guests, co-founders, press, portfolio, event speakers, campaign page, YouTube collabs, Substack recs, archived team page).
- **Context:** goal category (creator, investor, job, B2B sales, research) and the domain's past yield.
- **Method:** Thompson sampling with a Beta prior per arm and context. The sampled value multiplies the LLM's score for each lead.
- **Reward:** verified links per page read, plus a bonus of 5 when a link lands on a winning path.
- **Logging from day one:** every query, page, extracted link and outcome. That's the training set for a fine-tuned scorer after the hackathon.
- **Proof for judges:** a chart of pages needed per path found across runs, measured on held-out goals so the drop comes from learning, not cache hits.
- **Not this weekend:** fine-tuning a model. That stays on the roadmap slide.

## Database and growing cache

Every run checks the database before the web and writes back what it verifies, so the graph gets faster and richer with use. Postgres on Supabase holds it all, with pgvector for meaning-based search and trigram matching for names.

| Table | Key fields | Shared? |
| --- | --- | --- |
| pages | url\_hash, url, text\_ref (object storage), fetched\_at, expires\_at (30 days) | Shared |
| people | id, canonical\_name, aliases, orgs, handles, profile\_embedding (vector) | Shared, public facts only |
| links\_public | from, to, relation, evidence (url, quote), first\_seen, last\_verified, confidence | Shared |
| links\_private | owner\_user, from, to, strength 1–3, last\_contact, note\_ref, rung | Owner only |
| runs | id, user, goal, category, status, budget\_used | Owner only |
| agent\_log | run\_id, step, action, lead\_type, domain, pages, links\_found, on\_winning\_path | Internal, feeds the bandit |
| bandit\_arms | lead\_type, category, alpha, beta | Internal |
| path\_cards | id, path, rung, vouch\_ref, opener, booking\_url | Unlisted link |

- **Indexes:** vector index on profile embeddings for goal → target matching. Trigram index on names for matching. Composite index on links by (from) and (to) for 2-hop queries.
- **Hot reads:** Redis caches recent people and paths for the demo.
- **Freshness:** links on a Path Card are re-verified if older than 30 days. Pages expire after 30 days.
- **Privacy:** only public, sourced facts are shared across users. Voice notes and vouches stay with their owner. Anyone can request removal, which deletes their person record and links.
