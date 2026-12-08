// SQLite connection and the whole schema (dev/docs/07-cache-ops-testing.md § Database).
// Server only: never import this from a client component.
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { getEnv } from "./env";
import { setEventSink } from "./registry";
import type { RunEvent } from "./events";
import type { Profile, RunSnapshot } from "./types";

export const MIGRATIONS = `
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  kind TEXT,
  value TEXT,
  created_at INTEGER,
  expires_at INTEGER
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  run_key TEXT,
  source_run_id TEXT,
  profile TEXT, goal TEXT,
  status TEXT,
  snapshot TEXT,
  created_at INTEGER,
  updated_at INTEGER,
  pinned_label TEXT
);
CREATE INDEX IF NOT EXISTS runs_key ON runs(run_key, status, created_at);

CREATE TABLE IF NOT EXISTS run_events (
  run_id TEXT, seq INTEGER, phase INTEGER, t INTEGER, event TEXT,
  PRIMARY KEY (run_id, seq)
);

CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  run_id TEXT, path_id TEXT,
  bridge_token TEXT,
  rung TEXT,
  payload TEXT,
  created_at INTEGER, accepted_at INTEGER
);
CREATE INDEX IF NOT EXISTS cards_run ON cards(run_id, path_id);

CREATE TABLE IF NOT EXISTS vouches (
  card_id TEXT PRIMARY KEY,
  level TEXT,
  audio_path TEXT, mime TEXT,
  created_at INTEGER
);

CREATE TABLE IF NOT EXISTS conversations (
  handle TEXT PRIMARY KEY,
  state TEXT,
  run_id TEXT,
  profile TEXT,
  goal TEXT,
  picks TEXT,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS conversations_run ON conversations(run_id);

CREATE TABLE IF NOT EXISTS inbound_messages (
  guid TEXT PRIMARY KEY,
  received_at INTEGER
);

CREATE TABLE IF NOT EXISTS known_people (
  owner_key TEXT,
  person_key TEXT,
  name TEXT,
  org TEXT,
  closeness INTEGER,
  note TEXT,
  source TEXT,
  first_seen INTEGER,
  last_seen INTEGER,
  PRIMARY KEY (owner_key, person_key)
);
CREATE INDEX IF NOT EXISTS known_people_seen ON known_people(owner_key, last_seen);

CREATE TABLE IF NOT EXISTS crm_evidence (
  owner_key TEXT,
  person_key TEXT,
  url TEXT,
  quote TEXT,
  via TEXT,
  at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_evidence_key ON crm_evidence(owner_key, person_key, url, quote);

CREATE TABLE IF NOT EXISTS crm_nudges (
  owner_key TEXT,
  person_key TEXT,
  kind TEXT,
  text TEXT,
  url TEXT,
  at INTEGER,
  PRIMARY KEY (owner_key, person_key, url)
);

CREATE TABLE IF NOT EXISTS li_people (
  owner_key TEXT,
  li_url TEXT,
  name TEXT,
  name_key TEXT,
  headline TEXT,
  org TEXT,
  location TEXT,
  degree INTEGER,
  seen_at INTEGER,
  PRIMARY KEY (owner_key, li_url)
);
CREATE INDEX IF NOT EXISTS li_people_name ON li_people(owner_key, name_key);
CREATE INDEX IF NOT EXISTS li_people_degree ON li_people(owner_key, degree, seen_at);

CREATE TABLE IF NOT EXISTS li_links (
  owner_key TEXT,
  a_url TEXT,
  b_url TEXT,
  b_name TEXT,
  via TEXT,
  seen_at INTEGER,
  PRIMARY KEY (owner_key, a_url, b_url)
);
CREATE INDEX IF NOT EXISTS li_links_b ON li_links(owner_key, b_url);

CREATE TABLE IF NOT EXISTS li_jobs (
  owner_key TEXT,
  id TEXT,
  kind TEXT,
  keyword TEXT,
  degree INTEGER,
  target TEXT,
  source TEXT,
  state TEXT,
  pages INTEGER,
  max_pages INTEGER,
  found INTEGER,
  note TEXT,
  created_at INTEGER,
  updated_at INTEGER,
  PRIMARY KEY (owner_key, id)
);
CREATE INDEX IF NOT EXISTS li_jobs_state ON li_jobs(owner_key, state, created_at);

-- D57: a second link that is the same person (her GitHub and her LinkedIn) points at one owner.
-- Flat: an alias always names a canonical key that is not itself an alias.
CREATE TABLE IF NOT EXISTS owner_aliases (
  alias TEXT PRIMARY KEY,
  canonical TEXT,
  created_at INTEGER
);
CREATE INDEX IF NOT EXISTS owner_aliases_canonical ON owner_aliases(canonical);

-- D65: phone login. One live code per phone (hashed with a per-code salt, never stored or logged
-- in clear), and its send window for the per-phone rate limit.
CREATE TABLE IF NOT EXISTS otp_codes (
  phone TEXT PRIMARY KEY,
  code_hash TEXT,
  salt TEXT,
  expires_at INTEGER,
  attempts INTEGER,
  sent_at INTEGER,
  window_start INTEGER,
  sends INTEGER
);

-- D65: a signed-in browser. Only the token's SHA-256 is kept; the cookie holds the token.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  owner_key TEXT,
  phone TEXT,
  created_at INTEGER,
  last_seen INTEGER
);
CREATE INDEX IF NOT EXISTS sessions_phone ON sessions(phone);

-- D65: a phone that has proved itself once. Its number is then no longer accepted as a typed
-- owner claim from the web; only its session reads its network.
CREATE TABLE IF NOT EXISTS verified_phones (
  phone TEXT PRIMARY KEY,
  verified_at INTEGER
);

-- D67: the phone is the identity. Her name, as she gave it in "Add your links"; her links are the
-- web: keys aliased to her phone (owner_aliases).
CREATE TABLE IF NOT EXISTS owner_profiles (
  owner_key TEXT PRIMARY KEY,
  name TEXT,
  updated_at INTEGER
);

-- D64: numbers that texted STOP (or Pingram reported unsubscribed). StanLead never texts them.
CREATE TABLE IF NOT EXISTS sms_optouts (
  handle TEXT PRIMARY KEY,
  opted_out_at INTEGER
);

-- D66: texting StanLead is the chat agent (D55). Each number's recent turns, so the next text
-- has the conversation so far.
CREATE TABLE IF NOT EXISTS sms_chats (
  handle TEXT PRIMARY KEY,
  history TEXT,
  updated_at INTEGER
);
`;

