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
`;

export const TABLES = ["kv", "runs", "run_events", "cards", "vouches", "conversations", "inbound_messages", "known_people"] as const;

// Next dev hot reload re-evaluates modules; keeping the connection on globalThis avoids
// opening a new one (and re-running migrations) on every edit.
const g = globalThis as { __bridgeDb?: Database.Database };

export function db(): Database.Database {
  if (g.__bridgeDb) return g.__bridgeDb;
  const path = getEnv().CACHE_PATH;
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const conn = new Database(path);
  conn.pragma("journal_mode = WAL");   // the server writes while scripts read
  conn.exec(MIGRATIONS);
  g.__bridgeDb = conn;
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

// ---- Network memory (D40): who each owner told StanLead they know ----

export type KnownRow = {
  ownerKey: string; personKey: string; name: string; org?: string;
  closeness: 1 | 2 | 3; note?: string; source: "tap" | "text" | "import";
  firstSeen: number; lastSeen: number;
};

type KnownDbRow = { owner_key: string; person_key: string; name: string; org: string | null; closeness: 1 | 2 | 3; note: string | null; source: KnownRow["source"]; first_seen: number; last_seen: number };

// refresh: an existing row takes the new closeness, note and last_seen (first_seen is kept);
// otherwise only new rows are added. Then the owner's oldest rows past `cap` are dropped.
export function upsertKnown(rows: KnownRow[], opts: { refresh: boolean; cap: number }): void {
  if (!rows.length) return;
  const conn = db();
  const insert = conn.prepare(`
    INSERT INTO known_people (owner_key, person_key, name, org, closeness, note, source, first_seen, last_seen)
    VALUES (@ownerKey, @personKey, @name, @org, @closeness, @note, @source, @firstSeen, @lastSeen)
    ON CONFLICT(owner_key, person_key) DO ${opts.refresh ? `UPDATE SET name = excluded.name, closeness = excluded.closeness,
      note = COALESCE(excluded.note, note), source = excluded.source, last_seen = excluded.last_seen` : "NOTHING"}
  `);
  const trim = conn.prepare(`
    DELETE FROM known_people WHERE owner_key = ? AND person_key NOT IN
      (SELECT person_key FROM known_people WHERE owner_key = ? ORDER BY last_seen DESC, person_key LIMIT ?)
  `);
  conn.transaction(() => {
    for (const r of rows) insert.run({ ...r, org: r.org ?? null, note: r.note ?? null });
    for (const owner of new Set(rows.map(r => r.ownerKey))) trim.run(owner, owner, opts.cap);
  })();
}

export function listKnown(ownerKey: string): KnownRow[] {
  const rows = db().prepare("SELECT * FROM known_people WHERE owner_key = ? ORDER BY last_seen DESC, person_key")
    .all(ownerKey) as KnownDbRow[];
  return rows.map(r => ({
    ownerKey: r.owner_key, personKey: r.person_key, name: r.name, closeness: r.closeness, source: r.source,
    firstSeen: r.first_seen, lastSeen: r.last_seen,
    ...(r.org ? { org: r.org } : {}), ...(r.note ? { note: r.note } : {}),
  }));
}

// One person, or everyone this owner told StanLead about. Returns the rows deleted.
export function deleteKnown(ownerKey: string, personKey?: string): number {
  return (personKey === undefined
    ? db().prepare("DELETE FROM known_people WHERE owner_key = ?").run(ownerKey)
    : db().prepare("DELETE FROM known_people WHERE owner_key = ? AND person_key = ?").run(ownerKey, personKey)).changes;
}

// Every emitted event is persisted to run_events. Wired here (not in registry.ts) so the
// registry stays free of SQLite for client-safe imports and unit tests.
setEventSink(insertEvent);

// Tests only.
export function closeDbForTests() {
  g.__bridgeDb?.close();
  g.__bridgeDb = undefined;
}
