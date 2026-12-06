// Smart Scout's server step (D53): the route's contract, and every finding verified before it's stored.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listPeople, savePerson, savedTargetsFrom } from "./crm";
import { checkFindings } from "./crm-agent";
import { db, listCrmRows, listKnown } from "./db";
import { resetEnvForTests } from "./env";
import { resetLimitsForTests } from "./http";
import { fakeNet, resetNet, stubKeys } from "./testing/fakeNet";
import { authForClaim } from "./testing/session";

const OWNER = "web:github.com/itsmarsss";
const CLAIM = "https://github.com/itsmarsss";
const POST_URL = "https://getsubmarine.com/blog/hallway-chat-shopify-flow-ecom";
const TEXT = [
  "Hallway chat: Shopify Flow for ecommerce teams.",
  "In this episode Paul Nuschke, Senior Product Manager at Shopify, sits down with Jane Roe, co-founder of Submarine, to talk about automating ecommerce operations.",
  "Unrelated notes from the show. ".repeat(30),
  "Rachel Mills is the Head of Casting & Talent at MrBeast and books every contestant on the channel.",
  "Some other people were also in the room.",
].join("\n");

// Signed in (D67) as the owner the body's old `owner` claim names; none: signed out.
const call = (body: unknown, origin?: string) => new Request("http://localhost:3000/api/crm/agent-step", {
  method: "POST", body: JSON.stringify(body),
  headers: { "content-type": "application/json", "x-real-ip": "7.7.7.7", ...(origin ? { origin } : {}), ...authForClaim("/", JSON.stringify(body)) },
});
const step = (over: Record<string, unknown> = {}) => ({
  owner: CLAIM, mission: "leads", task: { goal: "casting producers at MrBeast" },
  observation: { url: POST_URL, title: "Hallway chat", text: TEXT, links: [{ i: 0, text: "Our team", href: "https://getsubmarine.com/team" }, { i: 1, text: "Follow", href: "https://getsubmarine.com/x" }] },
  history: [], step: 2, ...over,
});

beforeEach(() => { vi.stubEnv("MEMORY", "1"); resetEnvForTests(); stubKeys(); });
afterEach(() => {
  resetNet();
  resetLimitsForTests();
  db().exec("DELETE FROM known_people; DELETE FROM crm_evidence; DELETE FROM crm_nudges;");
});

describe("checkFindings (D53)", () => {
  const f = (o: Record<string, unknown>) => ({ kind: "lead" as const, name: "Rachel Mills", quote: "Rachel Mills is the Head of Casting & Talent at MrBeast", ...o });
  it("keeps a lead only when its quote is on the page with the lead named beside it", () => {
    const r = checkFindings("leads", undefined, TEXT, [
      f({}),
      f({ quote: "Rachel Mills runs all casting at MrBeast and approves every brand deal." }),   // not on the page
      f({ name: "Mills" }),                                                                       // surname only
      f({ name: "Jimmy Donaldson" }),                                                             // not named there
      f({ kind: "connection" }),                                                                  // wrong mission
    ]);
    expect(r.ok.map(x => x.name)).toEqual(["Rachel Mills"]);
    expect(r.dropped.map(d => d.why)).toEqual(["quote not on the page", "not a full name", "a name isn't on the page near the quote", "a connection isn't part of this mission"]);
  });
  it("a connection needs both names by the quote (acceptEdge); a role must be about the saved person", () => {
    const paul = { name: "Paul Nuschke" };
    const quote = "Paul Nuschke, Senior Product Manager at Shopify, sits down with Jane Roe, co-founder of Submarine";
    expect(checkFindings("connections", paul, TEXT, [{ kind: "connection", name: "Jane Roe", quote }]).ok).toHaveLength(1);
    expect(checkFindings("connections", paul, TEXT, [{ kind: "connection", name: "Rachel Mills", quote: "Rachel Mills is the Head of Casting & Talent at MrBeast" }]).dropped[0].why)
      .toBe("names too far from the quote");
    expect(checkFindings("connections", paul, TEXT, [{ kind: "connection", name: "Paul Nuschke", quote }]).dropped[0].why).toBe("same person twice");
    expect(checkFindings("enrich", paul, TEXT, [{ kind: "role", name: "Paul Nuschke", org: "Shopify", quote }]).ok).toHaveLength(1);
    expect(checkFindings("enrich", paul, TEXT, [{ kind: "role", name: "Jane Roe", quote }]).dropped[0].why).toBe("not about Paul Nuschke");
  });
});

