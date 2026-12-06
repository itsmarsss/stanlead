// D57: one person, several links, one network. Linking an identity resolves every owner key
// through owner_aliases and merges what was stored under it (closest closeness, receipts unioned,
// her LinkedIn graph), idempotently; the Goals summary reads her runs across identities.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listPeople, patchRow, savePerson, type CrmSave } from "./crm";
import { addNudge, canonicalOwner, db, liCounts, listRunsByOwner, putLiPeople, saveSnapshot, type CrmRow } from "./db";
import { resetEnvForTests } from "./env";
import { listGoals, summarizeRun } from "./goals";
import { resetLimitsForTests } from "./http";
import { claimKey, ownerKeyFor, recall, remember } from "./memory";
import { createSession } from "./auth/session";
import { identities, linkOwner, mergeRows, planMerge } from "./owners";
import { registry } from "./registry";
import { emptySnapshot } from "./testing/ctx";
import type { Path, RunSnapshot } from "./types";

const GH = "https://github.com/itsmarsss", LI = "https://www.linkedin.com/in/kennyxwu";
const GH_KEY = "web:github.com/itsmarsss", LI_KEY = "web:linkedin.com/in/kennyxwu";
const COLE = "https://www.linkedin.com/in/cole-ashworth-1a2b3c";
const save = (owner: string, person: CrmSave["person"], rest: Partial<CrmSave> = {}): CrmSave => ({ owner, person, ...rest });

beforeEach(() => { vi.stubEnv("MEMORY", "1"); resetEnvForTests(); });
afterEach(() => {
  resetLimitsForTests();
  registry.clear();
  db().exec("DELETE FROM known_people; DELETE FROM crm_evidence; DELETE FROM crm_nudges; DELETE FROM owner_aliases; DELETE FROM runs; DELETE FROM cards; DELETE FROM li_people; DELETE FROM li_links; DELETE FROM li_jobs;");
});

const row = (over: Partial<CrmRow> & Pick<CrmRow, "personKey" | "name">): CrmRow => ({ ownerKey: GH_KEY, source: "save", firstSeen: 1, lastSeen: 1, ...over });

describe("mergeRows / planMerge (pure)", () => {
  it("keeps the closest closeness, unions lists, and stays a suggestion only if both were", () => {
    const keep = row({ personKey: "cole", name: "Cole Ashworth", closeness: 1, tags: ["pm"], urls: [COLE], firstSeen: 5, lastSeen: 5, suggested: true });
    const other = row({ personKey: "cole2", name: "Cole Ashworth", closeness: 3, tags: ["PM", "waterloo"], urls: [`${COLE}/`], org: "Shopify", note: "met at a panel", wantToMeet: true, lastContact: 9, firstSeen: 2, lastSeen: 8 });
    expect(mergeRows(keep, other)).toEqual({
      ownerKey: GH_KEY, personKey: "cole", name: "Cole Ashworth", source: "save", firstSeen: 2, lastSeen: 8,
      closeness: 3, org: "Shopify", note: "met at a panel", urls: [COLE], tags: ["pm", "waterloo"], wantToMeet: true, lastContact: 9,
    });
  });

  it("merges by url first and re-keys a clash instead of overwriting someone else", () => {
    const into = [row({ personKey: "cole ashworth", name: "Cole Ashworth", urls: [COLE] }), row({ personKey: "paul neuhart", name: "Paul Neuhart", org: "Acme Corp" })];
    const from = [row({ ownerKey: LI_KEY, personKey: "x", name: "Cole Ashworth, MBA", urls: [COLE], closeness: 2 }),
      row({ ownerKey: LI_KEY, personKey: "paul neuhart", name: "Paul Neuhart", org: "Globex Industries" })];
    const plan = planMerge(GH_KEY, into, from);
    expect(plan.keys).toEqual(new Map([["x", "cole ashworth"], ["paul neuhart", "paul neuhart#2"]]));
    expect(plan.rows.map(r => [r.ownerKey, r.personKey, r.closeness])).toEqual([[GH_KEY, "cole ashworth", 2], [GH_KEY, "paul neuhart#2", undefined]]);
  });

  it("one lead found under two org spellings in two identities becomes one row (live, Dec 6)", () => {
    const into = [row({ personKey: "katy wallin@beast games prime video", name: "Katy Wallin", org: "Beast Games (Prime Video)", suggested: true, wantToMeet: true })];
    const from = [row({ ownerKey: LI_KEY, personKey: "katy wallin@mysticart", name: "Katy Wallin", org: "MysticArt Pictures (Beast Games, Amazon Prime/MrBeast Youtube)", suggested: true, wantToMeet: true })];
    expect(planMerge(GH_KEY, into, from).keys).toEqual(new Map([["katy wallin@mysticart", "katy wallin@beast games prime video"]]));
  });
});