// Personal CRM columns on known_people (D51). ALTER TABLE, not the CREATE above, so a database
// already on the Railway volume gains them in place; each is nullable, so old rows read as before.
export const KNOWN_PEOPLE_COLUMNS: [string, string][] = [
  ["headline", "TEXT"], ["urls", "TEXT"], ["handles", "TEXT"], ["tags", "TEXT"],
  ["want_to_meet", "INTEGER"], ["last_contact", "INTEGER"],
  // Smart Scout (D53): a person the agent found publicly connected to one of hers, not yet confirmed.
  ["suggested", "INTEGER"],
  // D62: their LinkedIn photo url, as her browser read it (never fetched by the server).
  ["photo_url", "TEXT"],
];

// Columns added to li_people after D56, the same way.
export const LI_PEOPLE_COLUMNS: [string, string][] = [["photo_url", "TEXT"]];

export function migrate(conn: Database.Database): void {
  conn.exec(MIGRATIONS);
  const have = new Set((conn.prepare("PRAGMA table_info(known_people)").all() as { name: string }[]).map(c => c.name));
  for (const [col, type] of KNOWN_PEOPLE_COLUMNS) {
    if (!have.has(col)) conn.exec(`ALTER TABLE known_people ADD COLUMN ${col} ${type}`);
  }
  const liHave = new Set((conn.prepare("PRAGMA table_info(li_people)").all() as { name: string }[]).map(c => c.name));
  for (const [col, type] of LI_PEOPLE_COLUMNS) {
    if (!liHave.has(col)) conn.exec(`ALTER TABLE li_people ADD COLUMN ${col} ${type}`);
  }
  // D54: a run's owner, read from its snapshot, indexed so "my last runs" needs no JSON scan.
  const runCols = new Set((conn.prepare("PRAGMA table_xinfo(runs)").all() as { name: string }[]).map(c => c.name));
  if (!runCols.has("owner_key")) conn.exec("ALTER TABLE runs ADD COLUMN owner_key TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.ownerKey')) VIRTUAL");
  conn.exec("CREATE INDEX IF NOT EXISTS runs_owner ON runs(owner_key, created_at)");
}

// What migrate() sets up. The connection is kept on globalThis across Next dev hot reloads, so a
// column added while `next dev` was running was never created on the open database, and every
// write naming it threw (D54: "suggested" broke every LinkedIn page browser Scout sent). A
// connection opened under an older schema is migrated again on its next use.
const SCHEMA = JSON.stringify([MIGRATIONS, KNOWN_PEOPLE_COLUMNS, LI_PEOPLE_COLUMNS, "runs.owner_key"]);

export const TABLES = ["kv", "runs", "run_events", "cards", "vouches", "conversations", "inbound_messages", "known_people", "crm_evidence", "crm_nudges", "li_people", "li_links", "li_jobs", "owner_aliases", "sms_optouts", "sms_chats", "otp_codes", "sessions", "verified_phones", "owner_profiles"] as const;

// Next dev hot reload re-evaluates modules; keeping the connection on globalThis avoids
// opening a new one (and re-running migrations) on every edit.
// The schema's fingerprint rides along: when an edit adds a table or column, the kept connection is
// migrated again instead of erroring on the new column until a restart (live, Dec 6: Smart Scout).
const g = globalThis as { __bridgeDb?: Database.Database; __bridgeSchema?: string };

export function db(): Database.Database {
  if (g.__bridgeDb) {
    if (g.__bridgeSchema !== SCHEMA) { migrate(g.__bridgeDb); g.__bridgeSchema = SCHEMA; }
    return g.__bridgeDb;
  }
  const path = getEnv().CACHE_PATH;
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const conn = new Database(path);
  conn.pragma("journal_mode = WAL");   // the server writes while scripts read
  migrate(conn);
  g.__bridgeDb = conn;
  g.__bridgeSchema = SCHEMA;
  return conn;
}

export function dbOk(): boolean {
  try {
    return db().prepare("SELECT 1 AS ok").get() !== undefined;
  } catch {
    return false;
  }
}

// ---- Runs ----

export function saveSnapshot(s: RunSnapshot): void {
  const now = Date.now();
  db().prepare(`
    INSERT INTO runs (id, run_key, source_run_id, profile, goal, status, snapshot, created_at, updated_at)
    VALUES (@id, @runKey, @sourceRunId, @profile, @goal, @status, @snapshot, @createdAt, @now)
    ON CONFLICT(id) DO UPDATE SET
      status = excluded.status, snapshot = excluded.snapshot, updated_at = excluded.updated_at
  `).run({
    id: s.id, runKey: s.runKey, sourceRunId: s.sourceRunId ?? null,
    profile: JSON.stringify(s.profile), goal: s.goal, status: s.status,
    snapshot: JSON.stringify(s), createdAt: s.createdAt, now,
  });
}

export function loadSnapshot(id: string): RunSnapshot | undefined {
  const row = db().prepare("SELECT snapshot FROM runs WHERE id = ?").get(id) as { snapshot: string } | undefined;
  return row ? (JSON.parse(row.snapshot) as RunSnapshot) : undefined;
}

export function insertEvent(runId: string, phase: 1 | 2, ev: RunEvent): void {
  db().prepare("INSERT OR REPLACE INTO run_events (run_id, seq, phase, t, event) VALUES (?, ?, ?, ?, ?)")
    .run(runId, ev.seq, phase, ev.t, JSON.stringify(ev));
}

export function events(runId: string, phase?: 1 | 2): RunEvent[] {
  const rows = (phase === undefined
    ? db().prepare("SELECT event FROM run_events WHERE run_id = ? ORDER BY seq").all(runId)
    : db().prepare("SELECT event FROM run_events WHERE run_id = ? AND phase = ? ORDER BY seq").all(runId, phase)
  ) as { event: string }[];
  return rows.map(r => JSON.parse(r.event) as RunEvent);
}

