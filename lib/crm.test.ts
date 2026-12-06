// Personal CRM (D51): save/merge/forget, mutuals, URL-first matching, the in-place migration,
// Scout on the fake network, saved targets in step 2, and the routes (validation, CORS, limits).
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPEC_REPLY } from "../eval/fixtures/research/world";
import { forgetPeople, listPeople, mergeSave, savedTargetsFrom, savePerson, type CrmSave } from "./crm";
import { ingestPage, scout, scoutQueries, type ScoutEvent } from "./crm-scout";
import { db, KNOWN_PEOPLE_COLUMNS, listCrmRows, listKnown, migrate } from "./db";
import { resetEnvForTests } from "./env";
import { resetLimitsForTests } from "./http";
import { claimKey, matchKnown, ownerKeyFor, recall } from "./memory";
import { spec } from "./steps/2-spec";
import { makeTestCtx } from "./testing/ctx";
import { authAs } from "./testing/session";
import { fakeNet, htmlPage, resetNet, stubKeys } from "./testing/fakeNet";
import type { Person } from "./types";

const OWNER = "web:github.com/itsmarsss";
const COLE_LI = "https://www.linkedin.com/in/cole-atkinson-1a2b3c";
const save = (person: CrmSave["person"], rest: Partial<CrmSave> = {}): CrmSave => ({ owner: "https://github.com/itsmarsss", person, ...rest });
const person = (name: string, over: Partial<Person> = {}): Person => ({ id: name, name, aliases: [], handles: [], urls: [], ...over });

beforeEach(() => { vi.stubEnv("MEMORY", "1"); resetEnvForTests(); });
afterEach(() => {
  resetNet();
  resetLimitsForTests();
  db().exec("DELETE FROM known_people; DELETE FROM crm_evidence; DELETE FROM crm_nudges;");
});

describe("owner key", () => {
  it("a link she adds is keyed exactly as a run keys its first link", () => {
    const run = ownerKeyFor({ name: "Kenny", links: ["https://github.com/itsmarsss"] });
    expect(run).toBe(OWNER);
    expect(claimKey("https://github.com/itsmarsss")).toBe(run);
    expect(claimKey("github.com/itsmarsss/")).toBe(run);
    expect(claimKey("+1 (555) 010-0167")).toBe("sms:+15550100167");
    expect(claimKey("Kenny")).toBeUndefined();
    expect(claimKey("")).toBeUndefined();
  });
});

