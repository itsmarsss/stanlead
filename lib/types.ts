// The contracts. Copied exactly from dev/docs/04-api-and-events.md § Core types and
// dev/docs/03-architecture.md § Run snapshot. Changes must be additive (new optional fields).

export type Profile = { name: string; about?: string; links: string[] };
// What a caller may send (D48): a name or a link, at least one. A run's snapshot always holds a
// Profile: with no name, A is "You" until step 1 reads the name from A's pages.
export type ProfileInput = { name?: string; about?: string; links: string[] };

// A name the user says they already know in this world, given with the goal (D49). Searched
// against each target's world; tapped (closeness, default 2, and note) when found with a checked link.
export type KnownName = { name: string; closeness?: 1 | 2 | 3; note?: string };

export type Goal = { intent: string; domain: string; constraints: string[] };

export type Person = {
  id: string;              // stable id, e.g. "maya-lee@glow-recipe"
  name: string; aliases: string[]; handles: string[];   // handles like "@jordanpark"
  headline?: string; org?: string; urls: string[];
  orgEvidence?: { url: string; quote: string; via?: "import"; quoteWidened?: true };   // proof they work at org (company paths, org ring); via "import" = A's LinkedIn export (D29); quoteWidened as on Edge
  photoUrl?: string;                                      // P1
  // D43 follow-up 2: a leading honorific the page used ("Dr."), kept out of name and id so
  // "Dr. Michael Hoffman" and "Michael Hoffman" are one person, and kept here so a message can still say "Dr. Hoffman".
  honorific?: string;
};

export type Mention = { mid: string; name: string; handle?: string; org?: string; role?: string; url: string; quote: string };

export type Relation = "cofounded" | "worked_with" | "same_team" | "hosted" | "guest_of"
  | "coauthored" | "sponsored" | "collaborated" | "invested_in" | "mentored" | "other";

export type Edge = {
  id: string; from: string; to: string;          // Person ids
  relation: Relation;
  evidenceUrl: string; evidenceQuote: string;    // the quote passed verifyQuote on that page
  evidenceVia: "page" | "snippet" | "import" | "screenshot" | "memory" | "linkedin";   // snippet = search result only (e.g. LinkedIn); import / screenshot = A's own data (D29); memory = A's earlier tap (D40); linkedin = a mutual LinkedIn showed in A's own browser (D54), additive
  pageDate: string | "unknown";
  confidence: number;                            // RELATION_WEIGHT × recency
  foundVia: string[];                            // query ids that surfaced the page (debug)
  // D42: the quote is the "from" person speaking in the first person on their own page, shown
  // as "from Mike's own post". "handle" = the url is one of their handles; "byline" = the title
  // or byline names them in full. Absent on every other edge.
  authorMatch?: AuthorMatch;
  // D43 follow-up 2: the same quote for the same pair on mirror pages (a syndicated podcast
  // episode). Each url passed the same checks when it was found; evidenceUrl stays the first.
  alsoAt?: string[];
  // D43 follow-up 2: what a receipt shows when evidenceQuote (exactly what verifyQuote checked)
  // doesn't name the other person or was cut mid-word: the page's sentence(s) holding both
  // names (≤ 320 chars), or the quote trimmed to a word boundary. The UI shows displayQuote ?? evidenceQuote.
  displayQuote?: string;
  // The model's quote was under 20 characters and evidenceQuote is the page's own sentence(s)
  // holding it and both names (widenQuote); it passed the unchanged acceptEdge. For the eval's count.
  quoteWidened?: true;
};

export type AuthorMatch = "handle" | "byline";

export type TargetSpec = {
  namedTargets: { name: string; org?: string; why: string }[];
  roles: string[]; orgTypes: string[]; exampleOrgs: string[];
  queries: string[]; mustHave: string[]; why: string;
  // How people in this goal's field show they worked together, as search phrases ("case study"
  // OR client; coauthor OR lab; podcast OR panel). Optional: older runs and templates omit it (D34).
  ties?: string[];
  // Soft signals for fit (D44 follow-up 2): what to favour, never a cap. A's own audience and
  // offers land here, not in mustHave. Optional: older runs and templates omit it.
  prefer?: string[];
};