// The newest completed live run for this key, a pinned one first (07 § Replay). Replays are
// skipped: replaying a replay would compress its timing twice.
export function findLatestCompleted(runKey: string): { id: string; pinned: boolean } | undefined {
  const row = db().prepare(`
    SELECT id, pinned_label FROM runs WHERE run_key = ? AND status = 'completed' AND source_run_id IS NULL
    ORDER BY (pinned_label IS NOT NULL) DESC, created_at DESC LIMIT 1
  `).get(runKey) as { id: string; pinned_label: string | null } | undefined;
  return row ? { id: row.id, pinned: row.pinned_label !== null } : undefined;
}

/**
 * This owner's newest runs (D54), newest first: the snapshots of runs whose ownerKey is theirs,
 * or one of their linked identities' (D57: a run started before she linked them keeps its key).
 */
export function listRunsByOwner(ownerKey: string, limit: number): RunSnapshot[] {
  const rows = db().prepare(`SELECT snapshot FROM runs WHERE owner_key IN (SELECT ? UNION SELECT alias FROM owner_aliases WHERE canonical = ?)
    ORDER BY created_at DESC LIMIT ?`).all(ownerKey, ownerKey, limit) as { snapshot: string }[];
  return rows.map(r => JSON.parse(r.snapshot) as RunSnapshot);
}

/** The Path Cards made from these runs (a replay's card is stored on its source run, D25). */
export function cardsForRuns(runIds: string[]): { id: string; runId: string; pathId: string; rung: string; createdAt: number }[] {
  if (!runIds.length) return [];
  const rows = db().prepare(`SELECT id, run_id, path_id, rung, created_at FROM cards WHERE run_id IN (${runIds.map(() => "?").join(",")}) ORDER BY created_at DESC`)
    .all(...runIds) as { id: string; run_id: string; path_id: string; rung: string; created_at: number }[];
  return rows.map(r => ({ id: r.id, runId: r.run_id, pathId: r.path_id, rung: r.rung, createdAt: r.created_at }));
}

// A label names one run: pinning moves it off any run that had it before.
export function pinRun(id: string, label: string): void {
  const conn = db();
  conn.transaction(() => {
    conn.prepare("UPDATE runs SET pinned_label = NULL WHERE pinned_label = ?").run(label);
    conn.prepare("UPDATE runs SET pinned_label = ? WHERE id = ?").run(label, id);
  })();
}

export function findPinned(label: string): RunSnapshot | undefined {
  const row = db().prepare("SELECT snapshot FROM runs WHERE pinned_label = ? ORDER BY updated_at DESC LIMIT 1")
    .get(label) as { snapshot: string } | undefined;
  return row ? (JSON.parse(row.snapshot) as RunSnapshot) : undefined;
}

// ---- Text StanLead conversations (#58): one row per sender handle ----

export type ConvState = "new" | "profile" | "researching" | "numbers" | "done";
export type Conversation = {
  handle: string; state: ConvState; runId?: string;
  profile?: Profile; goal?: string;
  picks?: string[];          // the person ids behind the numbers we texted, in order
  updatedAt: number;
};

type ConvRow = { handle: string; state: ConvState; run_id: string | null; profile: string | null; goal: string | null; picks: string | null; updated_at: number };

export function loadConversation(handle: string): Conversation | undefined {
  const r = db().prepare("SELECT * FROM conversations WHERE handle = ?").get(handle) as ConvRow | undefined;
  if (!r) return undefined;
  return {
    handle: r.handle, state: r.state, updatedAt: r.updated_at,
    ...(r.run_id ? { runId: r.run_id } : {}),
    ...(r.profile ? { profile: JSON.parse(r.profile) as Profile } : {}),
    ...(r.goal ? { goal: r.goal } : {}),
    ...(r.picks ? { picks: JSON.parse(r.picks) as string[] } : {}),
  };
}

export function saveConversation(c: Conversation): void {
  db().prepare(`
    INSERT INTO conversations (handle, state, run_id, profile, goal, picks, updated_at)
    VALUES (@handle, @state, @runId, @profile, @goal, @picks, @updatedAt)
    ON CONFLICT(handle) DO UPDATE SET state = excluded.state, run_id = excluded.run_id,
      profile = excluded.profile, goal = excluded.goal, picks = excluded.picks, updated_at = excluded.updated_at
  `).run({
    handle: c.handle, state: c.state, runId: c.runId ?? null,
    profile: c.profile ? JSON.stringify(c.profile) : null, goal: c.goal ?? null,
    picks: c.picks ? JSON.stringify(c.picks) : null, updatedAt: c.updatedAt,
  });
}

// The handles whose conversation's run owns a card stored against `runId`: the run itself, its
// source when it is a replay, and any replay of either (a card is shared by them all, D25).
export function handlesForRun(runId: string): string[] {
  const rows = db().prepare(`
    WITH k(id) AS (SELECT ? UNION SELECT source_run_id FROM runs WHERE id = ? AND source_run_id IS NOT NULL)
    SELECT DISTINCT c.handle FROM conversations c LEFT JOIN runs r ON r.id = c.run_id
    WHERE c.run_id IN (SELECT id FROM k) OR r.source_run_id IN (SELECT id FROM k)
    ORDER BY c.handle
  `).all(runId, runId) as { handle: string }[];
  return rows.map(r => r.handle);
}

// ---- Inbound webhook dedupe (#59): BlueBubbles can deliver the same message twice ----

// True the first time a message guid is seen, false on a repeat.
export function markInbound(guid: string): boolean {
  return db().prepare("INSERT OR IGNORE INTO inbound_messages (guid, received_at) VALUES (?, ?)").run(guid, Date.now()).changes === 1;
}

// D64: SMS opt-outs (STOP). Keyed by the E.164 number.
export function setSmsOptOut(handle: string, out: boolean, now = Date.now()): boolean {
  if (out) return db().prepare("INSERT OR IGNORE INTO sms_optouts (handle, opted_out_at) VALUES (?, ?)").run(handle, now).changes === 1;
  return db().prepare("DELETE FROM sms_optouts WHERE handle = ?").run(handle).changes === 1;
}

export const isSmsOptedOut = (handle: string): boolean =>
  !!db().prepare("SELECT 1 FROM sms_optouts WHERE handle = ?").get(handle);

// D66: a texter's chat history with the agent, oldest first.
export type SmsTurn = { role: "user" | "assistant"; text: string };

export function loadSmsChat(handle: string): SmsTurn[] {
  const r = db().prepare("SELECT history FROM sms_chats WHERE handle = ?").get(handle) as { history: string | null } | undefined;
  if (!r?.history) return [];
  try { return JSON.parse(r.history) as SmsTurn[]; } catch { return []; }
}

