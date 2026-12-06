// D54: Scout reads the user's own LinkedIn in her own browser. The server side: ingest of a
// LinkedIn profile's text, the connections import, the targets list and the mutuals route.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyLinkedInMutuals, linkedInUrlFor, runTargets } from "./boosters";
import { listPeople, mergeImport, savePerson, type CrmSave } from "./crm";
import { db, listCrmRows, putCrmRows, saveSnapshot } from "./db";
import { resetEnvForTests } from "./env";
import { exactCounts } from "./graph";
import { resetLimitsForTests } from "./http";
import { registry, RunHandle } from "./registry";
import "./runner";
import { rankPaths } from "./steps/6-rank";
import { emptySnapshot } from "./testing/ctx";
import { fakeNet, resetNet, stubKeys } from "./testing/fakeNet";
import { authForClaim } from "./testing/session";
import type { Edge, RunSnapshot, Target } from "./types";

const OWNER = "web:github.com/itsmarsss";
const CLAIM = "https://github.com/itsmarsss";
const EXT = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
const COLE_LI = "https://www.linkedin.com/in/cole-atkinson-1a2b3c";
const save = (person: CrmSave["person"], rest: Partial<CrmSave> = {}): CrmSave => ({ owner: CLAIM, person, ...rest });
const call = (url: string, init: RequestInit & { origin?: string } = {}) =>
  new Request(`http://localhost:3000${url}`, { ...init, headers: { "content-type": "application/json", "x-real-ip": "7.7.7.7", ...(init.origin ? { origin: init.origin } : {}), ...authForClaim(url, init.body) } });
const g = globalThis as { __bridgeSchema?: string };

beforeEach(() => { vi.stubEnv("MEMORY", "1"); resetEnvForTests(); stubKeys(); });
afterEach(() => {
  resetNet();
  resetLimitsForTests();
  registry.clear();
  db().exec("DELETE FROM known_people; DELETE FROM crm_evidence; DELETE FROM crm_nudges; DELETE FROM runs; DELETE FROM run_events;");
});

// What browser Scout sends for a LinkedIn profile: the visible top card, as innerText reads it.
const PROFILE_TEXT = [
  "Cole Atkinson", "He/Him", "· 1st", "Senior Product Manager at Lightspeed | ex-Shopify", "Toronto, Ontario, Canada", "·", "Contact info",
  "500+ connections", "Alice Chen, Bob Li, and 12 other mutual connections", "Message", "More", "About", "I build commerce tools.",
  "Experience", "Senior Product Manager", "Lightspeed · Full-time", "Jan 2024 - Present · 2 yrs",
].join("\n");

describe("ingest of a LinkedIn profile (D54)", () => {
  it("reproduces the founder's 502 on a database a hot reload left without a new column, and fixes it", async () => {
    const { personKey } = savePerson(OWNER, save({ name: "Cole Atkinson", org: "Shopify", url: COLE_LI }, { closeness: 2 }));
    fakeNet({ llm: () => ({ hooks: [] }) });
    const { POST } = await import("../app/api/crm/ingest/route");
    const body = JSON.stringify({ owner: CLAIM, personKey, url: `${COLE_LI}/`, title: "(3) Cole Atkinson | LinkedIn", text: PROFILE_TEXT });
    // `next dev` kept its connection across the D53 hot reload, so "suggested" was never added.
    const current = g.__bridgeSchema;
    db().exec("ALTER TABLE known_people DROP COLUMN suggested");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const before = await POST(call("/api/crm/ingest", { method: "POST", body, origin: EXT }));
    expect(before.status).toBe(502);
    expect(await before.json()).toEqual({ error: "Couldn't read that page right now" });
    // A connection opened under an older schema is migrated on its next use.
    g.__bridgeSchema = "the schema before the hot reload";
    const after = await POST(call("/api/crm/ingest", { method: "POST", body, origin: EXT }));
    expect(after.status).toBe(200);
    expect(g.__bridgeSchema).toBe(current);
    expect((await after.json() as { changes: string[] }).changes).toEqual(expect.arrayContaining(["org: Shopify → Lightspeed"]));
    const [p] = listPeople(OWNER);
    expect(p).toMatchObject({ org: "Lightspeed", headline: "Senior Product Manager at Lightspeed" });
    expect(p.evidence.filter(e => e.via === "linkedin").length).toBeGreaterThan(0);
  });

  it("reads the headline from the top card, never the name line", async () => {
    const { personKey } = savePerson(OWNER, save({ name: "Cole Atkinson", url: COLE_LI }, { closeness: 2 }));
    fakeNet({ llm: () => ({ hooks: [] }) });
    const { ingestPage } = await import("./crm-scout");
    const r = await ingestPage(OWNER, personKey, { url: `${COLE_LI}/`, title: "Cole Atkinson | LinkedIn", text: PROFILE_TEXT });
    expect(r?.changes.join(" ")).not.toContain("headline: Cole Atkinson");
    expect(listPeople(OWNER)[0].headline).toBe("Senior Product Manager at Lightspeed");
  });
});