describe("POST /api/crm/agent-step", () => {
  it("returns the model's next action; links that act are never shown to the model", async () => {
    const net = fakeNet({ llm: () => ({ action: "open_link", index: 0, say: "Opening the team page" }) });
    const { POST } = await import("../app/api/crm/agent-step/route");
    const ext = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
    const res = await POST(call(step(), ext));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(ext);
    expect(await res.json()).toEqual({ action: { action: "open_link", index: 0, say: "Opening the team page" }, kept: [], dropped: [] });
    expect(net.llm).toHaveLength(1);
    expect(net.llm[0].model).toBe("test/fast");
    expect(net.llm[0].prompt).toContain("[0] Our team");
    expect(net.llm[0].prompt).not.toContain("[1] Follow");
    expect(net.pages).toEqual([]);   // the server never requests the page
  });

  it("stores a verified lead as someone she wants to meet, never as someone she knows; drops the unverified", async () => {
    fakeNet({ llm: () => ({ action: "record", findings: [
      { kind: "lead", name: "Rachel Mills", org: "MrBeast", title: "Head of Casting & Talent", quote: "Rachel Mills is the Head of Casting & Talent at MrBeast" },
      { kind: "lead", name: "Tyler Conklin", org: "MrBeast", title: "Producer", quote: "Tyler Conklin produces every MrBeast video." },
    ] }) });
    const { POST } = await import("../app/api/crm/agent-step/route");
    const out = await (await POST(call(step()))).json();
    expect(out.kept).toEqual([expect.objectContaining({ kind: "lead", name: "Rachel Mills", url: POST_URL, status: "saved" })]);
    expect(out.dropped).toEqual([{ kind: "lead", name: "Tyler Conklin", why: "quote not on the page" }]);
    const [rachel] = listPeople(OWNER);
    expect(rachel).toMatchObject({ name: "Rachel Mills", org: "MrBeast", headline: "Head of Casting & Talent", wantToMeet: true, suggested: true, source: "smart", urls: [POST_URL] });
    expect(rachel.closeness).toBeUndefined();
    expect(rachel.evidence).toEqual([expect.objectContaining({ via: "smart", url: POST_URL, quote: "Rachel Mills is the Head of Casting & Talent at MrBeast" })]);
    expect(listKnown(OWNER)).toEqual([]);                              // rule 2: never glows in a run
    expect(savedTargetsFrom(listCrmRows(OWNER), ["casting at MrBeast"])).toEqual([]);   // waits for her Save
    // Her Save (the existing route) turns the suggestion into a saved target.
    savePerson(OWNER, { owner: CLAIM, person: { name: "Rachel Mills", org: "MrBeast", url: POST_URL }, closeness: null, wantToMeet: true });
    expect(listPeople(OWNER)).toEqual([expect.objectContaining({ name: "Rachel Mills", wantToMeet: true })]);
    expect(listPeople(OWNER)[0].suggested).toBeUndefined();
  });

  it("stores a verified connection on both people; the new person is suggested, not known", async () => {
    const { personKey } = savePerson(OWNER, { owner: CLAIM, person: { name: "Paul Nuschke", org: "Shopify", url: POST_URL }, closeness: 2 });
    const quote = "Paul Nuschke, Senior Product Manager at Shopify, sits down with Jane Roe, co-founder of Submarine";
    fakeNet({ llm: () => ({ action: "record", findings: [
      { kind: "connection", name: "Jane Roe", otherName: "Paul Nuschke", org: "Submarine", title: "co-founder", quote },
      { kind: "connection", name: "Rachel Mills", otherName: "Paul Nuschke", quote: "Rachel Mills is the Head of Casting & Talent at MrBeast" },
    ] }) });
    const { POST } = await import("../app/api/crm/agent-step/route");
    const out = await (await POST(call(step({ mission: "connections", task: { personKey } })))).json();
    expect(out.kept).toEqual([expect.objectContaining({ kind: "connection", name: "Jane Roe", otherName: "Paul Nuschke", status: "saved" })]);
    expect(out.dropped).toEqual([{ kind: "connection", name: "Rachel Mills", why: "names too far from the quote" }]);
    const people = listPeople(OWNER);
    const jane = people.find(p => p.name === "Jane Roe")!;
    expect(jane).toMatchObject({ suggested: true, source: "smart", note: "publicly connected to Paul Nuschke", wantToMeet: false });
    expect(jane.closeness).toBeUndefined();
    expect(jane.evidence[0]).toMatchObject({ via: "smart", quote });
    expect(people.find(p => p.name === "Paul Nuschke")!.evidence.some(e => e.via === "smart" && e.quote === quote)).toBe(true);
    expect(people.some(p => p.name === "Rachel Mills")).toBe(false);
    expect(listKnown(OWNER).map(k => k.name)).toEqual(["Paul Nuschke"]);
  });

  it("a search step runs StanLead's own search and shows the model a results page; links are the result urls", async () => {
    const net = fakeNet({
      search: () => [
        { url: "https://www.linkedin.com/in/rachel-mills", title: "Rachel Mills - MrBeast | LinkedIn", text: "Rachel Mills. Head of Casting at MrBeast. Greenville, North Carolina." },
        { url: "https://example.com/mrbeast-casting", title: "Inside MrBeast's casting team", text: "Tyler Conklin is a casting producer at MrBeast who finds contestants for the channel." },
        { url: "https://rocketreach.co/rachel-mills", title: "Rachel Mills email", text: "Rachel Mills email and phone" },
      ],
      llm: () => ({ action: "open_link", index: 1, say: "Opening the casting article" }),
    });
    const { POST } = await import("../app/api/crm/agent-step/route");
    const res = await POST(call(step({ observation: undefined, search: "casting producers at MrBeast", step: 0 })));
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(net.queries).toHaveLength(1);
    expect(net.pages).toEqual([]);                                     // nothing fetched, nothing opened
    expect(out.action).toMatchObject({ action: "open_link", index: 1 });
    expect(out.page).toMatchObject({ title: "Search: casting producers at MrBeast", links: [
      { i: 0, text: "Rachel Mills - MrBeast | LinkedIn", href: "https://www.linkedin.com/in/rachel-mills" },
      { i: 1, text: "Inside MrBeast's casting team", href: "https://example.com/mrbeast-casting" },
    ] });                                                              // the data broker is blocked as in a run
    expect(out.page.text).toContain("[1] Inside MrBeast's casting team\nhttps://example.com/mrbeast-casting\nTyler Conklin is a casting producer at MrBeast");
    expect(out.page.text).toContain("(snippet only: this site isn't opened)");
    expect(net.llm[0].prompt).toContain("TITLE: Search: casting producers at MrBeast");
    expect(net.llm[0].prompt).toContain("[1] Inside MrBeast's casting team → https://example.com/mrbeast-casting");
    // The same search again (back to the results) is a cache hit: no second provider call.
    await POST(call(step({ observation: undefined, search: "casting producers at MrBeast" })));
    expect(net.queries).toHaveLength(1);
  });

  it("a finding on a results page is verified against the snippets; its evidence is the result's url, via smart-search", async () => {
    fakeNet({
      search: () => [
        { url: "https://www.linkedin.com/in/rachel-mills", title: "Rachel Mills - MrBeast | LinkedIn", text: "Rachel Mills is the Head of Casting at MrBeast. Greenville, North Carolina." },
        { url: "https://example.com/mrbeast-casting", title: "Inside MrBeast's casting team", text: "Tyler Conklin is a casting producer at MrBeast who finds contestants." },
      ],
      llm: () => ({ action: "record", findings: [
        { kind: "lead", name: "Rachel Mills", org: "MrBeast", title: "Head of Casting", quote: "Rachel Mills is the Head of Casting at MrBeast." },
        { kind: "lead", name: "Tyler Conklin", org: "MrBeast", quote: "Tyler Conklin runs every MrBeast casting call." },
      ] }),
    });
    const { POST } = await import("../app/api/crm/agent-step/route");
    const out = await (await POST(call(step({ observation: undefined, search: "casting producers at MrBeast" })))).json();
    expect(out.kept).toEqual([expect.objectContaining({ kind: "lead", name: "Rachel Mills", url: "https://www.linkedin.com/in/rachel-mills", status: "saved" })]);
    expect(out.dropped).toEqual([{ kind: "lead", name: "Tyler Conklin", why: "quote not on the page" }]);
    const [rachel] = listPeople(OWNER);
    expect(rachel).toMatchObject({ name: "Rachel Mills", wantToMeet: true, suggested: true, source: "smart", urls: ["https://www.linkedin.com/in/rachel-mills"] });
    expect(rachel.evidence).toEqual([expect.objectContaining({ via: "smart-search", url: "https://www.linkedin.com/in/rachel-mills", quote: "Rachel Mills is the Head of Casting at MrBeast." })]);
  });

  it("rejects bad bodies, private urls, unknown people and other owners", async () => {
    fakeNet({ llm: () => ({ action: "done", reason: "x" }) });
    const { POST, OPTIONS } = await import("../app/api/crm/agent-step/route");
    expect((await POST(call(step({ observation: { url: "http://127.0.0.1/admin", title: "", text: "x", links: [] } })))).status).toBe(400);
    expect((await POST(call(step({ observation: { url: "file:///etc/passwd", title: "", text: "x", links: [] } })))).status).toBe(400);
    expect((await POST(call(step({ mission: "leads", task: {} })))).status).toBe(400);
    expect((await POST(call(step({ mission: "connections", task: { personKey: "nobody" } })))).status).toBe(404);
    expect((await POST(call(step({ owner: "nobody" })))).status).toBe(401);   // signed out
    expect((await POST(call(step({ mission: "buy" })))).status).toBe(400);
    expect((await POST(call(step({ search: "both at once" })))).status).toBe(400);              // observation or search, not both
    expect((await POST(call(step({ observation: undefined })))).status).toBe(400);
    const big = new Request("http://localhost:3000/api/crm/agent-step", { method: "POST", body: "{}", headers: { "content-type": "application/json", "content-length": String(100 * 1024) } });
    expect((await POST(big)).status).toBe(413);
    expect(OPTIONS(new Request("http://localhost:3000/api/crm/agent-step", { method: "OPTIONS", headers: { origin: "chrome-extension://abc" } })).status).toBe(204);
  });

  it("a failed model call ends the task instead of guessing", async () => {
    fakeNet({ llm: () => undefined });
    const { POST } = await import("../app/api/crm/agent-step/route");
    const out = await (await POST(call(step()))).json();
    expect(out.action.action).toBe("done");
    expect(listPeople(OWNER)).toEqual([]);
  });
});

import { sameNameRelatedOrg, shortOrg } from "./crm-agent";
describe("lead dedupe across org spellings (live, Dec 6)", () => {
  const row = { personKey: "katy wallin@beast games prime video", name: "Katy Wallin", org: "Beast Games (Prime Video)" } as never;
  it("keeps the org name before a bracket", () => {
    expect(shortOrg("MysticArt Pictures (Beast Games, Amazon Prime/MrBeast Youtube)")).toBe("MysticArt Pictures");
    expect(shortOrg("Shopify")).toBe("Shopify");
  });
  it("matches the same full name at a related org, never a different org or a surname", () => {
    expect(sameNameRelatedOrg([row], "Katy Wallin", "MysticArt Pictures (Beast Games, Amazon Prime/MrBeast Youtube)")).toBe(row);
    expect(sameNameRelatedOrg([row], "Katy Wallin", "Shopify")).toBeUndefined();
    expect(sameNameRelatedOrg([row], "Wallin", "Beast Games")).toBeUndefined();
  });
});
