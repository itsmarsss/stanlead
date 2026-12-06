// zod schemas for every request body (04 § Routes, § Input validation) and for RunEvent,
// so fixtures and tests can validate events. The type checks at the bottom keep these in
// lockstep with lib/types.ts and lib/events.ts: change one, the compiler makes you change the other.
import { z } from "zod";
import { liPhotoField } from "./li-photo";
import type * as T from "./types";
import type { DebugInfo, RunEvent } from "./events";

const url = z.string().url().refine(u => /^https?:\/\//i.test(u), "must be an http(s) URL");
const evidence = z.object({ url: z.string(), quote: z.string(), via: z.literal("import").optional(), quoteWidened: z.literal(true).optional() }).strict();

// ---- Request bodies ----

// A name or a link, at least one (D48): with only a link, step 1 reads the name from the page.
export const ProfileSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  about: z.string().trim().max(200).optional(),
  links: z.array(url).max(5).default([]),
}).strict().refine(p => !!p.name || p.links.length > 0, { message: "Give a name or a link", path: ["name"] });

const closeness = z.union([z.literal(1), z.literal(2), z.literal(3)]);

// Someone the user already knows in this world (D49): searched against each target's world.
export const KnownNameSchema = z.object({
  name: z.string().trim().min(3).max(80),
  closeness: closeness.optional(),
  note: z.string().trim().max(1000).optional(),
}).strict();

export const RunRequest = z.object({
  profile: ProfileSchema,
  goal: z.string().trim().min(5).max(500),
  mode: z.enum(["auto", "live", "replay"]).optional(),
  knows: z.array(KnownNameSchema).max(10).optional(),
}).strict();

export const KnowBody = z.union([
  z.object({ personId: z.string().min(1), closeness,
    level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional(), voiceNote: z.string().max(1000).optional() }).strict(),
  z.object({ personId: z.string().min(1), remove: z.literal(true) }).strict(),
  z.object({ personId: z.string().min(1), dismiss: z.literal(true) }).strict(),
]);

// "Know anyone at {org}?" (#29): one typed or spoken name for one target.
export const KnowNameBody = z.object({ dId: z.string().min(1), name: z.string().trim().min(3).max(80) }).strict();

// LinkedIn connections (#31), parsed in the browser. Strict, so a row carrying an email (or any
// other column) is rejected: emails never reach the server.
export const ConnectionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  company: z.string().trim().max(200).optional(),
  position: z.string().trim().max(200).optional(),
  connectedOn: z.string().trim().max(40).optional(),
  url: z.string().trim().max(300).optional(),
}).strict();
export const ConnectionsBody = z.object({ connections: z.array(ConnectionSchema).max(30_000) }).strict();

// A pasted or uploaded mutuals screenshot (#30): an image data URL of at most 4 MB of image bytes.
export const MUTUALS_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const MutualsBody = z.object({
  dId: z.string().min(1),
  image: z.string()
    .regex(/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/, "must be a base64 PNG, JPEG, WebP or GIF data URL")
    .max(Math.ceil(MUTUALS_IMAGE_MAX_BYTES / 3) * 4 + 40, "image is over 4 MB"),
}).strict();