describe("linkOwner", () => {
  it("resolves every owner key through the alias, merges the CRM and graph, and is idempotent", () => {
    // The web app saved Cole (knows a bit); the extension, under her LinkedIn link, saved him (knows well) and Paul.
    savePerson(GH_KEY, save(GH, { name: "Cole Ashworth", org: "Shopify", url: COLE }, { closeness: 1, tags: ["pm"] }), 1_000);
    savePerson(LI_KEY, save(LI, { name: "Cole Ashworth", headline: "Senior PM", url: `${COLE}/` }, { closeness: 3, tags: ["waterloo"] }), 2_000);
    savePerson(LI_KEY, save(LI, { name: "Paul Neuhart", url: "https://p.example/paul" }, { wantToMeet: true }), 2_000);
    addNudge({ ownerKey: LI_KEY, personKey: "paul neuhart", kind: "new_post", text: "Paul posted", url: "https://p.example/post", at: 3_000 });
    putLiPeople([{ ownerKey: LI_KEY, url: COLE, name: "Cole Ashworth", nameKey: "cole ashworth", degree: 1, seenAt: 1 },
      { ownerKey: LI_KEY, url: "https://www.linkedin.com/in/maya", name: "Maya Lee", nameKey: "maya lee", degree: 2, seenAt: 1 }], 100);
    putLiPeople([{ ownerKey: GH_KEY, url: "https://www.linkedin.com/in/maya", name: "Maya Lee", nameKey: "maya lee", degree: 3, seenAt: 2 }], 100);

    const r = linkOwner(GH, LI);
    expect(r).toEqual({ ok: true, canonical: GH_KEY, alias: LI_KEY, merged: 2 });
    expect(canonicalOwner(claimKey("linkedin.com/in/kennyxwu/")!)).toBe(GH_KEY);
    expect(claimKey(LI)).toBe(LI_KEY);   // the pure parser is unchanged
    expect(ownerKeyFor({ name: "Kenny", links: [LI] })).toBe(GH_KEY);   // a run started from her LinkedIn link
    expect(identities(LI_KEY)).toEqual({ canonical: GH_KEY, aliases: [LI_KEY] });

    const people = listPeople(GH_KEY);
    expect(people.map(p => p.name).sort()).toEqual(["Cole Ashworth", "Paul Neuhart"]);
    const cole = people.find(p => p.name === "Cole Ashworth")!;
    expect(cole).toMatchObject({ closeness: 3, org: "Shopify", headline: "Senior PM", tags: ["pm", "waterloo"], firstSeen: 1_000 });
    expect(cole.evidence.map(e => e.url).sort()).toEqual([COLE, `${COLE}/`]);   // both receipts kept
    expect(people.find(p => p.name === "Paul Neuhart")).toMatchObject({ wantToMeet: true, nudges: [{ text: "Paul posted" }] });
    expect(listPeople(LI_KEY)).toEqual([]);
    expect(liCounts(GH_KEY).byDegree).toEqual({ 1: 1, 2: 1, 3: 0 });   // Maya: the closest degree wins
    expect(liCounts(LI_KEY).byDegree).toEqual({ 1: 0, 2: 0, 3: 0 });

    const before = JSON.stringify(listPeople(GH_KEY));
    expect(linkOwner(GH, LI)).toEqual({ ok: true, canonical: GH_KEY, alias: LI_KEY, merged: 0 });
    expect(JSON.stringify(listPeople(GH_KEY))).toBe(before);
    // Either link now writes the one network.
    savePerson(canonicalOwner(LI_KEY), save(LI, { name: "Dana Ortiz", url: "https://d.example" }, { closeness: 2 }), 4_000);
    expect(listPeople(GH_KEY).map(p => p.name)).toContain("Dana Ortiz");
  });

  it("refuses its own key and bad links; a link with its own aliases brings them along", () => {
    expect(linkOwner(GH, "github.com/itsmarsss")).toMatchObject({ ok: false });
    expect(linkOwner(GH, "Kenny")).toMatchObject({ ok: false });
    expect(linkOwner(LI, "https://kenny.example")).toMatchObject({ ok: true, canonical: LI_KEY });
    expect(linkOwner(GH, LI)).toMatchObject({ ok: true, canonical: GH_KEY });
    expect(canonicalOwner("web:kenny.example")).toBe(GH_KEY);   // flat: no chains
    expect(identities(GH_KEY).aliases.sort()).toEqual(["web:kenny.example", LI_KEY]);
    // Linking back the other way is a no-op, not a cycle.
    expect(linkOwner(LI, GH)).toMatchObject({ ok: false });
  });

  it("taps from a run started under the old link land in the canonical network", () => {
    linkOwner(GH, LI);
    remember(LI_KEY, [{ name: "Jordan Park", closeness: 2 }], "tap");
    expect(recall(GH_KEY).map(k => k.name)).toEqual(["Jordan Park"]);
    expect(recall(LI_KEY).map(k => k.name)).toEqual(["Jordan Park"]);
  });
});

