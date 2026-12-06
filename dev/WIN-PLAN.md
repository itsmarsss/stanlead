# How StanLead wins (Sun Dec 6)

One page. Every judge score and every prize maps to a moment we can show, built on things that are real tonight. Details live in `dev/demo/pitch.md`; this is the why.

## The spine: the prompt's three parts

Judges score **requirements** on their own. The demo must make all three unmissable, in order, and say them out loud.

| Prompt part | What they see | Built |
|---|---|---|
| **1 · Pick who you want to reach** | A goal becomes three named people who can say yes, each with a fit reason and a source. Click between them. One is flagged: "his own post says he left Shopify." | Steps 2–3, D41, D47 |
| **2 · See who can introduce you** | The people around each target, every link quote-checked. You recognise someone, or StanLead already knows them from your network, and a path appears: You → Nikolai → Lorinda. When the path is weak, "Go deeper" looks one step further. | Steps 4–6, D49, D50, D51 |
| **3 · Things to talk about, tied to the goal** | Talking points from their own recent posts, the ask to your friend, the note they forward, and your opener, in your voice. | Step 7, D38 |

**Stage rule:** say "one, two, three" as each appears. The step strip in the UI (Tim) lights them up.

## What each judge scores, and what wins it

| Score | The moment that wins it |
|---|---|
| **Functionality** | It runs live on a real goal. A real teammate's real friend vouched by voice. Same inputs give the same targets (D41). The rejected list shows what we threw out and why ("the page spells him 'Paul Nuhort'; we don't guess"). |
| **Creativity** | Three ideas nobody else will have: recognition instead of contact import; the stale catch ("his own farewell post"); StanLead as a network that remembers and refreshes itself (the CRM). |
| **Requirements** | The spine above, said out loud. |

## Prize by prize

| Prize | Our claim | The proof on stage |
|---|---|---|
| **First place** | The only team whose links are all checked, live, on a real person | The whole run |
| **Most AI Native** | The AI reads, verifies and reasons; code decides; it catches its own mistakes | Rejected list with reasons; stale catch; Scout refreshing your network from the open web |
| **Best for Creators** | A creator's network is her business; StanLead runs it | "Built for creators" close: Stan Store link → offers and audience → media-kit card; Save from any profile |
| **Best Design** | Halftone UI with a guide character (Tim) | The UI itself; the deck in the same look |
| **Build in Public** ($5k, separate) | The overnight story with real numbers | `dev/demo/build-in-public.md`; final post before 4:30 PM |
| **AI × Voice theme** | Voice that matters: his friend's recorded vouch, messages in his own writing style, text it like a friend | Play the vouch; Text StanLead on the phone |

## The new act: StanLead remembers your network (D51)

This is the answer to "but what if I don't recognise anyone?", and it is the most ambitious thing we can show honestly.

1. **Save** from any page with the extension: one click on a profile you're looking at. It reads that page only, when you click.
2. **Scout** refreshes your saved people from the open web: new roles, new posts, job changes. Public pages only; it never logs in or browses social sites for you.
3. **Next run starts warm:** people you saved glow in the orbit before you look, and "want to meet" people become targets.

**Stage version (30 s, only if rehearsed):** show the People list filled from last night's run, press Scout, watch it catch Cole's move to Lightspeed as a nudge, then start a new goal and watch saved people light up.

## What we say about the hard questions

| Question | Answer |
|---|---|
| "How do you know it's not hallucinated?" | Every link's quote is checked against the page by code; this run threw out the ones it couldn't prove, and here's why each one went. |
| "Do you log into my accounts?" | Never. Save reads only the page you're looking at, when you click. Scout reads public pages only. |
| "What if I don't know anyone near the target?" | We ask who you know, we remember your network, and we can go one step further. If there's still no path, you get a dated plan to earn one, never a fake intro. |
| "Is this only for Stan creators?" | Built for creators; works for any goal. Our first real user was a student. |

## Risks and the fallback for each

| Risk | Fallback |
|---|---|
| Live run slow or empty on stage | `./scripts/demo.sh warm` before going on; pinned replay at `/?demo=demo`; `/?mock=1` last |
| Text StanLead over real iMessage fails | Fake phone at `/dev/phone`, said plainly |
| CRM act not rehearsed | Cut it to one line in the close: "and it remembers your network" |
| Wi-Fi | Phone hotspot; local production build |

## Owner checklist before 4 PM

- **Backend (Claude):** CRM routes and Scout, the Save extension, chain-message quality: in flight.
- **Frontend (Tim):** step strip; stale pill; fit reason visible; path score shown honestly; rejected reasons; Go deeper button; People view if time.
- **Humans:** Railway deploy and variables; pin with `./scripts/demo.sh pin`; re-record the vouch on the hosted card; BlueBubbles smoke test or commit to the fake phone; two timed rehearsals; final Build in Public post.
