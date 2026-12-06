// Path Cards (04 § Routes (cards), D20, D25): create a card by freezing a ranked path and its
// messages out of the run snapshot, gate the bridge view and the vouch with a token, climb the
// consent ladder, and store the voice vouch on the data volume.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { RELATION_LABEL, domainOf } from "./client/labels";
import { db, loadSnapshot } from "./db";
import { getEnv } from "./env";
import { storefrontUrl } from "./handles";
import { topOffers } from "./messages";
import { textVouch } from "./messaging/conversation";
import { loadCard } from "./mock/fixtures";
import { registry } from "./registry";
import type { CardCreator, Path, Person, PlaceType, PublicCard, Rung, RunSnapshot, VouchLevel } from "./types";

// What a card freezes at creation, so a later re-rank never changes a card someone already got.
// `toB` lives here but only reaches a request that carries the bridge token.
export type CardPayload = Pick<PublicCard, "a" | "goal" | "people" | "path" | "forwardable" | "forwardableToD" | "toD" | "talkingPointsWithD" | "toB" | "creator">;

export type CardLinks = { id: string; bridgeUrl: string; targetUrl: string };

type CardRow = {
  id: string; run_id: string; path_id: string; bridge_token: string; rung: Rung;
  payload: string; created_at: number; accepted_at: number | null;
};
type VouchRow = { card_id: string; level: VouchLevel; audio_path: string | null; mime: string | null; created_at: number };

export type CardError = { error: string; status: number };
const fail = (status: number, error: string): CardError => ({ status, error });
export const isCardError = (x: unknown): x is CardError => typeof x === "object" && x !== null && "error" in x && "status" in x;

// ---- Ids and tokens ----

export const newCardId = () => randomBytes(8).toString("base64url").slice(0, 10);
export const newBridgeToken = () => randomBytes(16).toString("hex");