export type Target = { person: Person; fit: number; fitReason: string; sourceUrl: string; sourceQuote: string; named: boolean;
  weak?: true;     // below the 0.5 pick line, shown because nobody reached it (D41 follow-up); additive
  stale?: TargetStale };  // their own latest post contradicts the fit (D47); kept, shown as "may no longer fit"; additive

export type StaleKind = "left_org" | "stopped_segment" | "role_changed" | "other";
export type TargetStale = { reason: string; kind: StaleKind; hookUrl: string };

export type Ring = "linked" | "org";
// D50: someone found one step further out, around `via` (a ring-1 person of this target) by the
// go-deeper pass. Stored in the target's list so the orbit can show them; their verified link is
// to `via`, never to the target. Additive; ring-1 entries omit both.
export type Near = { personId: string; ring: Ring; via?: string; depth?: 2 };

// D60: a name read on a fetched page about a target's org that failed only the org-evidence
// check ("org_check") or was cut by the per-page cap ("cap"). Unverified: never a Person, never
// near, drawn, scored, put in a path or counted in the honesty stats. Tapping one runs the
// known-name check (#29); only what that proves joins the orbit. Additive.
export type Seen = { name: string; role?: string; url: string; quote: string; why: "org_check" | "cap" };

// closeness drives scoring; level (additive) is the 1-5 the user picked on the "how well"
// scale, kept so the modal shows it again. 0 (strangers) is never stored: it untaps.
export type Know = { personId: string; closeness: 1 | 2 | 3; level?: 1 | 2 | 3 | 4 | 5; voiceNote?: string; at: number };

export type ParsedNote = {
  closenessAdjust: -1 | 0 | 1;
  sharedContext: string;     // <= 12 words
  lastContact: "recent" | "this_year" | "years_ago" | "unknown";
  willingToAsk: boolean;
  hash: string;              // of the voice note it was parsed from
};

export type Path = {
  id: string;
  kind: "known" | "direct" | "company" | "chain";   // chain (D50): A → B → C → D, additive
  nodes: string[];           // [A, D] | [A, B, D] | [A, B, C, D] (chain)
  edges: Edge[];             // B–D edges (direct) or A–D edges (known); chain: B–C and C–D edges; public A–B edges as receipts
  orgEvidence?: { url: string; quote: string; via?: "import"; quoteWidened?: true };   // company paths; a chain's shared-org hop
  orgLink?: 1 | 2;           // chain only (D50): the hop that is a shared org (1 = B–C, 2 = C–D), whose person's evidence is orgEvidence
  fit: number; linkStrengths: number[]; score: number;
  weakest: { index: number; label: string };      // "Jordan → Maya: panel at Creator Week (creatorweek.com)"
  flags: ("unsure" | "dormant")[];
  why: string;
};

// A page as read by lib/fetchPage.ts (05 § Page reading). Added in #4.
export type Page = {
  url: string; title: string; text: string; date: string | "unknown";
  domain: string; via: "direct" | "jina" | "snippet";
  links: string[];          // absolute hrefs from the raw DOM (first 200); used by the link-in-bio pivot
  images?: PageImage[];     // raw-DOM <img>s (first 100), direct fetches only; orbit photos (#27)
  // The whole page text with every short line, only when read with keepShort (A's own pages,
  // step 1): Readability drops a store's bio and cleanText drops repeated short lines.
  ownText?: string;
};

// One <img> as read from the raw DOM (#27). nearbyText is the figcaption or the name-like text of
// the smallest container that holds only this image; "" when that isn't clear.
export type PageImage = { src: string; alt: string; nearbyText: string };