// ---- Sync my connections → POST /api/crm/import ----

const conn = (name: string, slug: string, headline?: string) => ({ name, url: `https://www.linkedin.com/in/${slug}/`, ...(headline ? { headline } : {}) });

describe("POST /api/crm/import (D54)", () => {
  it("saves a batch as closeness-1 LinkedIn connections, URL first, labelled as hers", async () => {
    savePerson(OWNER, save({ name: "Cole Atkinson", org: "Shopify", url: COLE_LI }, { closeness: 3, tags: ["pm"] }));
    savePerson(OWNER, save({ name: "Priya Shah", org: "Glow Recipe", url: "https://priya.example" }, { closeness: null, wantToMeet: true }));
    const { POST, OPTIONS } = await import("../app/api/crm/import/route");
    const people = [
      conn("Cole Atkinson, MBA", "cole-atkinson-1a2b3c", "PM at Lightspeed"),   // same profile, other spelling: merged
      conn("Priya Shah", "priya-shah-9", "Brand Lead at Glow Recipe"),           // full-name rule: her saved target, now a connection
      conn("Ana de la Cruz", "ana-de-la-cruz-77"),
      conn("Ana de la Cruz", "ana-de-la-cruz-77"),                               // twice in a batch: one row
    ];
    const res = await POST(call("/api/crm/import", { method: "POST", origin: EXT, body: JSON.stringify({ owner: CLAIM, people, source: "linkedin" }) }));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(EXT);
    expect(await res.json()).toEqual({ ok: true, saved: 3, added: 1, merged: 2 });
    const byName = new Map(listPeople(OWNER).map(p => [p.name, p]));
    expect(byName.get("Cole Atkinson")).toMatchObject({ closeness: 3, tags: ["pm"], source: "save" });   // what she said wins
    expect(byName.get("Priya Shah")).toMatchObject({ closeness: 1, wantToMeet: true, note: "your LinkedIn connection" });
    expect(byName.get("Ana de la Cruz")).toMatchObject({ closeness: 1, source: "linkedin", note: "your LinkedIn connection", urls: ["https://www.linkedin.com/in/ana-de-la-cruz-77/"] });
    expect(byName.get("Ana de la Cruz")!.evidence).toEqual([expect.objectContaining({ via: "linkedin", quote: "Ana de la Cruz (your LinkedIn connection)" })]);
    expect(OPTIONS(call("/api/crm/import", { method: "OPTIONS", origin: EXT })).status).toBe(204);
  });

  it("never merges by surname alone, and keeps owners apart", () => {
    const rows = [{ ownerKey: OWNER, personKey: "lee", name: "Lee", closeness: 2 as const, source: "save" as const, firstSeen: 1, lastSeen: 1 },
      { ownerKey: OWNER, personKey: "maya lee", name: "Maya Lee", org: "Glow Recipe", closeness: 2 as const, source: "save" as const, firstSeen: 1, lastSeen: 1 }];
    const r = mergeImport(OWNER, rows, [conn("Jordan Lee", "jordan-lee-1")], 5);
    expect(r).toMatchObject({ added: 1, merged: 0 });
    expect(r.rows[0]).toMatchObject({ name: "Jordan Lee", source: "linkedin" });
  });

  it("isolates owners and validates: batch size, profile urls, source, owner", async () => {
    const { POST } = await import("../app/api/crm/import/route");
    const post = (b: unknown) => POST(call("/api/crm/import", { method: "POST", body: JSON.stringify(b) }));
    expect((await post({ owner: CLAIM, people: [conn("Ana de la Cruz", "ana-de-la-cruz-77")], source: "linkedin" })).status).toBe(200);
    expect(listCrmRows("web:github.com/someone-else")).toEqual([]);
    expect((await post({ owner: "https://github.com/someone-else", people: [conn("Ana de la Cruz", "ana-de-la-cruz-77")], source: "linkedin" })).status).toBe(200);
    expect(listCrmRows(OWNER)).toHaveLength(1);
    expect(listCrmRows("web:github.com/someone-else")).toHaveLength(1);
    const many = Array.from({ length: 201 }, (_, i) => conn(`Person Number${i}`, `p-${i}`));
    expect((await post({ owner: CLAIM, people: many, source: "linkedin" })).status).toBe(400);
    expect((await post({ owner: CLAIM, people: many.slice(0, 200), source: "linkedin" })).status).toBe(200);
    expect((await post({ owner: CLAIM, people: [{ name: "Ana de la Cruz", url: "https://ana.example/" }], source: "linkedin" })).status).toBe(400);
    expect((await post({ owner: CLAIM, people: [conn("Ana de la Cruz", "x")], source: "csv" })).status).toBe(400);
    expect((await post({ owner: "nobody", people: [conn("Ana de la Cruz", "x")], source: "linkedin" })).status).toBe(401);
    expect((await post({ owner: CLAIM, people: [{ ...conn("Ana de la Cruz", "x"), email: "a@b.c" }], source: "linkedin" })).status).toBe(400);
  });

  it("a big sync never pushes out the people she saved (connections have their own cap)", async () => {
    const saved = Array.from({ length: 490 }, (_, i) => ({ ownerKey: OWNER, personKey: `s${i}`, name: `Saved Person${i}`, closeness: 2 as const, source: "save" as const, firstSeen: 1, lastSeen: 1 + i }));
    putCrmRows(saved, 500);
    const { POST } = await import("../app/api/crm/import/route");
    for (let b = 0; b < 3; b++) {
      const people = Array.from({ length: 200 }, (_, i) => conn(`Conn Person${b * 200 + i}`, `c-${b}-${i}`));
      expect((await POST(call("/api/crm/import", { method: "POST", body: JSON.stringify({ owner: CLAIM, people, source: "linkedin" }) }))).status).toBe(200);
    }
    const rows = listCrmRows(OWNER);
    expect(rows.filter(r => r.source === "save")).toHaveLength(490);
    expect(rows.filter(r => r.source === "linkedin")).toHaveLength(600);
  });
});