// D54: the mutuals LinkedIn showed for one target, read in the user's own browser. Each is one of
// A's 1st-degree connections: name, headline and their /in/ profile url only.
export const LinkedInPersonSchema = z.object({
  name: z.string().trim().min(2).max(100),
  headline: z.string().trim().max(300).optional(),
  url: z.string().trim().max(2000).url().refine(u => /^https:\/\/([a-z]+\.)?linkedin\.com\/in\/[^/?#]+/i.test(u), "must be a linkedin.com/in/ profile url"),
  photo: liPhotoField,   // D62: their LinkedIn photo url, as her browser read it
}).strict();
export const LinkedInMutualsBody = z.object({
  owner: z.string().max(300).optional(),   // ignored (D67): the session is the owner
  dId: z.string().min(1),
  profileUrl: z.string().trim().max(2000).url().optional(),   // D's own LinkedIn profile, where the mutuals link was
  mutuals: z.array(LinkedInPersonSchema).max(1000),
}).strict();

export const PathsBody = z.object({ focusD: z.string().min(1).optional() }).strict();

// The go-deeper pass (D50): {} for every target, or one target.
export const DeeperBody = z.object({ dId: z.string().min(1).optional() }).strict();

export const MessagesBody = z.object({
  runId: z.string().min(1),
  pathId: z.string().min(1),
  tone: z.enum(["casual", "formal"]).optional(),
  style: z.enum(["mine", "generic"]).optional(),
}).strict();

// A demo label goes in a URL (/?demo=<label>): short, lowercase, url-safe. Added in #23.
export const DemoLabel = z.string().trim().min(1).max(40).regex(/^[a-z0-9][a-z0-9_-]*$/, "use a-z, 0-9, - or _");
export const PinBody = z.object({ label: DemoLabel }).strict();

// `edits`: the owner's edited messages (additive). They replace the run's text on the card.
const CardText = z.string().trim().min(1).max(4000);
export const CardEdits = z.object({ toB: CardText.optional(), forwardable: CardText.optional(), toD: CardText.optional() }).strict();
export const CardCreateBody = z.object({ runId: z.string().min(1), pathId: z.string().min(1), edits: CardEdits.optional() }).strict();

export const VouchLevelSchema = z.enum(["intro", "mention", "advice", "not_now"]);

// The text fields of the multipart vouch form; the audio part is checked separately.
export const VouchFields = z.object({ k: z.string().min(1), level: VouchLevelSchema });

export const VOUCH_AUDIO_TYPES = ["audio/webm", "audio/mp4", "audio/mpeg", "audio/ogg"] as const;
export const VOUCH_AUDIO_MAX_BYTES = 2 * 1024 * 1024;

export type RunRequest = z.infer<typeof RunRequest>;
export type KnowBody = z.infer<typeof KnowBody>;
export type PathsBody = z.infer<typeof PathsBody>;
export type DeeperBody = z.infer<typeof DeeperBody>;
export type KnowNameBody = z.infer<typeof KnowNameBody>;
export type ConnectionsBody = z.infer<typeof ConnectionsBody>;
export type MutualsBody = z.infer<typeof MutualsBody>;
export type LinkedInMutualsBody = z.infer<typeof LinkedInMutualsBody>;
export type LinkedInPerson = z.infer<typeof LinkedInPersonSchema>;
export type MessagesBody = z.infer<typeof MessagesBody>;
export type CardCreateBody = z.infer<typeof CardCreateBody>;
export type PinBody = z.infer<typeof PinBody>;
export type VouchFields = z.infer<typeof VouchFields>;

// ---- Core types ----

export const StepIdSchema = z.enum(["profile", "spec", "targets", "orbit", "notes", "rank", "messages", "fallback"]);
export const RingSchema = z.enum(["linked", "org"]);
export const SeenSchema = z.object({ name: z.string(), role: z.string().optional(), url: z.string(), quote: z.string(), why: z.enum(["org_check", "cap"]) }).strict();
export const RelationSchema = z.enum([
  "cofounded", "worked_with", "same_team", "hosted", "guest_of",
  "coauthored", "sponsored", "collaborated", "invested_in", "mentored", "other",
]);

export const PlaceTypeSchema = z.enum(["event", "org", "school", "show", "campaign"]);

export const PersonSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1), aliases: z.array(z.string()), handles: z.array(z.string()),
  headline: z.string().optional(), org: z.string().optional(), urls: z.array(z.string()),
  orgEvidence: evidence.optional(),
  photoUrl: z.string().optional(),
  honorific: z.string().optional(),
}).strict();

export const EdgeSchema = z.object({
  id: z.string().min(1), from: z.string().min(1), to: z.string().min(1),
  relation: RelationSchema,
  evidenceUrl: z.string(), evidenceQuote: z.string(),
  evidenceVia: z.enum(["page", "snippet", "import", "screenshot", "memory", "linkedin"]),
  pageDate: z.string(),
  confidence: z.number().min(0).max(1),
  foundVia: z.array(z.string()),
  authorMatch: z.enum(["handle", "byline"]).optional(),
  alsoAt: z.array(z.string()).optional(),
  displayQuote: z.string().optional(),
  quoteWidened: z.literal(true).optional(),
}).strict();

export const TargetSpecSchema = z.object({
  namedTargets: z.array(z.object({ name: z.string(), org: z.string().optional(), why: z.string() }).strict()),
  roles: z.array(z.string()), orgTypes: z.array(z.string()), exampleOrgs: z.array(z.string()),
  queries: z.array(z.string()), mustHave: z.array(z.string()), why: z.string(), ties: z.array(z.string()).optional(),
  prefer: z.array(z.string()).optional(),
}).strict();