// One thing A sells on their Stan Store (D43). The title is copied from the store page and was
// found in its text before it was stored; url is the product page when the store links one.
export type OfferKind = "digital product" | "coaching" | "course" | "community" | "membership" | "event" | "freebie";
export type Offer = { title: string; kind: OfferKind; price?: string; url?: string };
// Where one of A's writing samples came from: the store's bio line, a product description on the
// store, a newsletter post, or another of A's own pages. url is always one of A's pages.
export type StyleSource = { url: string; kind: "bio" | "offer" | "post" | "page" };

export type Hook = { hook: string; url: string; date: string | "unknown" };

export type TalkingPoints = { withB: string[]; withD: { point: string; url: string | null }[] };

export type Messages = {
  toB?: string; forwardable?: string; toD: string; subjectLine?: string;
  forwardableToD?: string;         // chain paths (D50): the short note C sends D; forwardable is B's note to C. Additive
  talkingPoints: TalkingPoints;
  style: "mine" | "generic";
  voiceStrength?: "weak" | "ok";   // style "mine" with samples: "weak" from 2 or fewer, or under 200 characters (D38 follow-up 6); additive
};

// A's writing habits, derived once per run from styleSamples (D38). phrases are verbatim from the samples.
export type StyleCard = {
  sentenceLength: "short" | "medium" | "long"; formality: "casual" | "neutral" | "formal";
  greeting: string | null; signOff: string | null; emoji: "none" | "some" | "lots";
  punctuation: string; phrases: string[];
};

export type Fallback = { dId: string; steps: { action: string; where: string; url: string; why: string }[];
  note?: string };  // one honest sentence when there is nothing sourced to plan from (D41 follow-up); additive

export type RunStats = { pagesRead: number; edgesVerified: number; edgesRejected: number; people: number; ms: number };

export type StepId = "profile" | "spec" | "targets" | "orbit" | "notes" | "rank" | "messages" | "fallback";

export type RejectedEdge = {
  url: string; from: string; to: string; quote: string;
  reason: "quote_not_found" | "name_missing" | "names_far_from_quote" | "self_edge" | "quote_too_short"
    // A target candidate the goal doesn't name, found with no org (D30): from is "targets", to is the person.
    | "target_no_org"
    // A link found on an A-side search page that names none of A's orgs, handles or own links (D35 follow-up).
    | "not_about_a";
  // Plain-English reason, at most ~20 words (explainReject in lib/verify.ts); older runs omit it.
  detail?: string;
};

// Shared places (D39): an event, org, school, show or campaign a page says someone took part in.
// The quote passed verifyQuote on url, names the place, and the person is named within 600
// characters of it. A match between A's places and someone else's is decided in code (lib/places.ts).
export type PlaceType = "event" | "org" | "school" | "show" | "campaign";
// fromProfile (D39 follow-up 2): A's own words (the about line or A's linked page), not a public
// quote; url is "" then. Only A has such places, and only schools.
export type Place = { name: string; type: PlaceType; quote: string; url: string; fromProfile?: true };
export type SharedPlace = {
  personId: string; place: { name: string; type: PlaceType };
  aQuote: string; theirQuote: string; urls: string[];     // [A's page, their page]
};
export type Places = { found: Record<string, Place[]>; shared: SharedPlace[] };   // found: personId ("a" too) -> places

// Path Cards
export type Rung = "found" | "confirmed" | "vouched" | "accepted";
export type VouchLevel = "intro" | "mention" | "advice" | "not_now";

// The media kit on a Path Card (D45): who A is and what they sell, frozen from the run at card
// creation. Every proof item is a quote-checked edge on the path or a place A shares with D.
export type CardCreator = {
  name: string; handle?: string; bookingUrl?: string; storeUrl?: string;
  offers?: Pick<Offer, "title" | "kind" | "price">[];   // at most 3, freebies last; absent with no offers
  audience?: string; platforms?: string[];
  proof: { label: string; url: string }[];
};