describe("save, merge, forget", () => {
  it("saves a person with a receipt labelled as hers, then merges a second save by profile url", () => {
    const a = savePerson(OWNER, save({ name: "Cole Atkinson", org: "Shopify", headline: "Product Manager", url: COLE_LI }, { closeness: 2, tags: ["Waterloo"] }), 1_000);
    expect(a.merged).toBe(false);
    // Same profile, new org and spelling: one row, not two (URL first, before name + org).
    const b = savePerson(OWNER, save({ name: "Cole Atkinson, MBA", org: "Lightspeed", url: `${COLE_LI}/` }, { tags: ["pm", "waterloo"] }), 2_000);
    expect(b).toEqual({ personKey: a.personKey, merged: true });
    const [p] = listPeople(OWNER);
    expect(p).toMatchObject({ personKey: a.personKey, org: "Lightspeed", headline: "Product Manager", closeness: 2, source: "save",
      tags: ["Waterloo", "pm"], urls: [COLE_LI], wantToMeet: false, firstSeen: 1_000, lastSeen: 2_000 });
    expect(p.evidence[0]).toMatchObject({ via: "save", url: `${COLE_LI}/` });
    expect(p.nudges).toEqual([]);
  });

  it("matches by name and org (D43) when no url is shared; never by surname alone", () => {
    const rows = listCrmRows(OWNER);
    const first = mergeSave(OWNER, rows, save({ name: "Paul Nuschke", org: "Shopify", url: "https://a.example/paul" }), 1);
    const same = mergeSave(OWNER, first.rows, save({ name: "Dr. Paul Nuschke", org: "Shopify Inc", url: "https://b.example/p" }), 2);
    expect(same.merged).toBe(true);
    const other = mergeSave(OWNER, first.rows, save({ name: "Paul Nuschke", org: "Acme Corp", url: "https://c.example/p" }), 2);
    expect(other.merged).toBe(false);
    expect(other.personKey).not.toBe(first.personKey);
    expect(mergeSave(OWNER, first.rows, save({ name: "Nuschke", url: "https://d.example/x" }), 2).merged).toBe(false);
  });

  it("closeness null saves a target she wants to meet: in the CRM, never in a run's known people", () => {
    savePerson(OWNER, save({ name: "Leonice Cheung", org: "Shopify", url: "https://leonice.example" }, { closeness: null, wantToMeet: true }));
    expect(listPeople(OWNER)[0]).toMatchObject({ name: "Leonice Cheung", wantToMeet: true });
    expect(listPeople(OWNER)[0].closeness).toBeUndefined();
    expect(listKnown(OWNER)).toEqual([]);
    expect(recall(OWNER)).toEqual([]);
  });

  it("mutuals become their own rows, closeness 1, labelled with the page they were shown on", () => {
    savePerson(OWNER, save({ name: "Jordan Park", url: "https://jp.example" }), 1);
    savePerson(OWNER, save({ name: "Cole Atkinson", org: "Shopify", url: COLE_LI, mutuals: ["Leonice Cheung", "Jordan Park", "Prince", "cole atkinson"] }, { closeness: 3 }), 2);
    const byName = new Map(listPeople(OWNER).map(p => [p.name, p]));
    expect([...byName.keys()].sort()).toEqual(["Cole Atkinson", "Jordan Park", "Leonice Cheung"]);   // one-word and self dropped
    expect(byName.get("Leonice Cheung")).toMatchObject({ closeness: 1, source: "save", note: "mutual connection shown on Cole Atkinson's page" });
    expect(byName.get("Jordan Park")).toMatchObject({ closeness: 1, note: "mutual connection shown on Cole Atkinson's page" });
    expect(recall(OWNER).map(k => k.name)).toContain("Leonice Cheung");
  });

  it("mutuals from LinkedIn's mutual-connections list arrive as cards: headline and profile url kept (D52)", () => {
    savePerson(OWNER, save({ name: "Leonice Cheung", url: "https://leonice.example" }, { closeness: 3 }), 1);
    savePerson(OWNER, save({ name: "Jordan Park", url: "https://www.linkedin.com/in/jordan-park-9" }), 1);
    const r = savePerson(OWNER, save({ name: "Leonice Cheung", url: "https://leonice.example", mutuals: [
      { name: "Paul Nuschke", headline: "Partnerships at Shopify", url: "https://www.linkedin.com/in/paul-nuschke" },
      { name: "Jordan Park", url: "https://www.linkedin.com/in/jordan-park-9/" },
      "Ana de la Cruz",
    ] }), 2);
    expect(r.merged).toBe(true);
    const byName = new Map(listPeople(OWNER).map(p => [p.name, p]));
    expect(byName.get("Leonice Cheung")).toMatchObject({ closeness: 3 });   // closeness omitted keeps what was known
    expect(byName.get("Paul Nuschke")).toMatchObject({ closeness: 1, headline: "Partnerships at Shopify", urls: ["https://www.linkedin.com/in/paul-nuschke"], note: "mutual connection shown on Leonice Cheung's page" });
    expect(byName.get("Jordan Park")).toMatchObject({ closeness: 1, urls: ["https://www.linkedin.com/in/jordan-park-9"] });   // matched by profile url, one row
    expect(byName.get("Ana de la Cruz")).toMatchObject({ closeness: 1 });
    expect(byName.size).toBe(4);
  });

  it("forgets one person with their receipts, or everyone", () => {
    const a = savePerson(OWNER, save({ name: "Cole Atkinson", url: COLE_LI }, { closeness: 2 }));
    savePerson(OWNER, save({ name: "Paul Nuschke", url: "https://p.example" }, { closeness: 1 }));
    expect(forgetPeople(OWNER, a.personKey)).toBe(1);
    expect(listPeople(OWNER).map(p => p.name)).toEqual(["Paul Nuschke"]);
    expect(db().prepare("SELECT COUNT(*) AS n FROM crm_evidence WHERE person_key = ?").get(a.personKey)).toEqual({ n: 0 });
    forgetPeople(OWNER);
    expect(listPeople(OWNER)).toEqual([]);
    expect(db().prepare("SELECT COUNT(*) AS n FROM crm_evidence").get()).toEqual({ n: 0 });
  });
});