// ---- A fake run: A (Kenny), target Maya at Glow Recipe ----

const MAYA = { id: "maya-lee@glow-recipe", name: "Maya Lee", aliases: [], handles: [], urls: ["https://www.linkedin.com/in/maya-lee-glow/"], org: "Glow Recipe", headline: "Creator Partnerships" };
const DEV = { id: "dev-rao@topicals", name: "Dev Rao", aliases: [], handles: [], urls: [], org: "Topicals" };
const target = (p: typeof MAYA | typeof DEV, sourceUrl = "https://glow.example/team"): Target =>
  ({ person: structuredClone(p), fit: 0.9, fitReason: "runs creator deals", sourceUrl, sourceQuote: `${p.name} leads creator partnerships.`, named: false });
const PAGE_EDGE: Edge = { id: "e_pub", from: MAYA.id, to: "nina-cho@x", relation: "collaborated", evidenceUrl: "https://creatorweek.example/2025",
  evidenceQuote: "Nina Cho and Maya Lee will co-host the creator brunch", evidenceVia: "page", pageDate: "2025-05-28", confidence: 0.8, foundVia: ["D1"] };

function run(id: string, over: Partial<RunSnapshot> = {}, createdAt = 1_000): RunHandle {
  const snap: RunSnapshot = { ...emptySnapshot({ name: "Kenny Mars", links: [CLAIM] }, "creator deals at skincare brands"), id, runKey: id, createdAt,
    status: "ready", ownerKey: OWNER, targets: [target(MAYA), target(DEV, "https://www.linkedin.com/in/dev-rao-42")], ...over };
  snap.people[MAYA.id] = structuredClone(MAYA);
  snap.people[DEV.id] = structuredClone(DEV);
  snap.people["nina-cho@x"] = { id: "nina-cho@x", name: "Nina Cho", aliases: [], handles: [], urls: [] };
  snap.edges.push(structuredClone(PAGE_EDGE));
  snap.near[MAYA.id] = [{ personId: "nina-cho@x", ring: "linked" }];
  saveSnapshot(snap);
  const h = new RunHandle(snap);
  registry.set(id, h);
  return h;
}