export const TargetSchema = z.object({
  person: PersonSchema, fit: z.number().min(0).max(1), fitReason: z.string(),
  sourceUrl: z.string(), sourceQuote: z.string(), named: z.boolean(), weak: z.literal(true).optional(),
  stale: z.object({ reason: z.string(), kind: z.enum(["left_org", "stopped_segment", "role_changed", "other"]), hookUrl: z.string() }).strict().optional(),
}).strict();

export const PathSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["known", "direct", "company", "chain"]),
  nodes: z.array(z.string()).min(2).max(4),
  edges: z.array(EdgeSchema),
  orgEvidence: evidence.optional(),
  orgLink: z.union([z.literal(1), z.literal(2)]).optional(),
  fit: z.number(), linkStrengths: z.array(z.number()), score: z.number(),
  weakest: z.object({ index: z.number().int(), label: z.string() }).strict(),
  flags: z.array(z.enum(["unsure", "dormant"])),
  why: z.string(),
}).strict();

export const TalkingPointsSchema = z.object({
  withB: z.array(z.string()),
  withD: z.array(z.object({ point: z.string(), url: z.string().nullable() }).strict()),
}).strict();

export const MessagesSchema = z.object({
  toB: z.string().optional(), forwardable: z.string().optional(), toD: z.string(), subjectLine: z.string().optional(),
  forwardableToD: z.string().optional(),
  talkingPoints: TalkingPointsSchema,
  style: z.enum(["mine", "generic"]),
  voiceStrength: z.enum(["weak", "ok"]).optional(),
}).strict();

export const FallbackSchema = z.object({
  dId: z.string(),
  steps: z.array(z.object({ action: z.string(), where: z.string(), url: z.string(), why: z.string() }).strict()),
  note: z.string().optional(),
}).strict();

export const RunStatsSchema = z.object({
  pagesRead: z.number().int().min(0), edgesVerified: z.number().int().min(0), edgesRejected: z.number().int().min(0),
  people: z.number().int().min(0), ms: z.number().min(0),
}).strict();

export const OfferKindSchema = z.enum(["digital product", "coaching", "course", "community", "membership", "event", "freebie"]);

export const CardCreatorSchema = z.object({
  name: z.string(), handle: z.string().optional(), bookingUrl: z.string().optional(), storeUrl: z.string().optional(),
  offers: z.array(z.object({ title: z.string(), kind: OfferKindSchema, price: z.string().optional() }).strict()).max(3).optional(),
  audience: z.string().optional(), platforms: z.array(z.string()).optional(),
  proof: z.array(z.object({ label: z.string(), url: z.string() }).strict()),
}).strict();

export const PublicCardSchema = z.object({
  id: z.string().min(1), rung: z.enum(["found", "confirmed", "vouched", "accepted"]), createdAt: z.number(),
  a: z.object({ name: z.string(), about: z.string(), bookingUrl: z.string().optional() }).strict(),
  goal: z.string(),
  people: z.record(PersonSchema),
  path: PathSchema,
  forwardable: z.string().optional(), toD: z.string(), talkingPointsWithD: TalkingPointsSchema.shape.withD,
  forwardableToD: z.string().optional(),
  toB: z.string().optional(),
  bridge: z.boolean(),
  vouch: z.object({ level: VouchLevelSchema, hasAudio: z.boolean(), at: z.number() }).strict().optional(),
  acceptedAt: z.number().optional(),
  creator: CardCreatorSchema.optional(),
}).strict();

// ---- Events ----

export const DebugInfoSchema = z.object({
  tag: z.string(), cache: z.boolean(), ms: z.number().optional(), model: z.string().optional(),
  inTok: z.number().optional(), outTok: z.number().optional(), url: z.string().optional(), query: z.string().optional(),
  note: z.string().optional(),
}).strict();

const ev = <S extends z.ZodRawShape>(shape: S) =>
  z.object({ seq: z.number().int().min(0), t: z.number().min(0), ...shape }).strict();