export function saveSmsChat(handle: string, history: SmsTurn[], now = Date.now()): void {
  db().prepare(`
    INSERT INTO sms_chats (handle, history, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(handle) DO UPDATE SET history = excluded.history, updated_at = excluded.updated_at
  `).run(handle, JSON.stringify(history), now);
}

// ---- Network memory (D40): who each owner told StanLead they know ----

export type KnownRow = {
  ownerKey: string; personKey: string; name: string; org?: string;
  closeness: 1 | 2 | 3; note?: string; source: "tap" | "text" | "import" | "save" | "scout" | "smart" | "linkedin";
  firstSeen: number; lastSeen: number;
  // Personal CRM (D51), all optional: identity for URL/handle matching, her labels, a saved target.
  headline?: string; urls?: string[]; handles?: string[]; tags?: string[]; wantToMeet?: boolean; lastContact?: number;
  // Smart Scout (D53): found by the agent (a lead or a public connection) and not yet saved by her.
  suggested?: boolean;
  // D62: their LinkedIn photo url (her browser loads it; the server never does).
  photoUrl?: string;
};

// A CRM row may have no closeness: someone she wants to meet but doesn't know (D51). listKnown
// never returns those, so a saved target never glows as "you know them" (rule 2).
export type CrmRow = Omit<KnownRow, "closeness"> & { closeness?: 1 | 2 | 3 };

type KnownDbRow = {
  owner_key: string; person_key: string; name: string; org: string | null; closeness: 1 | 2 | 3 | null; note: string | null;
  source: KnownRow["source"]; first_seen: number; last_seen: number;
  headline: string | null; urls: string | null; handles: string | null; tags: string | null; want_to_meet: number | null; last_contact: number | null; suggested: number | null; photo_url: string | null;
};

const jsonList = (s: string | null): string[] | undefined => {
  if (!s) return undefined;
  try { const v = JSON.parse(s) as unknown; return Array.isArray(v) && v.length ? v.filter((x): x is string => typeof x === "string") : undefined; } catch { return undefined; }
};
const listCol = (xs?: string[]) => (xs?.length ? JSON.stringify(xs) : null);

const toParams = (r: CrmRow) => ({
  ...r, org: r.org ?? null, note: r.note ?? null, closeness: r.closeness ?? null, headline: r.headline ?? null,
  urls: listCol(r.urls), handles: listCol(r.handles), tags: listCol(r.tags),
  wantToMeet: r.wantToMeet === undefined ? null : r.wantToMeet ? 1 : 0, lastContact: r.lastContact ?? null,
  suggested: r.suggested ? 1 : null, photoUrl: r.photoUrl ?? null,
});

const fromDb = (r: KnownDbRow): CrmRow => {
  const urls = jsonList(r.urls), handles = jsonList(r.handles), tags = jsonList(r.tags);
  return {
    ownerKey: r.owner_key, personKey: r.person_key, name: r.name, source: r.source, firstSeen: r.first_seen, lastSeen: r.last_seen,
    ...(r.closeness ? { closeness: r.closeness } : {}), ...(r.org ? { org: r.org } : {}), ...(r.note ? { note: r.note } : {}),
    ...(r.headline ? { headline: r.headline } : {}), ...(urls ? { urls } : {}), ...(handles ? { handles } : {}), ...(tags ? { tags } : {}),
    ...(r.want_to_meet ? { wantToMeet: true } : {}), ...(r.last_contact ? { lastContact: r.last_contact } : {}),
    ...(r.suggested ? { suggested: true } : {}), ...(r.photo_url ? { photoUrl: r.photo_url } : {}),
  };
};

const INSERT_KNOWN = `INSERT INTO known_people (owner_key, person_key, name, org, closeness, note, source, first_seen, last_seen,
    headline, urls, handles, tags, want_to_meet, last_contact, suggested, photo_url)
  VALUES (@ownerKey, @personKey, @name, @org, @closeness, @note, @source, @firstSeen, @lastSeen,
    @headline, @urls, @handles, @tags, @wantToMeet, @lastContact, @suggested, @photoUrl)`;

// Rows from her own LinkedIn connections (D54) have their own, larger cap (trimLinkedIn), so a
// 500-connection sync never pushes out the people she saved or tapped.
const TRIM_KNOWN = `DELETE FROM known_people WHERE owner_key = ? AND COALESCE(source, '') != 'linkedin' AND person_key NOT IN
  (SELECT person_key FROM known_people WHERE owner_key = ? AND COALESCE(source, '') != 'linkedin' ORDER BY last_seen DESC, person_key LIMIT ?)`;
const TRIM_LINKEDIN = `DELETE FROM known_people WHERE owner_key = ? AND source = 'linkedin' AND person_key NOT IN
  (SELECT person_key FROM known_people WHERE owner_key = ? AND source = 'linkedin' ORDER BY last_seen DESC, person_key LIMIT ?)`;

// refresh: an existing row takes the new closeness, note and last_seen (first_seen is kept);
// otherwise only new rows are added. Then the owner's oldest rows past `cap` are dropped.
// The CRM columns are written on insert only: a tap never clears what a save recorded.
export function upsertKnown(rows: KnownRow[], opts: { refresh: boolean; cap: number }): void {
  if (!rows.length) return;
  const conn = db();
  const insert = conn.prepare(`${INSERT_KNOWN}
    ON CONFLICT(owner_key, person_key) DO ${opts.refresh ? `UPDATE SET name = excluded.name, closeness = excluded.closeness,
      note = COALESCE(excluded.note, note), source = CASE WHEN source = 'linkedin' THEN source ELSE excluded.source END, last_seen = excluded.last_seen, suggested = NULL` : "NOTHING"}
  `);
  const trim = conn.prepare(TRIM_KNOWN);
  conn.transaction(() => {
    for (const r of rows) insert.run(toParams(r));
    for (const owner of new Set(rows.map(r => r.ownerKey))) trim.run(owner, owner, opts.cap);
  })();
}