describe("GET /api/crm/targets (D54)", () => {
  it("lists the owner's 3 newest runs with targets, their LinkedIn url when the run knows it", async () => {
    for (let i = 0; i < 4; i++) run(`r_${i}`, {}, 1_000 + i);
    run("r_other", { ownerKey: "web:github.com/someone-else" }, 9_999);
    run("r_empty", { targets: [] }, 5_000);
    const { GET } = await import("../app/api/crm/targets/route");
    const res = await GET(call(`/api/crm/targets?owner=${encodeURIComponent(CLAIM)}`, { origin: EXT }));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(EXT);
    const { runs } = await res.json() as { runs: { runId: string; targets: { dId: string; name: string; org?: string; linkedinUrl?: string }[] }[] };
    expect(runs.map(r => r.runId)).toEqual(["r_3", "r_2", "r_1"]);
    expect(runs[0].targets).toEqual([
      { dId: MAYA.id, name: "Maya Lee", org: "Glow Recipe", linkedinUrl: "https://www.linkedin.com/in/maya-lee-glow/" },
      { dId: DEV.id, name: "Dev Rao", org: "Topicals", linkedinUrl: "https://www.linkedin.com/in/dev-rao-42" },
    ]);
    expect((await GET(call("/api/crm/targets?owner=nobody"))).status).toBe(401);
    expect(runTargets("web:github.com/nobody")).toEqual([]);
  });

  it("never takes someone else's profile as the target's", () => {
    const h = run("r_x");
    h.snap.targets[1].sourceUrl = "https://www.linkedin.com/in/someone-else";
    expect(linkedInUrlFor(h.snap, DEV.id)).toBeUndefined();
  });
});

// ---- Check mutuals → POST /api/run/:id/mutuals ----

const MUTUALS = [
  { name: "Jordan Park", headline: "Beauty creator", url: "https://www.linkedin.com/in/jordan-park-77/" },
  { name: "Nina Cho", headline: "Creator", url: "https://www.linkedin.com/in/nina-cho/" },   // already in Maya's orbit
  { name: "Maya Lee", url: "https://www.linkedin.com/in/maya-lee-glow/" },                  // the target herself
  { name: "Kenny Mars", url: "https://www.linkedin.com/in/kenny-mars/" },                   // A
];