export const RunEventSchema = z.discriminatedUnion("type", [
  ev({ type: z.literal("run.started"), runId: z.string(), replay: z.boolean(), phase: z.union([z.literal(1), z.literal(2)]) }),
  ev({ type: z.literal("step.started"), step: StepIdSchema, label: z.string() }),
  ev({ type: z.literal("step.progress"), step: StepIdSchema, message: z.string(), url: z.string().optional() }),
  ev({ type: z.literal("step.completed"), step: StepIdSchema, summary: z.string(), ms: z.number(), partial: z.boolean().optional() }),
  ev({ type: z.literal("spec.ready"), spec: TargetSpecSchema }),
  ev({ type: z.literal("target.found"), target: TargetSchema }),
  ev({ type: z.literal("person.near"), dId: z.string(), ring: RingSchema, person: PersonSchema, edge: EdgeSchema.optional(), orgEvidence: evidence.optional(),
    via: z.string().optional(), depth: z.literal(2).optional() }),
  ev({ type: z.literal("edge.added"), dId: z.string(), personId: z.string(), edge: EdgeSchema, via: z.string().optional(), depth: z.literal(2).optional() }),
  ev({ type: z.literal("deeper.started"), dIds: z.array(z.string()), around: z.array(z.string()), queries: z.number().int().min(0) }),
  ev({ type: z.literal("deeper.done"), added: z.number().int().min(0), paths: z.number().int().min(0), ms: z.number().min(0), partial: z.boolean().optional() }),
  ev({ type: z.literal("person.seen"), dId: z.string(), seen: SeenSchema }),
  ev({ type: z.literal("person.suggested"), personId: z.string(), dId: z.string(), edgeId: z.string(), edge: EdgeSchema.optional(), person: PersonSchema.optional() }),
  ev({ type: z.literal("people.merged"), into: z.string(), from: z.array(z.string()) }),
  ev({ type: z.literal("place.shared"), personId: z.string(), place: z.object({ name: z.string(), type: PlaceTypeSchema }).strict(),
    aQuote: z.string(), theirQuote: z.string(), urls: z.array(z.string()) }),
  ev({ type: z.literal("stats"), stats: RunStatsSchema }),
  ev({ type: z.literal("research.done"), stats: RunStatsSchema }),
  ev({ type: z.literal("path.ranked"), paths: z.array(PathSchema), people: z.record(PersonSchema) }),
  ev({ type: z.literal("messages.ready"), pathId: z.string(), messages: MessagesSchema, flagged: z.array(z.string()).optional() }),
  ev({ type: z.literal("fallback.ready"), fallback: FallbackSchema }),
  ev({ type: z.literal("debug"), kind: z.enum(["llm", "search", "page", "messages"]), detail: DebugInfoSchema }),
  ev({ type: z.literal("run.completed") }),
  ev({ type: z.literal("error"), step: StepIdSchema.optional(), message: z.string(), recoverable: z.boolean() }),
]);

// ---- Compile-time lockstep with the contracts ----

type Equals<A, B> = (<X>() => X extends A ? 1 : 2) extends (<X>() => X extends B ? 1 : 2) ? true : false;
type Assert<_ extends true> = never;
// RunEvent is written as an intersection, which the strict check can't see through.
type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

export type _ContractChecks = [
  Assert<Equals<z.infer<typeof PersonSchema>, T.Person>>,
  Assert<Equals<z.infer<typeof EdgeSchema>, T.Edge>>,
  Assert<Equals<z.infer<typeof SeenSchema>, T.Seen>>,
  Assert<Equals<z.infer<typeof TargetSpecSchema>, T.TargetSpec>>,
  Assert<Equals<z.infer<typeof TargetSchema>, T.Target>>,
  Assert<Equals<z.infer<typeof PathSchema>, T.Path>>,
  Assert<Equals<z.infer<typeof MessagesSchema>, T.Messages>>,
  Assert<Equals<z.infer<typeof FallbackSchema>, T.Fallback>>,
  Assert<Equals<z.infer<typeof RunStatsSchema>, T.RunStats>>,
  Assert<Equals<z.infer<typeof PublicCardSchema>, T.PublicCard>>,
  Assert<Equals<z.infer<typeof CardCreatorSchema>, T.CardCreator>>,
  Assert<Equals<z.infer<typeof DebugInfoSchema>, DebugInfo>>,
  Assert<Mutual<z.infer<typeof RunEventSchema>, RunEvent>>,
  Assert<Equals<z.infer<typeof ProfileSchema>, T.ProfileInput>>,
  Assert<Equals<z.infer<typeof ConnectionSchema>, T.Connection>>,
  Assert<Equals<z.infer<typeof KnownNameSchema>, T.KnownName>>,
];