describe("runs read the CRM", () => {
  it("matchKnown: a saved profile url or handle matches first, even when the org moved", () => {
    savePerson(OWNER, save({ name: "Cole Atkinson", org: "Shopify", url: COLE_LI, handles: ["@coleatk"] }, { closeness: 2 }));
    const known = recall(OWNER);
    expect(matchKnown(known, [person("Cole Atkinson", { org: "Lightspeed", urls: [COLE_LI] })])).toHaveLength(1);
    expect(matchKnown(known, [person("C. Atkinson", { handles: ["coleatk"] })])).toHaveLength(1);
    expect(matchKnown(known, [person("Cole Atkinson", { org: "Lightspeed" })])).toHaveLength(0);      // name rule: orgs disagree
    expect(matchKnown(known, [person("Rachel Kimel", { urls: [COLE_LI] })])).toHaveLength(0);         // someone else seen on his profile
  });

  it("saved targets that fit the goal join namedTargets (at most 2); others don't", () => {
    const at = (name: string, org: string, n: number) => ({ ownerKey: OWNER, personKey: name, name, org, wantToMeet: true, source: "save" as const, firstSeen: n, lastSeen: n });
    const rows = [at("Ann Lee", "Glow Recipe", 1), at("Bo Chen", "Topicals", 2), at("Cy Dorn", "Bubble Skincare", 3), at("Di Eve", "Stripe", 4),
      { ...at("Ed Fox", "Glow Recipe", 5), wantToMeet: undefined }];
    const goal = ["get a creator partnership with an indie skincare brand", ...SPEC_REPLY.exampleOrgs];
    expect(savedTargetsFrom(rows, goal).map(t => t.name)).toEqual(["Cy Dorn", "Ann Lee"]);
  });

  it("step 2 appends the owner's saved targets to spec.namedTargets", async () => {
    stubKeys();
    vi.stubEnv("MEMORY", "1");
    resetEnvForTests();
    savePerson(OWNER, save({ name: "Maya Lee", org: "Glow Recipe", url: "https://maya.example" }, { wantToMeet: true }));
    savePerson(OWNER, save({ name: "Sam Roe", org: "Stripe", url: "https://sam.example" }, { wantToMeet: true }));
    fakeNet({ llm: p => (p.startsWith("About the user:") ? SPEC_REPLY : undefined) });
    const { ctx } = makeTestCtx({ ownerKey: OWNER }, { step: "spec" });
    await spec.run(ctx);
    expect(ctx.snap.spec!.namedTargets).toEqual([{ name: "Maya Lee", org: "Glow Recipe", why: "You saved them as someone you want to meet" }]);
  });
});