export type PublicCard = {
  id: string; rung: Rung; createdAt: number;
  a: { name: string; about: string; bookingUrl?: string };
  goal: string;
  people: Record<string, Person>;      // only the people on the path
  path: Path;
  forwardable?: string; toD: string; talkingPointsWithD: TalkingPoints["withD"];
  forwardableToD?: string;             // chain paths (D50): C's note to D
  toB?: string;                        // only with a valid bridge token
  bridge: boolean;                     // true when the request had a valid token
  vouch?: { level: VouchLevel; hasAudio: boolean; at: number };
  acceptedAt?: number;
  creator?: CardCreator;               // D45; cards made before it omit it
};

// One row of A's LinkedIn Connections.csv, parsed in the browser (#31). The email column never
// leaves the browser, so it isn't here.
export type Connection = { name: string; company?: string; position?: string; connectedOn?: string; url?: string };

// Run snapshot (03-architecture.md § Run snapshot)
export type RunStatus = "created" | "researching" | "ready" | "ranking" | "completed" | "failed";

export type RunSnapshot = {
  id: string; runKey: string; status: RunStatus; sourceRunId?: string;   // set on replays
  createdAt: number;
  profile: Profile; goal: string;
  normalized?: { aboutA: string; goal: Goal; aliases: string[]; handles: string[]; orgs: string[];
                 isCreator: boolean; styleSamples: string[]; bookingUrl?: string;
                 styleCard?: StyleCard;                  // added by step 7 (D38)
                 // A's world, for lead affinity (D39). Optional: older runs omit them.
                 schools?: string[]; locations?: string[]; platforms?: string[]; topics?: string[];
                 // What A sells and for whom, from A's Stan Store (D43). Optional: older runs omit them.
                 offers?: Offer[]; audience?: string;
                 // "derived": the model gave no audience, so code wrote it from the offer titles. Optional.
                 audienceSource?: "model" | "derived";
                 // Where each style sample was read, same order as styleSamples (D38 follow-up). Optional.
                 styleSampleSources?: StyleSource[] };
  spec?: TargetSpec;
  targets: Target[];                                   // top 3
  people: Record<string, Person>;
  edges: Edge[];                                       // verified only
  near: Record<string, Near[]>;                        // dId -> people around them
  aLinked: Record<string, string>;                     // personId -> A–person edge id (A-side)
  suggested: Record<string, { dId: string; edgeId: string }[]>;
  knows: Record<string, Know>;
  dismissed: string[];
  parsedNotes: Record<string, ParsedNote>;
  hooks: Record<string, Hook[]>;                       // dId -> hooks
  focusD?: string;
  paths?: Path[];
  messages: Record<string, Messages>;                  // pathId, or pathId + "#generic"
  fallback?: Fallback;
  stats: RunStats;
  stepTimings: Partial<Record<StepId, number>>;
  rejected: RejectedEdge[];
  retriedTargets?: boolean;
  searchSources?: { url: string; quote: string; date?: string }[];   // pages step 3 read when it picked nobody (D41 follow-up)
  connections?: Connection[];                          // A's LinkedIn connections (#31), never emails
  ownerKey?: string;                                   // whose network memory this run reads and writes (D40)
  partial?: { step: StepId; message: string };         // phase 2 stopped early after ranking (#79): paths kept
  places?: Places;                                     // shared places (D39); older runs omit it
  knowsGiven?: KnownName[];                            // names A said they know, from the request (D49)
  knowsUnmatched?: string[];                           // of those, the ones step 4 found near no target (D49)
  deeper?: DeeperRecord;                               // the last go-deeper pass (D50); older runs omit it
  seen?: Record<string, Seen[]>;                       // dId -> unverified names (D60); older runs omit it
};

// The last go-deeper pass on a run (D50): when it ran, who it added (ring 2), and how long it took.
export type DeeperRecord = { at: number; added: string[]; queries: number; ms: number; partial?: true };