/** Writes CRM rows whole (lib/crm.ts has already merged them); first_seen keeps the earliest. Then trims to `cap`. */
export function putCrmRows(rows: CrmRow[], cap: number): void {
  if (!rows.length) return;
  const conn = db();
  const put = conn.prepare(`${INSERT_KNOWN}
    ON CONFLICT(owner_key, person_key) DO UPDATE SET name = excluded.name, org = excluded.org, closeness = excluded.closeness,
      note = excluded.note, source = excluded.source, first_seen = MIN(first_seen, excluded.first_seen), last_seen = excluded.last_seen,
      headline = excluded.headline, urls = excluded.urls, handles = excluded.handles, tags = excluded.tags,
      want_to_meet = excluded.want_to_meet, last_contact = excluded.last_contact, suggested = excluded.suggested,
      photo_url = COALESCE(excluded.photo_url, photo_url)`);
  const trim = conn.prepare(TRIM_KNOWN);
  conn.transaction(() => {
    for (const r of rows) put.run(toParams(r));
    for (const owner of new Set(rows.map(r => r.ownerKey))) trim.run(owner, owner, cap);
  })();
}

/** Drops the owner's oldest LinkedIn-connection rows past `cap` (D54). */
export function trimLinkedIn(ownerKey: string, cap: number): void {
  db().prepare(TRIM_LINKEDIN).run(ownerKey, ownerKey, cap);
}

/** The people this owner said they know (a closeness), newest first: what runs read (D40). */
export function listKnown(ownerKey: string): KnownRow[] {
  const rows = db().prepare("SELECT * FROM known_people WHERE owner_key = ? AND closeness IS NOT NULL ORDER BY last_seen DESC, person_key")
    .all(ownerKey) as KnownDbRow[];
  return rows.map(r => fromDb(r) as KnownRow);
}

/** Every CRM row for this owner, saved targets too, newest first. */
export function listCrmRows(ownerKey: string): CrmRow[] {
  const rows = db().prepare("SELECT * FROM known_people WHERE owner_key = ? ORDER BY last_seen DESC, person_key").all(ownerKey) as KnownDbRow[];
  return rows.map(fromDb);
}

// One person, or everyone this owner told StanLead about. Returns the rows deleted.
export function deleteKnown(ownerKey: string, personKey?: string): number {
  return (personKey === undefined
    ? db().prepare("DELETE FROM known_people WHERE owner_key = ?").run(ownerKey)
    : db().prepare("DELETE FROM known_people WHERE owner_key = ? AND person_key = ?").run(ownerKey, personKey)).changes;
}

// ---- Personal CRM (D51): receipts and nudges per remembered person ----

export type EvidenceVia = "save" | "scout" | "run" | "smart" | "smart-search" | "linkedin";
export type EvidenceRow = { ownerKey: string; personKey: string; url: string; quote: string; via: EvidenceVia; at: number };
export type NudgeKind = "job_change" | "new_post";
export type NudgeRow = { ownerKey: string; personKey: string; kind: NudgeKind; text: string; url: string; at: number };

/** Adds receipts; the same (person, url, quote) is kept once. Returns how many were new. */
export function addEvidence(rows: EvidenceRow[]): number {
  const ins = db().prepare("INSERT OR IGNORE INTO crm_evidence (owner_key, person_key, url, quote, via, at) VALUES (@ownerKey, @personKey, @url, @quote, @via, @at)");
  let n = 0;
  db().transaction(() => { for (const r of rows) n += ins.run(r).changes; })();
  return n;
}

export function listEvidence(ownerKey: string): EvidenceRow[] {
  const rows = db().prepare("SELECT * FROM crm_evidence WHERE owner_key = ? ORDER BY at DESC, url").all(ownerKey) as
    { owner_key: string; person_key: string; url: string; quote: string; via: EvidenceVia; at: number }[];
  return rows.map(r => ({ ownerKey: r.owner_key, personKey: r.person_key, url: r.url, quote: r.quote, via: r.via, at: r.at }));
}

/** One nudge per (person, url): true when this one is new. */
export function addNudge(n: NudgeRow): boolean {
  return db().prepare("INSERT OR IGNORE INTO crm_nudges (owner_key, person_key, kind, text, url, at) VALUES (@ownerKey, @personKey, @kind, @text, @url, @at)")
    .run(n).changes === 1;
}

export function listNudges(ownerKey: string): NudgeRow[] {
  const rows = db().prepare("SELECT * FROM crm_nudges WHERE owner_key = ? ORDER BY at DESC, url").all(ownerKey) as
    { owner_key: string; person_key: string; kind: NudgeKind; text: string; url: string; at: number }[];
  return rows.map(r => ({ ownerKey: r.owner_key, personKey: r.person_key, kind: r.kind, text: r.text, url: r.url, at: r.at }));
}

/** A person's receipts and nudges, or all of an owner's. */
export function deleteCrmExtras(ownerKey: string, personKey?: string): void {
  for (const t of ["crm_evidence", "crm_nudges"]) {
    if (personKey === undefined) db().prepare(`DELETE FROM ${t} WHERE owner_key = ?`).run(ownerKey);
    else db().prepare(`DELETE FROM ${t} WHERE owner_key = ? AND person_key = ?`).run(ownerKey, personKey);
  }
}

// ---- Her LinkedIn graph (D56): who LinkedIn showed her, and how they connect ----

/** A person LinkedIn showed her: degree 1 (her connection), 2 (a connection of one of hers) or 3 (3rd+). */
export type LiPersonRow = { ownerKey: string; url: string; name: string; nameKey: string; headline?: string; org?: string; location?: string; degree: 1 | 2 | 3; seenAt: number; photoUrl?: string };
/** a is connected to b. "shared": LinkedIn named b (her 1st-degree) among a's mutual connections; b may be `name:{normName}` until her sync has b's url. */
export type LiLinkRow = { ownerKey: string; a: string; b: string; via: "connection" | "shared"; seenAt: number; /** LinkedIn's display name for b, as the card showed it */ bName?: string };
export type LiJobKind = "sync_connections" | "index";
export type LiJobState = "pending" | "claimed" | "running" | "done" | "failed";
export type LiJobRow = {
  ownerKey: string; id: string; kind: LiJobKind; keyword?: string; degree?: 2 | 3; target?: string; source: string; state: LiJobState;
  pages: number; maxPages: number; found: number; note?: string; createdAt: number; updatedAt: number;
};