describe("migration", () => {
  it("adds the CRM columns to an old known_people in place, keeping its rows", () => {
    const conn = new Database(":memory:");
    conn.exec(`CREATE TABLE known_people (owner_key TEXT, person_key TEXT, name TEXT, org TEXT, closeness INTEGER, note TEXT, source TEXT,
      first_seen INTEGER, last_seen INTEGER, PRIMARY KEY (owner_key, person_key));
      INSERT INTO known_people VALUES ('o', 'jordan park', 'Jordan Park', NULL, 3, 'met at a panel', 'tap', 1, 2);`);
    migrate(conn);
    migrate(conn);   // idempotent
    const cols = (conn.prepare("PRAGMA table_info(known_people)").all() as { name: string }[]).map(c => c.name);
    for (const [c] of KNOWN_PEOPLE_COLUMNS) expect(cols).toContain(c);
    expect(conn.prepare("SELECT name, closeness, note, urls, want_to_meet FROM known_people").get())
      .toEqual({ name: "Jordan Park", closeness: 3, note: "met at a panel", urls: null, want_to_meet: null });
    const tables = (conn.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(t => t.name);
    expect(tables).toEqual(expect.arrayContaining(["crm_evidence", "crm_nudges"]));
    conn.close();
  });
});

// ---- Scout on the fake network ----

const BLOG = "https://coleatkinson.example/blog/new-chapter";
const JOIN_QUOTE = "After six years at Shopify, I'm thrilled to be joining Lightspeed as a Senior Product Manager.";
const FAKE_QUOTE = "Cole Atkinson was named the CEO of a company that does not exist anywhere.";

function scoutWorld(o: { linkedIn?: boolean } = {}) {
  return fakeNet({
    search: () => [
      ...(o.linkedIn ? [{ url: COLE_LI, title: "Cole Atkinson - Senior Product Manager - Lightspeed | LinkedIn", text: "Senior Product Manager at Lightspeed. Previously Shopify." }] : []),
      { url: BLOG, title: "A new chapter · Cole Atkinson", publishedDate: "2026-12-01" },
    ],
    pages: { [BLOG]: htmlPage("A new chapter · Cole Atkinson", [`By Cole Atkinson. ${JOIN_QUOTE}`, "I will miss the Shopify team and everyone I built with."], [], "2026-12-01") },
    llm: p => (p.startsWith("From these pages") ? { hooks: [
      { hook: "Joined Lightspeed as a Senior PM", quote: JOIN_QUOTE, url: BLOG, date: "2026-12-01", kind: "own" },
      { hook: "Named CEO", quote: FAKE_QUOTE, url: BLOG, date: "2026-12-02", kind: "own" },
    ] } : undefined),
  });
}

describe("scout", () => {
  beforeEach(() => stubKeys());

  it("searches their own site, never the site of a page she saved them from", () => {
    expect(scoutQueries({ name: "Cole Atkinson", org: "Shopify", urls: ["https://kadence.com/en-us/podcast/ep-5-with-cole-atkinson"] }))
      .toEqual(['"Cole Atkinson" "Shopify"']);
    expect(scoutQueries({ name: "Cole Atkinson", urls: ["https://www.coleatkinson.dev/about"], headline: "PM" }))
      .toEqual(['"Cole Atkinson" PM', '"Cole Atkinson" site:coleatkinson.dev']);
    expect(scoutQueries({ name: "Kenny Mars", handles: ["@itsmarsss"] })).toEqual(['"Kenny Mars"', '"Kenny Mars" "itsmarsss"']);
  });

  it("stores only verified quotes and raises a job_change nudge from a departure in their own words", async () => {
    vi.stubEnv("MEMORY", "1");
    savePerson(OWNER, save({ name: "Cole Atkinson", org: "Shopify", url: "https://coleatkinson.example" }, { closeness: 2 }));
    const net = scoutWorld();
    const events: ScoutEvent[] = [];
    const r = await scout(OWNER, { limit: 2, emit: e => events.push(e), now: Date.parse("2026-12-06T12:00:00Z") });
    expect(net.queries).toEqual(['"Cole Atkinson" "Shopify"', '"Cole Atkinson"']);   // the second is site:coleatkinson.example (Exa takes it as a domain filter)
    expect(r).toEqual({ updated: 1, nudges: 1 });
    const [p] = listPeople(OWNER);
    const scouted = p.evidence.filter(e => e.via === "scout");
    expect(scouted.map(e => e.quote)).toEqual([JOIN_QUOTE]);
    expect(JSON.stringify(p)).not.toContain("CEO of a company");
    expect(p.nudges).toEqual([expect.objectContaining({ kind: "job_change", url: BLOG })]);
    expect(p.nudges[0].text).toMatch(/joined Lightspeed/);
    expect(events.map(e => e.type)).toEqual(["scout.page", "scout.update", "scout.nudge", "scout.done"]);
    // A second scout finds the same things: nothing new to say.
    const again = await scout(OWNER, { now: Date.parse("2026-12-06T13:00:00Z") });
    expect(again).toEqual({ updated: 0, nudges: 0 });
  });

  it("their own LinkedIn result (title only, never requested) updates the org and headline", async () => {
    savePerson(OWNER, save({ name: "Cole Atkinson", org: "Shopify", url: COLE_LI }, { closeness: 2 }));
    const net = scoutWorld({ linkedIn: true });
    const events: ScoutEvent[] = [];
    await scout(OWNER, { emit: e => events.push(e), now: Date.parse("2026-12-06T12:00:00Z") });
    expect(net.pages.some(u => u.includes("linkedin.com"))).toBe(false);
    const [p] = listPeople(OWNER);
    expect(p).toMatchObject({ org: "Lightspeed", headline: "Senior Product Manager at Lightspeed" });
    const moved = p.nudges.filter(n => n.kind === "job_change");
    expect(moved.map(n => n.text)).toEqual(["Cole Atkinson may have moved from Shopify to Lightspeed"]);   // one job change, not two
    expect(events.find(e => e.type === "scout.update")).toMatchObject({ changes: expect.arrayContaining(["org: Shopify → Lightspeed"]) });
  });

  it("a failing person is skipped cleanly; a namesake's page is not read as theirs", async () => {
    savePerson(OWNER, save({ name: "Cole Atkinson", org: "Acme Corp", url: "https://elsewhere.example" }, { closeness: 1 }));
    scoutWorld();   // the blog names Shopify, not Acme Corp
    const r = await scout(OWNER, { now: Date.parse("2026-12-06T12:00:00Z") });
    expect(r).toEqual({ updated: 0, nudges: 0 });
    expect(listPeople(OWNER)[0].evidence.filter(e => e.via === "scout")).toEqual([]);
    fakeNet({});   // every call fails
    expect(await scout(OWNER)).toEqual({ updated: 0, nudges: 0 });
  });
});

// ---- Routes ----

// Signed in as OWNER (D67) unless `anon`.
const call = (url: string, init: RequestInit & { origin?: string; ip?: string; anon?: boolean } = {}) =>
  new Request(`http://localhost:3000${url}`, {
    ...init, headers: { "content-type": "application/json", "x-real-ip": init.ip ?? "7.7.7.7", ...(init.origin ? { origin: init.origin } : {}), ...(init.anon ? {} : authAs(OWNER)) },
  });

describe("routes", () => {
  it("save validates its body and owner, and answers with CORS for the extension only", async () => {
    const { POST, OPTIONS } = await import("../app/api/crm/save/route");
    const ext = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
    const bad = await POST(call("/api/crm/save", { method: "POST", body: JSON.stringify({ owner: "github.com/itsmarsss", person: { name: "Cole" } }), origin: ext }));
    expect(bad.status).toBe(400);
    expect(bad.headers.get("access-control-allow-origin")).toBe(ext);
    const noOwner = await POST(call("/api/crm/save", { method: "POST", body: JSON.stringify(save({ name: "Cole Atkinson", url: COLE_LI })), anon: true }));
    expect(noOwner.status).toBe(401);
    expect(await noOwner.json()).toEqual({ error: "sign_in" });
    const ok = await POST(call("/api/crm/save", { method: "POST", body: JSON.stringify(save({ name: "Cole Atkinson", url: COLE_LI }, { closeness: 2 })), origin: "https://evil.example" }));
    expect(await ok.json()).toEqual({ ok: true, personKey: "cole atkinson", merged: false });
    expect(ok.headers.get("access-control-allow-origin")).toBeNull();
    const pre = OPTIONS(call("/api/crm/save", { method: "OPTIONS", origin: ext }));
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-methods")).toContain("POST");
    expect(OPTIONS(call("/api/crm/save", { method: "OPTIONS", origin: "http://localhost:3000" })).headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
  });

  it("people lists and forgets; a bare DELETE never wipes the CRM", async () => {
    const people = await import("../app/api/crm/people/route");
    const one = await import("../app/api/crm/people/[personKey]/route");
    const a = savePerson(OWNER, save({ name: "Cole Atkinson", url: COLE_LI }, { closeness: 2 }));
    savePerson(OWNER, save({ name: "Paul Nuschke", url: "https://p.example" }, { closeness: 2 }));
    const q = "?owner=https%3A%2F%2Fgithub.com%2Fitsmarsss";
    const list = await (await people.GET(call(`/api/crm/people${q}`))).json() as { people: { name: string }[] };
    expect(list.people.map(p => p.name).sort()).toEqual(["Cole Atkinson", "Paul Nuschke"]);
    expect((await people.GET(call("/api/crm/people", { anon: true }))).status).toBe(401);
    expect((await people.DELETE(call(`/api/crm/people${q}`, { method: "DELETE" }))).status).toBe(400);
    await one.DELETE(call(`/api/crm/people/${encodeURIComponent(a.personKey)}${q}`, { method: "DELETE" }), { params: Promise.resolve({ personKey: encodeURIComponent(a.personKey) }) });
    expect(listPeople(OWNER).map(p => p.name)).toEqual(["Paul Nuschke"]);
    expect(await (await people.DELETE(call(`/api/crm/people${q}&all=1`, { method: "DELETE" }))).json()).toEqual({ ok: true });
    expect(listPeople(OWNER)).toEqual([]);
  });

  it("the rate limit applies to the CRM routes", async () => {
    vi.stubEnv("RATE_LIMIT_PER_MIN", "1");   // the crm bucket is 12 a minute at this setting
    const { GET } = await import("../app/api/crm/people/route");
    const statuses: number[] = [];
    for (let i = 0; i < 13; i++) statuses.push((await GET(call("/api/crm/people?owner=github.com/itsmarsss", { ip: "8.8.4.4" }))).status);
    expect(statuses.slice(0, 12).every(s => s === 200)).toBe(true);
    expect(statuses[12]).toBe(429);
    stubKeys();
    vi.stubEnv("RATE_LIMIT_PER_MIN", "1");
    fakeNet({});
    const { POST } = await import("../app/api/crm/scout/route");   // scout spends like a run: 1 a minute here
    const body = JSON.stringify({ owner: "github.com/itsmarsss", limit: 1 });
    expect((await POST(call("/api/crm/scout", { method: "POST", body, ip: "8.8.8.8" }))).status).toBe(200);
    const limited = await POST(call("/api/crm/scout", { method: "POST", body, ip: "8.8.8.8", origin: "chrome-extension://abc" }));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("access-control-allow-origin")).toBe("chrome-extension://abc");
  });

  it("scout streams its events as SSE and ends with scout.done", async () => {
    stubKeys();
    savePerson(OWNER, save({ name: "Cole Atkinson", org: "Shopify", url: "https://coleatkinson.example" }, { closeness: 2 }));
    scoutWorld();
    const { POST } = await import("../app/api/crm/scout/route");
    const res = await POST(call("/api/crm/scout", { method: "POST", body: JSON.stringify({ owner: "https://github.com/itsmarsss" }) }));
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const evs = (await res.text()).split("\n\n").filter(f => f.startsWith("data: ")).map(f => JSON.parse(f.slice(6)) as ScoutEvent);
    expect(evs.map(e => e.type)).toContain("scout.nudge");
    expect(evs.at(-1)).toMatchObject({ type: "scout.done", nudges: 1 });
    expect((await POST(call("/api/crm/scout", { method: "POST", body: JSON.stringify({ owner: "github.com/itsmarsss", limit: 0 }) }))).status).toBe(400);
  });
});

// ---- Browser Scout: ingest (D52) ----

describe("ingest", () => {
  beforeEach(() => stubKeys());
  const PAGE_TEXT = `A new chapter. By Cole Atkinson. ${JOIN_QUOTE} I will miss the Shopify team and everyone I built with.`;
  const bodyFor = (over: Record<string, unknown> = {}) => JSON.stringify({ owner: "https://github.com/itsmarsss", url: BLOG, title: "A new chapter · Cole Atkinson", text: PAGE_TEXT, ...over });

  it("runs Scout's per-page step on the text sent: only verified quotes stored, a job_change nudge, nothing fetched", async () => {
    const { personKey } = savePerson(OWNER, save({ name: "Cole Atkinson", org: "Shopify", url: "https://coleatkinson.example" }, { closeness: 2 }));
    const net = scoutWorld();
    const { POST } = await import("../app/api/crm/ingest/route");
    const body = (over: Record<string, unknown> = {}) => bodyFor({ personKey, ...over });
    const ext = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
    const res = await POST(call("/api/crm/ingest", { method: "POST", body: body(), origin: ext }));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(ext);
    const out = await res.json() as { updated: boolean; changes: string[]; nudges: { kind: string; url: string }[] };
    expect(out).toMatchObject({ updated: true, changes: ["1 new receipt"] });
    expect(out.nudges).toEqual([expect.objectContaining({ kind: "job_change", url: BLOG })]);
    expect(net.pages).toEqual([]);     // the server never requests the page
    expect(net.queries).toEqual([]);   // nor searches
    expect(net.llm).toHaveLength(1);
    const [p] = listPeople(OWNER);
    expect(p.evidence.filter(e => e.via === "scout").map(e => e.quote)).toEqual([JOIN_QUOTE]);
    expect(JSON.stringify(p)).not.toContain("CEO of a company");
    // Same page again: nothing new.
    expect(await (await POST(call("/api/crm/ingest", { method: "POST", body: body() }))).json()).toEqual({ updated: false, changes: [], nudges: [] });
  });

  it("a page that isn't about them stores nothing and calls no model", async () => {
    const { personKey } = savePerson(OWNER, save({ name: "Cole Atkinson", org: "Acme Corp", url: "https://coleatkinson.example" }, { closeness: 2 }));
    const net = scoutWorld();
    const r = await ingestPage(OWNER, personKey, { url: BLOG, title: "Someone else", text: "A post about gardening by Jane Roe." });
    expect(r).toMatchObject({ updated: false, changes: [], nudges: [], skipped: expect.stringContaining("Cole Atkinson") });
    expect(net.llm).toEqual([]);
  });

  it("their LinkedIn profile page (opt-in) is read like their own profile result: org and headline move", async () => {
    const { personKey } = savePerson(OWNER, save({ name: "Cole Atkinson", org: "Shopify", url: COLE_LI }, { closeness: 2 }));
    fakeNet({ llm: () => ({ hooks: [] }) });
    const r = await ingestPage(OWNER, personKey, { url: COLE_LI, title: "(3) Cole Atkinson - Senior Product Manager - Lightspeed | LinkedIn", text: "Cole Atkinson\nSenior Product Manager at Lightspeed. Previously Shopify." }, { now: Date.parse("2026-12-06T12:00:00Z") });
    expect(r?.changes).toEqual(expect.arrayContaining(["org: Shopify → Lightspeed"]));
    expect(listPeople(OWNER)[0]).toMatchObject({ org: "Lightspeed", headline: "Senior Product Manager at Lightspeed" });
  });

  it("validates: body, private urls, unknown person, size cap", async () => {
    const { personKey } = savePerson(OWNER, save({ name: "Cole Atkinson", org: "Shopify", url: "https://coleatkinson.example" }, { closeness: 2 }));
    fakeNet({});
    const { POST, OPTIONS } = await import("../app/api/crm/ingest/route");
    const body = (over: Record<string, unknown> = {}) => bodyFor({ personKey, ...over });
    expect((await POST(call("/api/crm/ingest", { method: "POST", body: body({ text: "" }) }))).status).toBe(400);
    expect((await POST(call("/api/crm/ingest", { method: "POST", body: body({ url: "file:///etc/passwd" }) }))).status).toBe(400);
    const priv = await POST(call("/api/crm/ingest", { method: "POST", body: body({ url: "http://127.0.0.1/admin" }) }));
    expect(priv.status).toBe(400);
    expect((await priv.json() as { error: string }).error).toMatch(/Not a public page/);
    expect((await POST(call("/api/crm/ingest", { method: "POST", body: body({ personKey: "nobody here" }) }))).status).toBe(404);
    expect((await POST(call("/api/crm/ingest", { method: "POST", body: body(), anon: true }))).status).toBe(401);
    const big = new Request("http://localhost:3000/api/crm/ingest", { method: "POST", body: body(), headers: { "content-type": "application/json", "content-length": String(200 * 1024) } });
    expect((await POST(big)).status).toBe(413);
    expect(OPTIONS(call("/api/crm/ingest", { method: "OPTIONS", origin: "chrome-extension://abc" })).status).toBe(204);
  });
});