const snap = (id: string, owner: string, over: Partial<RunSnapshot> = {}): RunSnapshot =>
  ({ ...emptySnapshot({ name: "Kenny", links: [GH] }, "Get a chat with a PM at Shopify"), id, ownerKey: owner, ...over });

describe("goals", () => {
  it("lists her runs across linked identities, newest first, with the best path and its Path Card", () => {
    const path: Path = { id: "p1", kind: "direct", nodes: ["a", "b", "d"], edges: [], fit: 0.8, linkStrengths: [0.7], score: 0.71,
      weakest: { index: 0, label: "x" }, flags: [], why: "Cole worked with Maya" };
    const s1 = snap("r1", GH_KEY, { createdAt: 1, status: "completed", paths: [path],
      people: { a: { id: "a", name: "Kenny", aliases: [], handles: [], urls: [] }, b: { id: "b", name: "Cole Ashworth", aliases: [], handles: [], urls: [] },
        d: { id: "d", name: "Maya Lee", org: "Shopify", aliases: [], handles: [], urls: [] } },
      targets: [{ person: { id: "d", name: "Maya Lee", org: "Shopify", aliases: [], handles: [], urls: [] }, fit: 0.8, fitReason: "PM", sourceUrl: "https://s.example", sourceQuote: "q", named: false }] });
    saveSnapshot(s1);
    saveSnapshot(snap("r2", LI_KEY, { createdAt: 2, status: "researching", goal: "Find casting producers at MrBeast" }));
    saveSnapshot(snap("r3", "web:someone.else", { createdAt: 3 }));
    db().prepare("INSERT INTO cards (id, run_id, path_id, bridge_token, rung, payload, created_at) VALUES ('c1', 'r1', 'p1', 'secret', 'confirmed', '{}', 5)").run();

    expect(listRunsByOwner(GH_KEY, 10).map(s => s.id)).toEqual(["r1"]);
    linkOwner(GH, LI);
    expect(listRunsByOwner(GH_KEY, 10).map(s => s.id)).toEqual(["r2", "r1"]);

    const goals = listGoals(GH_KEY);
    expect(goals.map(g => [g.runId, g.stage])).toEqual([["r2", "active"], ["r1", "done"]]);
    expect(goals[1]).toMatchObject({
      targets: [{ name: "Maya Lee", org: "Shopify", fit: 0.8 }], paths: 1,
      best: { pathId: "p1", names: ["You", "Cole Ashworth", "Maya Lee"], cardUrl: "/c/c1" }, cards: [{ id: "c1", url: "/c/c1" }],
    });
    expect(JSON.stringify(goals)).not.toContain("secret");   // never the bridge token
  });

  it("a live run's status wins over the stored one", () => {
    const s = snap("r9", GH_KEY, { status: "researching" });
    saveSnapshot(s);
    registry.set("r9", { snap: { ...s, status: "ready" } } as never);
    expect(listGoals(GH_KEY)[0].status).toBe("ready");
    expect(summarizeRun({ ...s, status: "failed" }).stage).toBe("failed");
  });
});