type LiPersonDb = { owner_key: string; li_url: string; name: string; name_key: string; headline: string | null; org: string | null; location: string | null; degree: 1 | 2 | 3; seen_at: number; photo_url?: string | null };
const liPersonFrom = (r: LiPersonDb): LiPersonRow => ({
  ownerKey: r.owner_key, url: r.li_url, name: r.name, nameKey: r.name_key, degree: r.degree, seenAt: r.seen_at,
  ...(r.headline ? { headline: r.headline } : {}), ...(r.org ? { org: r.org } : {}), ...(r.location ? { location: r.location } : {}),
  ...(r.photo_url ? { photoUrl: r.photo_url } : {}),
});

/**
 * Upserts people. The closest degree seen wins (a 2nd-degree search never demotes her connection);
 * a missing headline, org or location keeps the old one. Then trims her 2nd/3rd-degree rows past `cap`
 * (oldest seen first); her own connections are capped by the sync, not here.
 */
export function putLiPeople(rows: LiPersonRow[], cap: number): void {
  if (!rows.length) return;
  const conn = db();
  const put = conn.prepare(`INSERT INTO li_people (owner_key, li_url, name, name_key, headline, org, location, degree, seen_at, photo_url)
    VALUES (@ownerKey, @url, @name, @nameKey, @headline, @org, @location, @degree, @seenAt, @photoUrl)
    ON CONFLICT(owner_key, li_url) DO UPDATE SET name = excluded.name, name_key = excluded.name_key,
      headline = COALESCE(excluded.headline, headline), org = COALESCE(excluded.org, org), location = COALESCE(excluded.location, location),
      photo_url = COALESCE(excluded.photo_url, photo_url),
      degree = MIN(degree, excluded.degree), seen_at = MAX(seen_at, excluded.seen_at)`);
  const trim = conn.prepare(`DELETE FROM li_people WHERE owner_key = ? AND degree > 1 AND li_url NOT IN
    (SELECT li_url FROM li_people WHERE owner_key = ? AND degree > 1 ORDER BY seen_at DESC, li_url LIMIT ?)`);
  conn.transaction(() => {
    for (const r of rows) put.run({ ...r, headline: r.headline ?? null, org: r.org ?? null, location: r.location ?? null, photoUrl: r.photoUrl ?? null });
    for (const owner of new Set(rows.map(r => r.ownerKey))) trim.run(owner, owner, cap);
  })();
}

/** Upserts links (seen_at refreshed). Returns how many were new. */
export function putLiLinks(rows: LiLinkRow[]): number {
  const conn = db();
  const put = conn.prepare(`INSERT INTO li_links (owner_key, a_url, b_url, b_name, via, seen_at) VALUES (@ownerKey, @a, @b, @bName, @via, @seenAt)
    ON CONFLICT(owner_key, a_url, b_url) DO UPDATE SET seen_at = MAX(seen_at, excluded.seen_at), b_name = COALESCE(excluded.b_name, b_name)`);
  const has = conn.prepare("SELECT 1 FROM li_links WHERE owner_key = ? AND a_url = ? AND b_url = ?");
  let n = 0;
  conn.transaction(() => { for (const r of rows) { if (!has.get(r.ownerKey, r.a, r.b)) n++; put.run({ ...r, bName: r.bName ?? null }); } })();
  return n;
}

export function liPeopleByUrls(ownerKey: string, urls: string[]): LiPersonRow[] {
  if (!urls.length) return [];
  const rows = db().prepare(`SELECT * FROM li_people WHERE owner_key = ? AND li_url IN (${urls.map(() => "?").join(",")})`).all(ownerKey, ...urls) as LiPersonDb[];
  return rows.map(liPersonFrom);
}

export function liPeopleByName(ownerKey: string, nameKey: string): LiPersonRow[] {
  const rows = db().prepare("SELECT * FROM li_people WHERE owner_key = ? AND name_key = ? ORDER BY degree, seen_at DESC").all(ownerKey, nameKey) as LiPersonDb[];
  return rows.map(liPersonFrom);
}

/** Her people whose name, org or headline contains every word (lowercase), closest degree first. */
export function searchLiPeople(ownerKey: string, words: string[], limit: number): LiPersonRow[] {
  const where = words.map(() => "(name_key || ' ' || LOWER(COALESCE(org, '')) || ' ' || LOWER(COALESCE(headline, ''))) LIKE ?").join(" AND ");
  const rows = db().prepare(`SELECT * FROM li_people WHERE owner_key = ?${where ? ` AND ${where}` : ""} ORDER BY degree, seen_at DESC, li_url LIMIT ?`)
    .all(ownerKey, ...words.map(w => `%${w.replace(/[%_]/g, "")}%`), limit) as LiPersonDb[];
  return rows.map(liPersonFrom);
}

/** The links from these people (a side), every via. */
export function liLinksFrom(ownerKey: string, urls: string[]): LiLinkRow[] {
  if (!urls.length) return [];
  const rows = db().prepare(`SELECT * FROM li_links WHERE owner_key = ? AND a_url IN (${urls.map(() => "?").join(",")}) ORDER BY seen_at DESC, b_url`).all(ownerKey, ...urls) as
    { owner_key: string; a_url: string; b_url: string; b_name: string | null; via: LiLinkRow["via"]; seen_at: number }[];
  return rows.map(r => ({ ownerKey: r.owner_key, a: r.a_url, b: r.b_url, via: r.via, seenAt: r.seen_at, ...(r.b_name ? { bName: r.b_name } : {}) }));
}

export function liCounts(ownerKey: string): { byDegree: Record<1 | 2 | 3, number>; links: number; lastSync?: number; lastIndex?: number } {
  const rows = db().prepare("SELECT degree, COUNT(*) AS n, MAX(seen_at) AS last FROM li_people WHERE owner_key = ? GROUP BY degree").all(ownerKey) as { degree: 1 | 2 | 3; n: number; last: number }[];
  const byDegree = { 1: 0, 2: 0, 3: 0 } as Record<1 | 2 | 3, number>;
  for (const r of rows) byDegree[r.degree] = r.n;
  const links = (db().prepare("SELECT COUNT(*) AS n FROM li_links WHERE owner_key = ?").get(ownerKey) as { n: number }).n;
  const last = (d: number[]) => (db().prepare(`SELECT MAX(seen_at) AS t FROM li_people WHERE owner_key = ? AND degree IN (${d.join(",")})`).get(ownerKey) as { t: number | null }).t ?? undefined;
  const lastSync = last([1]), lastIndex = last([2, 3]);
  return { byDegree, links, ...(lastSync ? { lastSync } : {}), ...(lastIndex ? { lastIndex } : {}) };
}

