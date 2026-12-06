# 08 · Interactions: inputs and outputs

Every user action in the minimal UI, in the order a run goes, with what the user gives, what the
client calls, and what comes back. Endpoints are the ones `lib/client/api.ts` calls; the events
are in 04-api-and-events.md. Mock mode (the **Mock data** switch, or `?mock=1`) swaps the
streaming calls for recorded fixtures and makes the write calls no-ops or errors, as noted.

A = you (the user). B = the person you know (the bridge). D = the target, who can say yes.

## 1. Question screen (`/`)

| Step | You give | Rules | Goes to |
|---|---|---|---|
| First name | text | required | `profile.name` (joined with the last name) |
| Last name | text | optional | `profile.name` |
| Interests | one line | optional, ≤ `LIMITS.about` | `profile.about` |
| Goal | typed, held mic (Web Speech) or an example pill | required, 5–500 chars | `goal` |
| Links | up to 5 URLs | optional, http(s) | `profile.links` |
| People you know | up to 10 full names | optional, 3–80 chars each | `knows: [{ name }]` |

- **Next / Enter** moves one step on; saved answers stay filled in. On the last step, or on the
  goal step when everything after it is already answered (a returning user), it submits.
- **Submit** → `POST /api/run { profile, goal, mode, knows? }` (SSE). The profile is saved in this
  browser (`bridge.profile`); the goal and names are not.
- **You get back** (stream): `run.started` (the URL becomes `/?run=…`), `spec.ready`,
  `target.found` (the people who can say yes), `person.near` / `person.suggested` (people around
  them), `stats`, `step.progress` (the live feed; "you said you know them" marks a name you gave
  as known), `research.done`.

## 2. Orbit screen (who do you know?)

| Action | You give | Call | You get back |
|---|---|---|---|
| Pick a target tab | a click / ←→ | none | that target's orbit |
| Tap a person | a level (keys 0–5) and an optional voice or text note | `POST /api/run/:id/know { personId, closeness, level, voiceNote? }` (optimistic, rolled back on error; no-op in mock) | the chip lights; the count on Find my path goes up |
| Remove / Not someone I know | a click | same endpoint | the tap or suggestion is cleared |
| **Help us find more** → Name someone at {org} | a full name (typed or said) | `POST /api/run/:id/know-name { dId, name }` (not in mock) | added and tapped if a public result shows they work there, else the reason |
| → Add {D}'s mutuals | a screenshot (paste, drop or file; PNG/JPEG/WebP/GIF, < 4 MB) | `POST /api/run/:id/mutuals { dId, image }` (not in mock) | the names read; the image is not kept |
| → Import your LinkedIn connections | `Connections.csv` from LinkedIn's export | parsed in the browser, then `POST /api/run/:id/connections { connections }` (no emails sent; not in mock) | how many matched people near your targets |
| Sources checked | open the fold | `GET` rejected list on demand | pages read, links verified, each rejected link with its plain-English reason |
| **Find my path** | a click | `POST /api/run/:id/paths { focusD? }` (SSE) | `path.ranked`, `messages.ready` (or `fallback.ready` when no path), `run.completed` |

## 3. Results screen

The three outreach steps at the top say who does what:

1. **You** send B your ask and the Path Card link.
2. **B** picks how far they'll vouch (Intro, Mention me, Advice only, Not now), can record a voice
   note, then forwards the note and D's link.
3. **D** opens the card and can book a call.

| Action | You give | Call | You get back |
|---|---|---|---|
| Pick a path | a click | none | its messages and card |
| Messages tabs | none | from `messages.ready` | Things to talk about; **Ask {B}** (`toB`, you send it to B); **{B} forwards** (`forwardable`, B sends it to D); **Your note on the card** (`toD`, D reads it on the card B forwards; only a direct path calls it **Opener for {D}**, which you send yourself) |
| Your voice / Generic | a toggle | `POST /api/messages { runId, pathId, style }` | the set rewritten; a note when your voice came from too few samples |
| Regenerate | casual or formal | `POST /api/messages { runId, pathId, tone }` | a new set |
| Edit a message | text | kept in the client | your edit is what you copy |
| **Create Path Card** | a click | `POST /api/cards { runId, pathId }` | `{ id, bridgeUrl, targetUrl }`; copy or share the bridge link to B; then the ladder updates by polling `GET /api/cards/:id` |
| No path | none | `fallback.ready` | up to 3 sourced steps to earn a link with D (or one honest note), and other targets to try |

## 4. Bridge page (`/c/:id?k=…`, what B sees)

- **Sees:** A's about line, A's ask (`toB`), the chain with receipts.
- **Gives:** a level (keys 1–4 or a typed answer) and, for Intro or Mention me, an optional 15 s
  voice note → `POST /api/cards/:id/vouch` (multipart).
- **Gets back:** D's link (copy or share) and the note to send with it ("Copy note + link"); can
  change the answer later.

## 5. Target page (`/c/:id`, what D sees)

- **Sees:** the ladder (polled), A's goal and about, the chain, B's voice vouch, A's opener and
  talking points, A's media kit when the run read one.
- **Gives:** Book a call → `POST /api/cards/:id/accept`, which opens A's booking link.