describe("POST /api/run/:id/mutuals with LinkedIn mutuals (D54)", () => {
  it("adds labelled B–D edges, taps each mutual, saves them as connections, and forms A → B → D", async () => {
    const h = run("r_mut");
    const before = exactCounts(h.snap);
    expect(rankPaths(h.snap).filter(p => p.nodes.at(-1) === MAYA.id)).toEqual([]);   // cold: nobody tapped
    const { POST, OPTIONS } = await import("../app/api/run/[id]/mutuals/route");
    const res = await POST(call("/api/run/r_mut/mutuals", { method: "POST", origin: EXT, body: JSON.stringify({ owner: CLAIM, dId: MAYA.id, mutuals: MUTUALS }) }),
      { params: Promise.resolve({ id: "r_mut" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(EXT);
    expect(await res.json()).toEqual({ ok: true, added: 1, matched: 1, tapped: 2, paths: 2, saved: 2 });
    const jordan = Object.values(h.snap.people).find(p => p.name === "Jordan Park")!;
    const li = h.snap.edges.filter(e => e.evidenceVia === "linkedin");
    expect(li).toEqual(expect.arrayContaining([
      expect.objectContaining({ from: MAYA.id, to: jordan.id, evidenceQuote: "LinkedIn shows Jordan Park as a mutual connection with Maya Lee", evidenceUrl: MAYA.urls[0] }),
      expect.objectContaining({ from: MAYA.id, to: "nina-cho@x", evidenceQuote: "LinkedIn shows Nina Cho as a mutual connection with Maya Lee" }),
      expect.objectContaining({ from: "a", to: jordan.id }),
    ]));
    expect(h.snap.knows[jordan.id]).toMatchObject({ closeness: 1, voiceNote: "LinkedIn mutual connection" });
    expect(h.snap.parsedNotes[jordan.id]).toMatchObject({ sharedContext: "LinkedIn mutual connection" });
    expect(h.snap.near[MAYA.id]).toEqual(expect.arrayContaining([{ personId: jordan.id, ring: "linked" }, { personId: "nina-cho@x", ring: "linked" }]));
    // A → Jordan → Maya, through her own connection (rule 2), labelled as hers.
    const path = rankPaths(h.snap).find(p => p.nodes.join(">") === `a>${jordan.id}>${MAYA.id}`)!;
    expect(path).toMatchObject({ kind: "direct" });
    expect(path.weakest.label).toMatch(/LinkedIn mutual|you know them/);
    // Honesty counter: her own data is never counted as verified.
    expect(exactCounts(h.snap).edgesVerified).toBe(before.edgesVerified);
    expect(h.snap.stats.edgesVerified).toBe(before.edgesVerified);
    // The app and lab update from events.
    expect(h.events.map(e => e.type)).toEqual(expect.arrayContaining(["person.near", "person.suggested", "stats"]));
    // Her CRM gains the mutuals as her LinkedIn connections; the target and she herself are not among them.
    const crm = listPeople(OWNER);
    expect(crm.find(p => p.name === "Jordan Park")).toMatchObject({ closeness: 1, urls: expect.arrayContaining(["https://www.linkedin.com/in/jordan-park-77/"]) });
    expect(crm.map(p => p.name)).not.toContain("Maya Lee");
    expect(crm.map(p => p.name)).not.toContain("Kenny Mars");
    expect(OPTIONS(call("/api/run/r_mut/mutuals", { method: "OPTIONS", origin: EXT })).status).toBe(204);
    // Again: nothing doubles.
    const n = h.snap.edges.length;
    await POST(call("/api/run/r_mut/mutuals", { method: "POST", body: JSON.stringify({ owner: CLAIM, dId: MAYA.id, mutuals: MUTUALS }) }), { params: Promise.resolve({ id: "r_mut" }) });
    expect(h.snap.edges.length).toBe(n);
  });

  it("refuses another owner, unknown targets and non-profile urls; a screenshot body still goes the old way", async () => {
    run("r_iso");
    const { POST } = await import("../app/api/run/[id]/mutuals/route");
    const post = (b: unknown) => POST(call("/api/run/r_iso/mutuals", { method: "POST", body: JSON.stringify(b) }), { params: Promise.resolve({ id: "r_iso" }) });
    expect((await post({ owner: "https://github.com/someone-else", dId: MAYA.id, mutuals: MUTUALS })).status).toBe(403);
    expect((await post({ owner: CLAIM, dId: "nobody", mutuals: MUTUALS })).status).toBe(404);
    expect((await post({ owner: CLAIM, dId: MAYA.id, mutuals: [{ name: "Jordan Park", url: "https://jordan.example/" }] })).status).toBe(400);
    expect((await post({ owner: "nobody", dId: MAYA.id, mutuals: MUTUALS })).status).toBe(401);   // signed out
    expect((await post({ dId: MAYA.id, image: "data:text/plain;base64,AAAA" })).status).toBe(400);   // the #30 schema
    expect(registry.get("r_iso")!.snap.edges.filter(e => e.evidenceVia === "linkedin")).toEqual([]);
  });

  it("keeps a tap she already made", () => {
    const h = run("r_tap");
    h.snap.knows["nina-cho@x"] = { personId: "nina-cho@x", closeness: 3, at: 1 };
    const r = applyLinkedInMutuals(h, MAYA.id, MUTUALS);
    expect(h.snap.knows["nina-cho@x"].closeness).toBe(3);
    expect(r.tapped).toBe(1);
  });
});