export function deleteLiGraph(ownerKey: string): void {
  for (const t of ["li_people", "li_links", "li_jobs"]) db().prepare(`DELETE FROM ${t} WHERE owner_key = ?`).run(ownerKey);
}

type LiJobDb = { owner_key: string; id: string; kind: LiJobKind; keyword: string | null; degree: 2 | 3 | null; target: string | null; source: string; state: LiJobState;
  pages: number; max_pages: number; found: number; note: string | null; created_at: number; updated_at: number };
const liJobFrom = (r: LiJobDb): LiJobRow => ({
  ownerKey: r.owner_key, id: r.id, kind: r.kind, source: r.source, state: r.state, pages: r.pages, maxPages: r.max_pages, found: r.found,
  createdAt: r.created_at, updatedAt: r.updated_at,
  ...(r.keyword ? { keyword: r.keyword } : {}), ...(r.degree ? { degree: r.degree } : {}), ...(r.target ? { target: r.target } : {}), ...(r.note ? { note: r.note } : {}),
});

export function insertLiJob(j: LiJobRow): void {
  db().prepare(`INSERT INTO li_jobs (owner_key, id, kind, keyword, degree, target, source, state, pages, max_pages, found, note, created_at, updated_at)
    VALUES (@ownerKey, @id, @kind, @keyword, @degree, @target, @source, @state, @pages, @maxPages, @found, @note, @createdAt, @updatedAt)`)
    .run({ ...j, keyword: j.keyword ?? null, degree: j.degree ?? null, target: j.target ?? null, note: j.note ?? null });
}

/** Her jobs, oldest first; `states` narrows them, `since` drops older ones. */
export function listLiJobs(ownerKey: string, opts: { states?: LiJobState[]; since?: number; limit?: number } = {}): LiJobRow[] {
  const st = opts.states ?? [];
  const rows = db().prepare(`SELECT * FROM li_jobs WHERE owner_key = ?${st.length ? ` AND state IN (${st.map(() => "?").join(",")})` : ""} AND created_at >= ?
    ORDER BY created_at, id LIMIT ?`).all(ownerKey, ...st, opts.since ?? 0, opts.limit ?? 200) as LiJobDb[];
  return rows.map(liJobFrom);
}

export function getLiJob(ownerKey: string, id: string): LiJobRow | undefined {
  const r = db().prepare("SELECT * FROM li_jobs WHERE owner_key = ? AND id = ?").get(ownerKey, id) as LiJobDb | undefined;
  return r ? liJobFrom(r) : undefined;
}

/** Changes a job's state and progress; false when it isn't hers. */
export function updateLiJob(ownerKey: string, id: string, patch: { state?: LiJobState; pages?: number; found?: number; note?: string }, now = Date.now()): boolean {
  return db().prepare(`UPDATE li_jobs SET state = COALESCE(@state, state), pages = COALESCE(@pages, pages), found = COALESCE(@found, found),
    note = COALESCE(@note, note), updated_at = @now WHERE owner_key = @ownerKey AND id = @id`)
    .run({ ownerKey, id, now, state: patch.state ?? null, pages: patch.pages ?? null, found: patch.found ?? null, note: patch.note ?? null }).changes === 1;
}

/** Claims up to `limit` of her pending jobs, oldest first: they become "claimed" and are returned. */
export function claimLiJobs(ownerKey: string, limit: number, now = Date.now()): LiJobRow[] {
  const conn = db();
  return conn.transaction(() => {
    const rows = conn.prepare("SELECT * FROM li_jobs WHERE owner_key = ? AND state = 'pending' ORDER BY created_at, id LIMIT ?").all(ownerKey, limit) as LiJobDb[];
    const upd = conn.prepare("UPDATE li_jobs SET state = 'claimed', updated_at = ? WHERE owner_key = ? AND id = ?");
    for (const r of rows) upd.run(now, ownerKey, r.id);
    return rows.map(r => ({ ...liJobFrom(r), state: "claimed" as const, updatedAt: now }));
  })();
}

/** Claimed or running jobs untouched since `before` go back to pending (the browser closed mid-job). */
export function requeueStaleLiJobs(ownerKey: string, before: number, now = Date.now()): number {
  return db().prepare("UPDATE li_jobs SET state = 'pending', updated_at = ? WHERE owner_key = ? AND state IN ('claimed', 'running') AND updated_at < ?").run(now, ownerKey, before).changes;
}

// ---- Owner aliases (D57): one person, several links, one network ----

/** The owner key this key stands for: its canonical key when it is a linked identity, else itself. */
export function canonicalOwner(key: string): string {
  const r = db().prepare("SELECT canonical FROM owner_aliases WHERE alias = ?").get(key) as { canonical: string } | undefined;
  return r?.canonical ?? key;
}

/** True when both keys are the same owner, directly or through a linked identity. */
export const sameOwner = (a: string | undefined, b: string | undefined): boolean => !!a && !!b && canonicalOwner(a) === canonicalOwner(b);

/** The identities linked to this canonical key, oldest first. */
export function listAliases(canonical: string): { alias: string; createdAt: number }[] {
  const rows = db().prepare("SELECT alias, created_at FROM owner_aliases WHERE canonical = ? ORDER BY created_at, alias").all(canonical) as { alias: string; created_at: number }[];
  return rows.map(r => ({ alias: r.alias, createdAt: r.created_at }));
}

/**
 * Records `alias` → `canonical` and re-points anything that named `alias` as its canonical, so the
 * table stays flat. Both are keys already resolved by the caller (lib/owners.ts).
 */
export function putAlias(alias: string, canonical: string, now = Date.now()): void {
  const conn = db();
  conn.transaction(() => {
    conn.prepare("UPDATE owner_aliases SET canonical = ? WHERE canonical = ?").run(canonical, alias);
    conn.prepare("DELETE FROM owner_aliases WHERE alias = ?").run(canonical);
    conn.prepare("INSERT INTO owner_aliases (alias, canonical, created_at) VALUES (?, ?, ?) ON CONFLICT(alias) DO UPDATE SET canonical = excluded.canonical").run(alias, canonical, now);
  })();
}

/** Unlinks one identity (D67: she removed a link). What was merged from it stays in her network. */
export function deleteAlias(alias: string, canonical: string): boolean {
  return db().prepare("DELETE FROM owner_aliases WHERE alias = ? AND canonical = ?").run(alias, canonical).changes > 0;
}