// Constant-time, so the token can't be guessed a character at a time.
export function tokenOk(expected: string, given: string | null | undefined): boolean {
  if (!given) return false;
  const a = Buffer.from(expected), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function cardLinks(base: string, id: string, token: string): CardLinks {
  const root = base.replace(/\/+$/, "");
  return { id, bridgeUrl: `${root}/c/${id}?k=${token}`, targetUrl: `${root}/c/${id}` };
}

// ---- The ladder ----

const ORDER: Rung[] = ["found", "confirmed", "vouched", "accepted"];

// Intro and Mention me make the card Vouched; Advice only and Not now record the level and
// leave it Confirmed. The ladder never drops below a rung D has already reached (accepted).
export function rungAfterVouch(current: Rung, level: VouchLevel): Rung {
  if (current === "accepted") return current;
  return level === "intro" || level === "mention" ? "vouched" : "confirmed";
}

export const rungAfterAccept = (_current: Rung): Rung => "accepted";
export const rungIndex = (r: Rung) => ORDER.indexOf(r);

// ---- The media kit (D45) ----

const MAX_PROOF = 6;
const PREP: Record<PlaceType, string> = { event: "at", org: "at", school: "at", show: "on", campaign: "in" };

// Who A is and what they sell, for the card. Proof is only what the run verified, each with its
// url: an edge on the path that is in snap.edges with the same source (memory and other url-less
// edges drop out), the org evidence that puts B at D's org on a company path, the places A
// shares with D, then A's own places from public pages (places.found.a: a hackathon on Devpost).
// Nothing here is written by a model.
export function creatorOf(snap: RunSnapshot, p: Path): CardCreator {
  const n = snap.normalized;
  const nameOf = (id: string) => (id === "a" ? snap.profile.name : snap.people[id]?.name ?? id);
  const dId = p.nodes.at(-1)!;
  const verified = new Map(snap.edges.map(e => [e.id, e]));
  const proof: CardCreator["proof"] = [];
  const add = (label: string, url: string) => {
    if (!/^https?:\/\//i.test(url) || proof.some(x => x.url === url && x.label === label)) return;
    proof.push({ label, url });
  };
  for (const e of p.edges) {
    const v = verified.get(e.id);
    if (!v || v.evidenceUrl !== e.evidenceUrl) continue;
    if (v.evidenceVia === "linkedin") continue;   // D54: her own LinkedIn, never shown as public proof
    const where = domainOf(v.evidenceUrl);
    add(`${nameOf(v.from)} and ${nameOf(v.to)}: ${RELATION_LABEL[v.relation]}${where ? ` (${where})` : ""}`, v.evidenceUrl);
  }
  const org = companyProof(snap, p);
  if (org) add(org.label, org.url);
  for (const sp of snap.places?.shared ?? []) {
    // A's side from A's own words has no page (url ""): their checked page is the proof then.
    const url = sp.urls.find(u => /^https?:\/\//i.test(u));
    if (sp.personId === dId && url) add(`${nameOf("a")} and ${nameOf(dId)}: both ${PREP[sp.place.type]} ${sp.place.name}`, url);
  }
  const seen = new Set<string>();
  for (const pl of snap.places?.found.a ?? []) {
    const key = `${pl.type}:${pl.name.trim().toLowerCase()}`;
    if (pl.fromProfile || !/^https?:\/\//i.test(pl.url) || seen.has(key)) continue;
    seen.add(key);
    const where = domainOf(pl.url);
    const what = pl.quote.length <= MAX_QUOTE_LABEL ? pl.quote : `${PREP[pl.type]} ${pl.name}`;
    add(`${nameOf("a")}: ${what}${where ? ` (${where})` : ""}`, pl.url);
  }
  const handle = n?.handles[0] ?? snap.people.a?.handles[0];
  const storeUrl = storefrontUrl([...snap.profile.links, ...(n?.bookingUrl ? [n.bookingUrl] : []), ...(n?.offers ?? []).flatMap(o => (o.url ? [o.url] : []))]);
  return {
    name: snap.profile.name,
    ...(handle ? { handle } : {}),
    ...(n?.bookingUrl ? { bookingUrl: n.bookingUrl } : {}),
    ...(storeUrl ? { storeUrl } : {}),
    ...(n?.offers?.length ? { offers: topOffers(n.offers) } : {}),
    ...(n?.audience?.trim() ? { audience: n.audience.trim() } : {}),
    ...(n?.platforms?.length ? { platforms: n.platforms } : {}),
    proof: proof.slice(0, MAX_PROOF),
  };
}

const MAX_QUOTE_LABEL = 80;

/**
 * The org evidence on a company path, as proof: "Nikolai works at Shopify (Paul Neuhart's post)".
 * It passed the org-evidence check before the path was built (rule 1); an import row (A's own
 * LinkedIn export, no url) gives nothing. Whose post comes from the LinkedIn url's slug when it
 * spells the full name of someone in the run, else the page's domain.
 */
export function companyProof(snap: RunSnapshot, p: Path): { label: string; url: string } | undefined {
  const ev = p.kind === "company" ? p.orgEvidence : undefined;
  if (!ev || ev.via === "import" || !/^https?:\/\//i.test(ev.url)) return undefined;
  const b = snap.people[p.nodes[1]], d = snap.people[p.nodes.at(-1)!];
  const org = b?.org?.trim() || d?.org?.trim();
  if (!b || !org) return undefined;
  const first = b.name.trim().split(/\s+/)[0];
  const owner = linkedInOwner(snap, ev.url);
  const where = owner ? `${owner.name}'s ${owner.kind}` : domainOf(ev.url);
  return { label: `${first} works at ${org}${where ? ` (${where})` : ""}`, url: ev.url };
}

// The person a LinkedIn /posts/<slug>_… or /in/<slug> url belongs to: the slug (an id suffix
// aside) is someone's full name joined, first-last or last-first.
function linkedInOwner(snap: RunSnapshot, url: string): { name: string; kind: "post" | "profile" } | undefined {
  let u: URL;
  try { u = new URL(url); } catch { return undefined; }
  if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return undefined;
  const segs = u.pathname.split("/").filter(Boolean);
  const raw = segs[0] === "posts" && segs[1]?.includes("_") ? segs[1].split("_")[0] : segs[0] === "in" ? segs[1] : undefined;
  if (!raw) return undefined;
  const slug = raw.toLowerCase().replace(/-[0-9a-z]*\d[0-9a-z]*$/, "").replace(/[^a-z]/g, "");
  const person = Object.values(snap.people).find(x => {
    const parts = x.name.toLowerCase().normalize("NFKD").replace(/[^a-z\s]/g, "").split(/\s+/).filter(Boolean);
    return parts.length >= 2 && slug.length >= 6 && [parts.join(""), parts[0] + parts.at(-1)!, parts.at(-1)! + parts[0]].includes(slug);
  });
  return person ? { name: person.name, kind: segs[0] === "posts" ? "post" : "profile" } : undefined;
}

// ---- Freezing a card ----

const snapOf = (runId: string): RunSnapshot | undefined => registry.get(runId)?.snap ?? loadSnapshot(runId);

export function freezePayload(snap: RunSnapshot, pathId: string): CardPayload | CardError {
  const p = snap.paths?.find(x => x.id === pathId);
  if (!p) return fail(404, "Path not found");
  const m = snap.messages[pathId] ?? snap.messages[`${pathId}#generic`];
  if (!m) return fail(409, "This path's messages aren't written yet. Open it first, then create the card.");
  const people: Record<string, Person> = {};
  for (const id of p.nodes) {
    const person = snap.people[id] ?? (id === "a" ? { id: "a", name: snap.profile.name, aliases: [], handles: [], urls: [...snap.profile.links] } : undefined);
    if (!person) return fail(500, `Person ${id} on the path is missing from the run`);
    people[id] = person;
  }
  const n = snap.normalized;
  return {
    a: { name: snap.profile.name, about: n?.aboutA ?? snap.profile.about ?? "", ...(n?.bookingUrl ? { bookingUrl: n.bookingUrl } : {}) },
    goal: (n?.goal.intent || snap.goal).trim().replace(/[.!?。]+$/, ""),   // the card writes its own full stop
    people, path: p,
    ...(m.forwardable ? { forwardable: m.forwardable } : {}),
    ...(m.forwardableToD ? { forwardableToD: m.forwardableToD } : {}),
    toD: m.toD,
    talkingPointsWithD: m.talkingPoints.withD,
    ...(m.toB ? { toB: m.toB } : {}),
    creator: creatorOf(snap, p),
  };
}

// The runs a card for this run may live on (D25): the run itself and, for a replay, its source.
const runIdsFor = (snap: RunSnapshot) => [snap.id, ...(snap.sourceRunId ? [snap.sourceRunId] : [])];

function findRow(runIds: string[], pathId: string): CardRow | undefined {
  const marks = runIds.map(() => "?").join(", ");
  return db().prepare(`SELECT * FROM cards WHERE path_id = ? AND run_id IN (${marks}) ORDER BY created_at LIMIT 1`)
    .get(pathId, ...runIds) as CardRow | undefined;
}

// Owner lookup: the card for this path on this run or its source run.
export function findCard(runId: string, pathId: string, base: string): CardLinks | CardError {
  const snap = snapOf(runId);
  if (!snap) return fail(404, "Run not found");
  const row = findRow(runIdsFor(snap), pathId);
  return row ? cardLinks(base, row.id, row.bridge_token) : fail(404, "Card not found");
}

export type CardEdits = { toB?: string; forwardable?: string; toD?: string };

// The owner's edits over the run's text. Blank or missing fields keep the run's version.
export function withEdits(p: CardPayload, e?: CardEdits): CardPayload {
  if (!e) return p;
  const keep = (v?: string) => (v && v.trim() ? v.trim() : undefined);
  return {
    ...p,
    ...(keep(e.toB) ? { toB: keep(e.toB) } : {}),
    ...(keep(e.forwardable) ? { forwardable: keep(e.forwardable) } : {}),
    ...(keep(e.toD) ? { toD: keep(e.toD)! } : {}),
  };
}

// Returns the existing card when there is one (D25). A card made from a replay is stored
// against the source run, so the live run and every replay of it share one card and one vouch.
// With `edits`, a new card freezes the edited text, and an existing one takes it as long as
// nobody has vouched on it or accepted it yet (after that, what B and D saw stays put).
export function createCard(runId: string, pathId: string, base: string, edits?: CardEdits): (CardLinks & { created: boolean }) | CardError {
  const snap = snapOf(runId);
  if (!snap) return fail(404, "Run not found");
  const existing = findRow(runIdsFor(snap), pathId);
  if (existing) {
    if (edits && !existing.accepted_at && !vouchOf(existing.id)) {
      const next = withEdits(JSON.parse(existing.payload) as CardPayload, edits);
      db().prepare("UPDATE cards SET payload = ? WHERE id = ?").run(JSON.stringify(next), existing.id);
    }
    return { ...cardLinks(base, existing.id, existing.bridge_token), created: false };
  }
  const frozen = freezePayload(snap, pathId);
  if (isCardError(frozen)) return frozen;
  const payload = withEdits(frozen, edits);
  const id = newCardId(), token = newBridgeToken();
  db().prepare(`INSERT INTO cards (id, run_id, path_id, bridge_token, rung, payload, created_at, accepted_at)
    VALUES (?, ?, ?, ?, 'confirmed', ?, ?, NULL)`)
    .run(id, snap.sourceRunId ?? snap.id, pathId, token, JSON.stringify(payload), Date.now());
  return { ...cardLinks(base, id, token), created: true };
}

// ---- Reading a card ----

const rowOf = (id: string) => db().prepare("SELECT * FROM cards WHERE id = ?").get(id) as CardRow | undefined;
const vouchOf = (id: string) => db().prepare("SELECT * FROM vouches WHERE card_id = ?").get(id) as VouchRow | undefined;

// Builds the field list explicitly, so neither the token nor (without it) `toB` can leak.
function toPublic(row: CardRow, bridge: boolean): PublicCard {
  const p = JSON.parse(row.payload) as CardPayload;
  const v = vouchOf(row.id);
  return {
    id: row.id, rung: row.rung, createdAt: row.created_at,
    a: p.a, goal: p.goal, people: p.people, path: p.path,
    ...(p.forwardable ? { forwardable: p.forwardable } : {}),
    ...(p.forwardableToD ? { forwardableToD: p.forwardableToD } : {}),
    toD: p.toD, talkingPointsWithD: p.talkingPointsWithD,
    ...(bridge && p.toB ? { toB: p.toB } : {}),
    bridge,
    ...(v ? { vouch: { level: v.level, hasAudio: !!v.audio_path, at: v.created_at } } : {}),
    ...(row.accepted_at ? { acceptedAt: row.accepted_at } : {}),
    ...(p.creator ? { creator: p.creator } : {}),
  };
}

export function getPublicCard(id: string, k?: string | null): PublicCard | undefined {
  const row = rowOf(id);
  return row ? toPublic(row, tokenOk(row.bridge_token, k)) : undefined;
}

// ---- Vouch and accept ----

export const AUDIO_EXT: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/ogg": "ogg" };
export const audioDir = () => path.resolve(getEnv().DATA_DIR, "audio");

// `audio` is already checked for type and size by the route. A new vouch replaces the old one
// (the bridge may change their mind), including its recording.
export function vouch(id: string, k: string, level: VouchLevel, audio?: { bytes: Uint8Array; mime: string }): PublicCard | CardError {
  const row = rowOf(id);
  if (!row) return fail(404, "Card not found");
  if (!tokenOk(row.bridge_token, k)) return fail(403, "This link can't vouch for this card");
  const old = vouchOf(id);
  let audioPath: string | null = null;
  if (audio) {
    mkdirSync(audioDir(), { recursive: true });
    audioPath = path.join(audioDir(), `${id}.${AUDIO_EXT[audio.mime]}`);
    writeFileSync(audioPath, audio.bytes);
  }
  if (old?.audio_path && old.audio_path !== audioPath) rmSync(old.audio_path, { force: true });
  const conn = db();
  conn.transaction(() => {
    conn.prepare(`INSERT INTO vouches (card_id, level, audio_path, mime, created_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(card_id) DO UPDATE SET level = excluded.level, audio_path = excluded.audio_path, mime = excluded.mime, created_at = excluded.created_at`)
      .run(id, level, audioPath, audio?.mime ?? null, Date.now());
    conn.prepare("UPDATE cards SET rung = ? WHERE id = ?").run(rungAfterVouch(row.rung, level), id);
  })();
  const card = toPublic(rowOf(id)!, true);
  textVouch(card, row.run_id, level, old?.level);   // Text StanLead runs only; never throws
  return card;
}

// D pressed Book a call. Accepting twice keeps the first time.
export function accept(id: string): { bookingUrl?: string } | CardError {
  const row = rowOf(id);
  if (!row) return fail(404, "Card not found");
  db().prepare("UPDATE cards SET rung = ?, accepted_at = COALESCE(accepted_at, ?) WHERE id = ?").run(rungAfterAccept(row.rung), Date.now(), id);
  const bookingUrl = (JSON.parse(row.payload) as CardPayload).a.bookingUrl;
  return bookingUrl ? { bookingUrl } : {};
}

export function vouchAudio(id: string): { path: string; mime: string } | undefined {
  const v = vouchOf(id);
  return v?.audio_path && v.mime ? { path: v.audio_path, mime: v.mime } : undefined;
}

// ---- Range requests (Safari won't play audio without them) ----

// One `bytes=` range, clamped to the file. Undefined = serve the whole file (no header, or a
// multi-range we don't support); "unsatisfiable" = 416.
export function parseRange(header: string | null, size: number): { start: number; end: number } | "unsatisfiable" | undefined {
  if (!header) return undefined;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return header.includes(",") ? undefined : "unsatisfiable";
  const [, s, e] = m;
  if (s === "" && e === "") return "unsatisfiable";
  if (s === "") {                                    // suffix: the last N bytes
    const n = Number(e);
    if (n === 0 || size === 0) return "unsatisfiable";
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(s), end = e === "" ? size - 1 : Math.min(Number(e), size - 1);
  if (start >= size || end < start) return "unsatisfiable";
  return { start, end };
}

// ---- The mock "demo" card (ALLOW_MOCK=1), for building the pages without a run ----

export const DEMO_CARD_ID = "demo";
export const DEMO_TOKEN = "demo";

// The fixture card, read-only: `?k=demo` opens its bridge view, and a vouch or accept on it
// only echoes back. Undefined when mocks are off.
export async function demoCard(k?: string | null): Promise<PublicCard | undefined> {
  if (!getEnv().ALLOW_MOCK) return undefined;
  const { toB, ...card } = await loadCard();
  const bridge = k === DEMO_TOKEN;
  return { ...card, ...(bridge && toB ? { toB } : {}), bridge };
}

// Links point at PUBLIC_BASE_URL (the hosted URL phones can reach). When it isn't set, the
// request's own origin, so a dev server on another port still hands out working links.
export const publicBase = (req: Request) => process.env.PUBLIC_BASE_URL?.trim() ? getEnv().PUBLIC_BASE_URL : new URL(req.url).origin;