describe("patchRow and the routes", () => {
  it("edits note, tags, closeness and met; a confirmation makes a suggestion hers", () => {
    const r = row({ personKey: "x", name: "Maya Lee", suggested: true, note: "Smart Scout lead", wantToMeet: true });
    expect(patchRow(r, { note: null, tags: ["Shopify", "shopify", "pm"] }, 7)).toEqual({ ...r, note: undefined, tags: ["Shopify", "pm"] });
    const met = patchRow(r, { contacted: true, closeness: 1 }, 7);
    expect(met).toMatchObject({ closeness: 1, lastContact: 7 });
    expect(met.suggested).toBeUndefined();
    expect(patchRow(met, { wantToMeet: false, contacted: false }, 8)).not.toHaveProperty("wantToMeet");
  });

  it("PATCH, aliases and goals answer for the signed-in phone (D67), with the CRM's CORS", async () => {
    const one = await import("../app/api/crm/people/[personKey]/route");
    const aliases = await import("../app/api/crm/aliases/route");
    const goals = await import("../app/api/crm/goals/route");
    const ext = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
    const PHONE = "+15550100177", ME = `sms:${PHONE}`;
    const { token } = createSession(PHONE);
    const req = (url: string, init: RequestInit & { anon?: boolean } = {}) => new Request(`http://localhost:3000${url}`, {
      ...init, headers: { "content-type": "application/json", "x-real-ip": "6.6.6.6", origin: ext, ...(init.anon ? {} : { authorization: `Bearer ${token}` }) },
    });
    const { personKey } = savePerson(LI_KEY, save(LI, { name: "Cole Ashworth", url: COLE }), 1);

    const linked = await aliases.POST(req("/api/crm/aliases", { method: "POST", body: JSON.stringify({ alias: LI }) }));
    expect(await linked.json()).toEqual({ ok: true, canonical: ME, alias: LI_KEY, merged: 1 });
    expect(linked.headers.get("access-control-allow-origin")).toBe(ext);
    expect((await aliases.POST(req("/api/crm/aliases", { method: "POST", body: JSON.stringify({ owner: GH }) }))).status).toBe(400);
    expect((await aliases.POST(req("/api/crm/aliases", { method: "POST", body: JSON.stringify({ alias: GH }), anon: true }))).status).toBe(401);
    expect(await (await aliases.GET(req("/api/crm/aliases"))).json()).toEqual({ canonical: ME, aliases: [LI_KEY], links: ["https://linkedin.com/in/kennyxwu"] });

    const params = { params: Promise.resolve({ personKey: encodeURIComponent(personKey) }) };
    const patched = await one.PATCH(req(`/api/crm/people/${personKey}`, { method: "PATCH", body: JSON.stringify({ owner: LI, note: "coffee in March", tags: ["pm"], contacted: true }) }), params);
    expect(await patched.json()).toMatchObject({ ok: true, person: { name: "Cole Ashworth", note: "coffee in March", tags: ["pm"] } });
    expect(listPeople(ME)[0].lastContact).toBeGreaterThan(0);
    expect((await one.PATCH(req("/api/crm/people/nobody", { method: "PATCH", body: JSON.stringify({ owner: GH, note: "x" }) }), { params: Promise.resolve({ personKey: "nobody" }) })).status).toBe(404);
    expect((await one.PATCH(req("/api/crm/people/x", { method: "PATCH", body: JSON.stringify({ owner: GH, closeness: 7 }) }), params)).status).toBe(400);

    saveSnapshot(snap("r1", LI_KEY));
    const g = await (await goals.GET(req(`/api/crm/goals?owner=${encodeURIComponent(GH)}`))).json() as { runs: { runId: string }[] };
    expect(g.runs.map(r => r.runId)).toEqual(["r1"]);
    expect((await goals.GET(req("/api/crm/goals", { anon: true }))).status).toBe(401);
  });
});