/** Her own name as she gave it (D67), or undefined. */
export function getOwnerName(ownerKey: string): string | undefined {
  const r = db().prepare("SELECT name FROM owner_profiles WHERE owner_key = ?").get(ownerKey) as { name: string | null } | undefined;
  return r?.name ?? undefined;
}

/** Sets (or, with undefined, clears) her name. */
export function putOwnerName(ownerKey: string, name: string | undefined, now = Date.now()): void {
  db().prepare("INSERT INTO owner_profiles (owner_key, name, updated_at) VALUES (?, ?, ?) ON CONFLICT(owner_key) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at")
    .run(ownerKey, name ?? null, now);
}

/**
 * Moves one owner's LinkedIn graph to another (D57): a person seen by both keeps the closest
 * degree; links and jobs are kept once. CRM rows are merged by lib/owners.ts.
 */
export function moveLiGraph(from: string, to: string): void {
  const conn = db();
  conn.transaction(() => {
    // A photo: the newer sighting's when it has one (D62).
    conn.prepare(`INSERT INTO li_people (owner_key, li_url, name, name_key, headline, org, location, degree, seen_at, photo_url)
      SELECT ?, li_url, name, name_key, headline, org, location, degree, seen_at, photo_url FROM li_people WHERE owner_key = ? AND true
      ON CONFLICT(owner_key, li_url) DO UPDATE SET headline = COALESCE(headline, excluded.headline), org = COALESCE(org, excluded.org),
        photo_url = CASE WHEN excluded.seen_at >= seen_at THEN COALESCE(excluded.photo_url, photo_url) ELSE COALESCE(photo_url, excluded.photo_url) END,
        location = COALESCE(location, excluded.location), degree = MIN(degree, excluded.degree), seen_at = MAX(seen_at, excluded.seen_at)`).run(to, from);
    conn.prepare(`INSERT OR IGNORE INTO li_links (owner_key, a_url, b_url, b_name, via, seen_at)
      SELECT ?, a_url, b_url, b_name, via, seen_at FROM li_links WHERE owner_key = ?`).run(to, from);
    conn.prepare(`INSERT OR IGNORE INTO li_jobs (owner_key, id, kind, keyword, degree, target, source, state, pages, max_pages, found, note, created_at, updated_at)
      SELECT ?, id, kind, keyword, degree, target, source, state, pages, max_pages, found, note, created_at, updated_at FROM li_jobs WHERE owner_key = ?`).run(to, from);
    for (const t of ["li_people", "li_links", "li_jobs"]) conn.prepare(`DELETE FROM ${t} WHERE owner_key = ?`).run(from);
  })();
}

// Every emitted event is persisted to run_events. Wired here (not in registry.ts) so the
// registry stays free of SQLite for client-safe imports and unit tests.
setEventSink(insertEvent);

// Tests only.
// ---- Phone login (D65): one-time codes, sessions, verified phones ----

export type OtpRow = { phone: string; codeHash: string; salt: string; expiresAt: number; attempts: number; sentAt: number; windowStart: number; sends: number };
type OtpDb = { phone: string; code_hash: string; salt: string; expires_at: number; attempts: number; sent_at: number; window_start: number; sends: number };

export function getOtp(phone: string): OtpRow | undefined {
  const r = db().prepare("SELECT * FROM otp_codes WHERE phone = ?").get(phone) as OtpDb | undefined;
  return r && { phone: r.phone, codeHash: r.code_hash, salt: r.salt, expiresAt: r.expires_at, attempts: r.attempts, sentAt: r.sent_at, windowStart: r.window_start, sends: r.sends };
}

export function putOtp(o: OtpRow): void {
  db().prepare(`INSERT INTO otp_codes (phone, code_hash, salt, expires_at, attempts, sent_at, window_start, sends)
    VALUES (@phone, @codeHash, @salt, @expiresAt, @attempts, @sentAt, @windowStart, @sends)
    ON CONFLICT(phone) DO UPDATE SET code_hash = excluded.code_hash, salt = excluded.salt, expires_at = excluded.expires_at,
      attempts = excluded.attempts, sent_at = excluded.sent_at, window_start = excluded.window_start, sends = excluded.sends`).run(o);
}

/** Counts a wrong guess; the new attempt count. */
export function bumpOtpAttempts(phone: string): number {
  const r = db().prepare("UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = ? RETURNING attempts").get(phone) as { attempts: number } | undefined;
  return r?.attempts ?? 0;
}

/** Burns the live code (used or locked) but keeps the send window, so the rate limit survives. */
export function burnOtp(phone: string): void {
  db().prepare("UPDATE otp_codes SET code_hash = '', expires_at = 0 WHERE phone = ?").run(phone);
}

export type SessionRow = { tokenHash: string; ownerKey: string; phone: string; createdAt: number; lastSeen: number };
type SessionDb = { token_hash: string; owner_key: string; phone: string; created_at: number; last_seen: number };

export function putSession(s: SessionRow): void {
  db().prepare("INSERT INTO sessions (token_hash, owner_key, phone, created_at, last_seen) VALUES (@tokenHash, @ownerKey, @phone, @createdAt, @lastSeen)").run(s);
}

export function getSession(tokenHash: string): SessionRow | undefined {
  const r = db().prepare("SELECT * FROM sessions WHERE token_hash = ?").get(tokenHash) as SessionDb | undefined;
  return r && { tokenHash: r.token_hash, ownerKey: r.owner_key, phone: r.phone, createdAt: r.created_at, lastSeen: r.last_seen };
}

export function touchSession(tokenHash: string, now: number): void {
  db().prepare("UPDATE sessions SET last_seen = ? WHERE token_hash = ?").run(now, tokenHash);
}

export function deleteSession(tokenHash: string): void {
  db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
}

export function markPhoneVerified(phone: string, now: number): void {
  db().prepare("INSERT INTO verified_phones (phone, verified_at) VALUES (?, ?) ON CONFLICT(phone) DO NOTHING").run(phone, now);
}

export function phoneVerified(phone: string): boolean {
  return !!db().prepare("SELECT 1 FROM verified_phones WHERE phone = ?").get(phone);
}

export function closeDbForTests() {
  g.__bridgeDb?.close();
  g.__bridgeDb = undefined;
  g.__bridgeSchema = undefined;
}
