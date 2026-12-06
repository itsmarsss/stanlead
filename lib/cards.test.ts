// Path Card API (#21): create and look up (D25), the public card never leaking the token or
// `toB`, the vouch flow climbing the ladder, audio limits and Range, and the pure helpers.
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as audioGET } from "../app/api/cards/[id]/audio/route";
import { POST as acceptPOST } from "../app/api/cards/[id]/accept/route";
import { GET as cardGET } from "../app/api/cards/[id]/route";
import { POST as vouchPOST } from "../app/api/cards/[id]/vouch/route";
import { GET as lookupGET, POST as createPOST } from "../app/api/cards/route";
import { DEMO_TAPS, GOAL, PROFILE, world } from "../eval/fixtures/research/world";
import { companyProof, creatorOf, freezePayload, isCardError, parseRange, rungAfterVouch, tokenOk } from "./cards";
import { db, saveSnapshot } from "./db";
import { resetEnvForTests } from "./env";
import { loadCard } from "./mock/fixtures";
import { registry } from "./registry";
import { applyKnow, createRun, phase2, startOrReplay } from "./runner";
import { PublicCardSchema } from "./schemas";
import { emptySnapshot } from "./testing/ctx";
import { fakeNet, resetNet, stubKeys } from "./testing/fakeNet";
import type { Edge, Path, RunSnapshot } from "./types";

const BASE = "http://cards.test";
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const TO_B = "Hey Jordan, would you be up for introducing me to Maya at Glow Recipe?";

let dataDir: string;
beforeEach(() => {
  dataDir = mkdtempSync(path.join(tmpdir(), "bridge-cards-"));
  vi.stubEnv("DATA_DIR", dataDir);
  vi.stubEnv("PUBLIC_BASE_URL", BASE);
  vi.stubEnv("ALLOW_MOCK", "1");
  resetEnvForTests();
});
afterEach(() => {
  resetNet();
  registry.clear();
  db().exec("DELETE FROM runs; DELETE FROM run_events; DELETE FROM cards; DELETE FROM vouches;");
  rmSync(dataDir, { recursive: true, force: true });
});

// A completed run with one ranked path and its messages, built from the demo card fixture.
async function completedRun(id = "r_src", extra: Partial<RunSnapshot> = {}): Promise<RunSnapshot> {
  const c = await loadCard();
  const snap: RunSnapshot = {
    ...emptySnapshot({ name: "Kay Brooks", about: "beauty creator", links: [] }, "Get a skincare brand deal"),
    id, status: "completed",
    normalized: {
      aboutA: c.a.about, goal: { intent: "Land a paid skincare brand deal", domain: "beauty", constraints: [] },
      aliases: [], handles: [], orgs: [], isCreator: true, styleSamples: [], bookingUrl: c.a.bookingUrl,
    },
    people: c.people, paths: [c.path],
    messages: { [c.path.id]: { toB: TO_B, forwardable: c.forwardable, toD: c.toD, talkingPoints: { withB: ["Creator Week"], withD: c.talkingPointsWithD }, style: "mine" } },
    ...extra,
  };
  saveSnapshot(snap);
  return snap;
}

const post = (url: string, body: unknown) => new Request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
const create = (runId: string, pathId: string) => createPOST(post(`${BASE}/api/cards`, { runId, pathId }));
const getCard = (id: string, k?: string) => cardGET(new Request(`${BASE}/api/cards/${id}${k ? `?k=${k}` : ""}`), params(id));
const tokenOf = (bridgeUrl: string) => new URL(bridgeUrl).searchParams.get("k")!;

function vouchReq(id: string, fields: Record<string, string | undefined>, audio?: { bytes: Uint8Array<ArrayBuffer>; type: string }) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) form.set(k, v);
  if (audio) form.set("audio", new Blob([audio.bytes], { type: audio.type }), "vouch");
  return vouchPOST(new Request(`${BASE}/api/cards/${id}/vouch`, { method: "POST", body: form }), params(id));
}
const audioBytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => i % 251);

async function newCard() {
  const snap = await completedRun();
  const res = await create(snap.id, snap.paths![0].id);
  const links = await res.json() as { id: string; bridgeUrl: string; targetUrl: string };
  return { snap, links, k: tokenOf(links.bridgeUrl) };
}

describe("POST /api/cards", () => {
  it("creates a card with a 10-char id, a 32-hex token and absolute links; again returns the same card", async () => {
    const snap = await completedRun();
    const res = await create(snap.id, snap.paths![0].id);
    expect(res.status).toBe(201);
    const links = await res.json();
    expect(links.id).toMatch(/^[A-Za-z0-9_-]{10}$/);
    expect(links.bridgeUrl).toBe(`${BASE}/c/${links.id}?k=${tokenOf(links.bridgeUrl)}`);
    expect(tokenOf(links.bridgeUrl)).toMatch(/^[0-9a-f]{32}$/);
    expect(links.targetUrl).toBe(`${BASE}/c/${links.id}`);

    const again = await create(snap.id, snap.paths![0].id);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(links);
    expect(db().prepare("SELECT COUNT(*) AS n FROM cards").get()).toEqual({ n: 1 });
  });

  it("freezes the payload: a later re-rank doesn't change the card", async () => {
    const { snap, links } = await newCard();
    saveSnapshot({ ...snap, paths: [{ ...snap.paths![0], why: "re-ranked" }], messages: { [snap.paths![0].id]: { ...snap.messages[snap.paths![0].id], toD: "changed" } } });
    const card = await (await getCard(links.id)).json();
    expect(card.path.why).not.toBe("re-ranked");
    expect(card.toD).not.toBe("changed");
    expect(card.rung).toBe("confirmed");
    expect(card.goal).toBe("Land a paid skincare brand deal");
    expect(card.a).toEqual({ name: "Kay Brooks", about: "Beauty creator, 40k on YouTube", bookingUrl: "https://stan.example/kaybeauty/call" });
    expect(Object.keys(card.people).sort()).toEqual([...snap.paths![0].nodes].sort());
  });

  it("400s on a bad body, 404s on an unknown run or path, 409s when the messages aren't written", async () => {
    const snap = await completedRun();
    expect((await createPOST(post(`${BASE}/api/cards`, { runId: snap.id }))).status).toBe(400);
    expect((await createPOST(post(`${BASE}/api/cards`, { runId: snap.id, pathId: "p", extra: 1 }))).status).toBe(400);
    expect((await createPOST(post(`${BASE}/api/cards`, "{not json"))).status).toBe(400);
    const unknownRun = await create("r_nope", "p");
    expect(unknownRun.status).toBe(404);
    expect(await unknownRun.json()).toEqual({ error: "Run not found" });
    expect((await create(snap.id, "p_nope")).status).toBe(404);
    await completedRun("r_nomsg", { messages: {} });
    const noMsg = await create("r_nomsg", snap.paths![0].id);
    expect(noMsg.status).toBe(409);
    expect((await noMsg.json()).error).toMatch(/messages/);
  });

  it("uses the generic messages when only those exist", async () => {
    const c = await loadCard();
    await completedRun("r_gen", { messages: { [`${c.path.id}#generic`]: { toD: "generic opener", talkingPoints: { withB: [], withD: [] }, style: "generic" } } });
    const { id } = await (await create("r_gen", c.path.id)).json();
    expect((await (await getCard(id)).json()).toD).toBe("generic opener");
  });
});

describe("D45: the media kit", () => {
  const edge = (id: string, extra: Partial<Edge> = {}): Edge => ({
    id, from: "maya-lee@glow-recipe", to: "jordan-park@x", relation: "collaborated",
    evidenceUrl: `https://creatorweek.example/${id}`, evidenceQuote: "Panel with Maya Lee and Jordan Park",
    evidenceVia: "page", pageDate: "2025-06-02", confidence: 0.8, foundVia: [], ...extra,
  });
  const STAN = "https://stan.store/kaybeauty";

  // Kay's run with offers, one verified B–D edge, one edge the path carries but snap.edges
  // doesn't (a memory edge), and a place she shares with Maya and one she shares with someone else.
  async function mediaKitRun(extra: Partial<RunSnapshot> = {}) {
    const base = await completedRun("r_kit");
    const verified = edge("e_ok");
    const p = { ...base.paths![0], edges: [verified, edge("mem_1", { evidenceUrl: "", evidenceVia: "memory" }), edge("e_gone")] };
    const snap: RunSnapshot = {
      ...base, paths: [p], edges: [verified, edge("e_other", { evidenceUrl: "https://elsewhere.example/x" })],
      profile: { name: "Kay Brooks", about: "beauty creator", links: ["https://linktr.ee/kay"] },
      normalized: {
        ...base.normalized!, handles: ["@kaybeauty"], bookingUrl: `${STAN}`, platforms: ["YouTube", "TikTok"],
        offers: [
          { title: "Free Starter Guide", kind: "freebie" },
          { title: "Oily Skin Routine Course", kind: "course", price: "$49", url: `${STAN}/p/oily-skin-routine-course` },
          { title: "1:1 Routine Call", kind: "coaching", price: "$35" },
          { title: "Brand Kit", kind: "digital product", price: "$15" },
        ],
        audience: " people with oily, acne-prone skin ",
      },
      places: {
        found: {},
        shared: [
          { personId: "maya-lee@glow-recipe", place: { name: "Creator Week 2025", type: "event" }, aQuote: "Kay spoke", theirQuote: "Maya spoke", urls: ["https://kay.example/cw", "https://creatorweek.example/maya"] },
          { personId: "jordan-park@x", place: { name: "VidCon", type: "event" }, aQuote: "Kay", theirQuote: "Jordan", urls: ["https://kay.example/vc", "https://vidcon.example/j"] },
        ],
      },
      ...extra,
    };
    saveSnapshot(snap);
    return snap;
  }

  it("builds the creator block from the run: offers (3, freebies last), store, audience, platforms", async () => {
    const snap = await mediaKitRun();
    const c = creatorOf(snap, snap.paths![0]);
    expect(c).toEqual({
      name: "Kay Brooks", handle: "@kaybeauty", bookingUrl: STAN, storeUrl: STAN,
      offers: [
        { title: "Oily Skin Routine Course", kind: "course", price: "$49" },
        { title: "1:1 Routine Call", kind: "coaching", price: "$35" },
        { title: "Brand Kit", kind: "digital product", price: "$15" },
      ],
      audience: "people with oily, acne-prone skin", platforms: ["YouTube", "TikTok"],
      proof: [
        { label: "Maya Lee and Jordan Park: collab (creatorweek.example)", url: "https://creatorweek.example/e_ok" },
        { label: "Kay Brooks and Maya Lee: both at Creator Week 2025", url: "https://kay.example/cw" },
      ],
    });
  });

  it("proof only holds verified edges on the path and places shared with D", async () => {
    const snap = await mediaKitRun();
    const { proof } = creatorOf(snap, snap.paths![0]);
    const verifiedUrls = new Set([...snap.edges.map(e => e.evidenceUrl), ...snap.places!.shared.filter(s => s.personId === "maya-lee@glow-recipe").map(s => s.urls[0])]);
    for (const x of proof) expect(verifiedUrls.has(x.url)).toBe(true);
    const urls = proof.map(x => x.url);
    expect(urls).not.toContain("https://creatorweek.example/e_gone");   // on the path, not in snap.edges
    expect(urls).not.toContain("https://elsewhere.example/x");          // verified, not on the path
    expect(urls).not.toContain("https://kay.example/vc");               // shared with B, not D
  });

  it("a run with no offers has no creator.offers, and a bare run still gets a name and empty proof", async () => {
    const snap = await completedRun("r_bare");
    const c = creatorOf(snap, snap.paths![0]);
    expect(c.offers).toBeUndefined();
    expect(c.audience).toBeUndefined();
    expect(c).toMatchObject({ name: "Kay Brooks", proof: [] });
    const payload = freezePayload(snap, snap.paths![0].id);
    expect(isCardError(payload) ? undefined : payload.creator?.offers).toBeUndefined();
  });

  it("the card API serves the frozen block on both the bridge and the target view", async () => {
    const snap = await mediaKitRun();
    const { id, bridgeUrl } = await (await create(snap.id, snap.paths![0].id)).json();
    saveSnapshot({ ...snap, normalized: { ...snap.normalized!, offers: [] } });
    const target = await (await getCard(id)).json();
    const bridge = await (await getCard(id, tokenOf(bridgeUrl))).json();
    expect(PublicCardSchema.safeParse(target).success).toBe(true);
    expect(target.creator).toEqual(creatorOf(snap, snap.paths![0]));
    expect(bridge.creator).toEqual(target.creator);
    expect(target.creator.offers).toHaveLength(3);
  });
});

describe("proof on a company path (the real demo card zcbf-LQGr0)", () => {
  // Inputs from run r_dbbaeb5f713f: Kenny Wu → Nicolas Grasset (tapped) → Leonice Cheung, both at
  // Shopify. The card had proof: [] because the path has no edges and nothing was shared.
  const POST = "https://www.linkedin.com/posts/paul-nuschke-11a6a34_product-careers-internships-and-jobs-activity-7387914975073431552-kFMd";
  const LEONICE_POST = "https://www.linkedin.com/posts/leonicecheung_shopify-coverletters-activity-6476851642661769216-jcld";
  const orgEvidence = { url: POST, quote: "Work with Nicolas Grasset on our analytics product and how we enable developers to leverage it for great merchant experiences." };
  const path: Path = {
    id: "p_nicolas-grasset_leonice-cheung", kind: "company", nodes: ["a", "nicolas-grasset", "leonice-cheung"], edges: [], orgEvidence,
    fit: 0.75, linkStrengths: [0.7, 0.12], score: 0.09, weakest: { index: 1, label: "Nicolas and Leonice are both at Shopify, a large organisation" }, flags: [], why: "",
  };
  const kenny = (extra: Partial<RunSnapshot> = {}): RunSnapshot => ({
    ...emptySnapshot({ name: "Kenny Wu", about: "Waterloo CS/BBA double degree student", links: ["https://github.com/itsmarsss"] }, "Get a 20-minute chat with a product manager at Shopify"),
    people: {
      a: { id: "a", name: "Kenny Wu", aliases: ["itsmarsss", "Kenny"], handles: ["@itsmarsss"], urls: ["https://github.com/itsmarsss"] },
      "nicolas-grasset": { id: "nicolas-grasset", name: "Nicolas Grasset", aliases: [], handles: [], urls: [POST], org: "Shopify", orgEvidence },
      "leonice-cheung": { id: "leonice-cheung", name: "Leonice Cheung", aliases: [], handles: [], urls: ["https://ca.linkedin.com/in/leonicecheung"], headline: "Product Manager, Talent", org: "Shopify" },
      "paul-nuschke": { id: "paul-nuschke", name: "Paul Nuschke", aliases: [], handles: [], urls: ["https://unofficialshopifypodcast.com/episodes/shopify-flow-pmflpn67"], headline: "Senior Product Lead", org: "Shopify" },
    },
    paths: [path],
    places: {
      found: {
        a: [
          { name: "University of Waterloo", type: "school", quote: "University of Waterloo CS/BBA", url: "https://devpost.com/kennyxwu" },
          { name: "University of Waterloo", type: "school", quote: "University of Waterloo CS/BBA", url: "https://devpost.com/software/aloso" },
          { name: "BorderHacks 2021", type: "event", quote: "BorderHacks 2021 Winner Best Unfinished Hack", url: "https://devpost.com/software/aloso" },
          { name: "Waterloo", type: "school", quote: "Waterloo CS/BBA double degree student", url: "", fromProfile: true },
        ],
      },
      shared: [],
    },
    ...extra,
  });

  it("adds the org evidence that puts B at D's org and A's own checked places, each with its url", () => {
    expect(creatorOf(kenny(), path).proof).toEqual([
      { label: "Nicolas works at Shopify (Paul Nuschke's post)", url: POST },
      { label: "Kenny Wu: University of Waterloo CS/BBA (devpost.com)", url: "https://devpost.com/kennyxwu" },
      { label: "Kenny Wu: BorderHacks 2021 Winner Best Unfinished Hack (devpost.com)", url: "https://devpost.com/software/aloso" },
    ]);
  });

  it("a school shared from A's own words cites the target's checked page; A's own words are never a proof url", () => {
    const shared = { personId: "leonice-cheung", place: { name: "Waterloo", type: "school" as const }, aQuote: "Waterloo CS/BBA double degree student", theirQuote: "…the Working Centre in Waterloo…", urls: ["", LEONICE_POST] };
    const { proof } = creatorOf(kenny({ places: { ...kenny().places!, shared: [shared] } }), path);
    expect(proof).toContainEqual({ label: "Kenny Wu and Leonice Cheung: both at Waterloo", url: LEONICE_POST });
    expect(proof.every(x => /^https:\/\//.test(x.url))).toBe(true);
  });

  it("no org proof for an import row, an unknown author falls back to the domain", () => {
    expect(companyProof(kenny(), { ...path, orgEvidence: { ...orgEvidence, url: "", via: "import" } })).toBeUndefined();
    const s = kenny();
    delete s.people["paul-nuschke"];
    expect(companyProof(s, path)).toEqual({ label: "Nicolas works at Shopify (linkedin.com)", url: POST });
    expect(companyProof(s, { ...path, kind: "direct" })).toBeUndefined();
  });
});

describe("D25: cards follow replays", () => {
  it("a replay gets the source's card; a card made on a replay is found from the source", async () => {
    const src = await completedRun("r_src");
    const pathId = src.paths![0].id;
    await completedRun("r_rep", { sourceRunId: "r_src" });
    const a = await (await create("r_src", pathId)).json();
    const fromReplay = await create("r_rep", pathId);
    expect(fromReplay.status).toBe(200);
    expect(await fromReplay.json()).toEqual(a);
    const look = await lookupGET(new Request(`${BASE}/api/cards?runId=r_rep&pathId=${pathId}`));
    expect(await look.json()).toEqual(a);

    db().exec("DELETE FROM cards");
    await completedRun("r_rep2", { sourceRunId: "r_src" });
    const b = await (await create("r_rep2", pathId)).json();
    expect(await (await create("r_src", pathId)).json()).toEqual(b);
    expect(await (await create("r_rep", pathId)).json()).toEqual(b);     // every replay shares it
  });

  it("on the fake world: a replay with the same taps gets the live run's card and its vouch", async () => {
    stubKeys();
    vi.stubEnv("REPLAY_SPEED", "0.01");
    vi.stubEnv("DATA_DIR", dataDir);
    vi.stubEnv("PUBLIC_BASE_URL", BASE);
    resetEnvForTests();
    fakeNet(world);
    const tap = (h: ReturnType<typeof createRun>) => {
      for (const [name, t] of Object.entries(DEMO_TAPS)) {
        const id = Object.values(h.snap.people).find(p => p.name === name)!.id;
        expect(applyKnow(h, { personId: id, ...t })).toEqual({ ok: true });
      }
    };
    const live = createRun(PROFILE, GOAL);
    await live.phase1Done; tap(live); await phase2(live);
    const pathId = live.snap.paths![0].id;
    const card = await (await create(live.snap.id, pathId)).json();
    expect((await vouchReq(card.id, { k: tokenOf(card.bridgeUrl), level: "intro" })).status).toBe(200);

    const rep = (await startOrReplay({ profile: PROFILE, goal: GOAL }))!;
    await rep.phase1Done; tap(rep); await phase2(rep);
    expect(rep.snap.sourceRunId).toBe(live.snap.id);
    const again = await create(rep.snap.id, pathId);
    expect(await again.json()).toEqual(card);
    expect((await (await getCard(card.id)).json()).rung).toBe("vouched");
  });
});

describe("GET /api/cards/:id", () => {
  it("the target view has no token, no toB and bridge: false; a valid k adds toB and bridge: true", async () => {
    const { links, k } = await newCard();
    const res = await getCard(links.id);
    const text = await res.text();
    expect(text).not.toContain(k);
    expect(text).not.toContain(TO_B);
    const pub = JSON.parse(text);
    expect(pub.bridge).toBe(false);
    expect(pub).not.toHaveProperty("toB");
    expect(PublicCardSchema.safeParse(pub).success).toBe(true);

    const wrong = await (await getCard(links.id, "0".repeat(32))).json();
    expect(wrong.bridge).toBe(false);
    expect(wrong).not.toHaveProperty("toB");

    const bridgeText = await (await getCard(links.id, k)).text();
    expect(bridgeText).not.toContain(k);
    const bridge = JSON.parse(bridgeText);
    expect(bridge).toMatchObject({ bridge: true, toB: TO_B });
    expect(PublicCardSchema.safeParse(bridge).success).toBe(true);
  });

  it("404s an unknown card as JSON", async () => {
    const res = await getCard("nope123456");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Card not found" });
  });

  it("serves the mock card as `demo` only when ALLOW_MOCK=1", async () => {
    const demo = await (await getCard("demo")).json();
    expect(demo).toMatchObject({ id: "demo", bridge: false });
    expect((await (await getCard("demo", "demo")).json()).bridge).toBe(true);
    vi.stubEnv("ALLOW_MOCK", "0"); resetEnvForTests();
    expect((await getCard("demo")).status).toBe(404);
  });
});

describe("the owner's edits on the card", () => {
  const edit = (runId: string, pathId: string, edits: unknown) => createPOST(post(`${BASE}/api/cards`, { runId, pathId, edits }));

  it("a new card freezes the edited text; blank fields keep the run's", async () => {
    const snap = await completedRun();
    const pathId = snap.paths![0].id;
    const { id, bridgeUrl } = await (await edit(snap.id, pathId, { toD: "  My own note  ", forwardable: "Fwd text", toB: "Hi B" })).json();
    const card = await (await getCard(id)).json();
    expect(card).toMatchObject({ toD: "My own note", forwardable: "Fwd text" });
    expect(card.toB).toBeUndefined();
    expect((await (await getCard(id, tokenOf(bridgeUrl))).json()).toB).toBe("Hi B");
    expect((await edit(snap.id, pathId, { toD: "" })).status).toBe(400);
    expect((await edit(snap.id, pathId, { toD: "x", extra: "y" })).status).toBe(400);
  });

  it("an existing card takes edits until someone vouches on it", async () => {
    const { snap, links, k } = await newCard();
    const pathId = snap.paths![0].id;
    const again = await edit(snap.id, pathId, { toD: "Edited after create" });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(links);
    expect((await (await getCard(links.id)).json()).toD).toBe("Edited after create");
    await vouchReq(links.id, { k, level: "intro" });
    await edit(snap.id, pathId, { toD: "Too late" });
    expect((await (await getCard(links.id)).json()).toD).toBe("Edited after create");
  });
});

describe("vouch and accept", () => {
  it("climbs Confirmed → Vouched → Accepted, with the audio stored and streamed", async () => {
    const { links, k } = await newCard();
    const v = await vouchReq(links.id, { k, level: "intro" }, { bytes: audioBytes(5000), type: "audio/webm;codecs=opus" });
    expect(v.status).toBe(200);
    const vc = await v.json();
    expect(vc).toMatchObject({ rung: "vouched", bridge: true, vouch: { level: "intro", hasAudio: true } });
    expect(readdirSync(path.join(dataDir, "audio"))).toEqual([`${links.id}.webm`]);

    const target = await (await getCard(links.id)).json();
    expect(target).toMatchObject({ rung: "vouched", vouch: { level: "intro", hasAudio: true }, bridge: false });

    const acc = await acceptPOST(new Request(`${BASE}/api/cards/${links.id}/accept`, { method: "POST" }), params(links.id));
    expect(await acc.json()).toEqual({ bookingUrl: "https://stan.example/kaybeauty/call" });
    const done = await (await getCard(links.id)).json();
    expect(done.rung).toBe("accepted");
    expect(done.acceptedAt).toBeGreaterThan(0);

    // A later vouch never drops an accepted card back down.
    await vouchReq(links.id, { k, level: "not_now" });
    expect((await (await getCard(links.id)).json()).rung).toBe("accepted");
  });

  it("Advice only and Not now record the level and stay Confirmed; re-vouching replaces the audio", async () => {
    const { links, k } = await newCard();
    await vouchReq(links.id, { k, level: "mention" }, { bytes: audioBytes(100), type: "audio/mp4" });
    expect(readdirSync(path.join(dataDir, "audio"))).toEqual([`${links.id}.m4a`]);
    const res = await vouchReq(links.id, { k, level: "advice" });
    expect(await res.json()).toMatchObject({ rung: "confirmed", vouch: { level: "advice", hasAudio: false } });
    expect(readdirSync(path.join(dataDir, "audio"))).toEqual([]);
  });

  it("403s a wrong token, 400s a missing token or bad level, 404s an unknown card", async () => {
    const { links, k } = await newCard();
    const wrong = await vouchReq(links.id, { k: "f".repeat(32), level: "intro" });
    expect(wrong.status).toBe(403);
    expect(await wrong.json()).toHaveProperty("error");
    expect((await vouchReq(links.id, { level: "intro" })).status).toBe(400);
    expect((await vouchReq(links.id, { k, level: "yes please" })).status).toBe(400);
    expect((await vouchReq("nope123456", { k, level: "intro" })).status).toBe(404);
    const acc = await acceptPOST(new Request(`${BASE}/api/cards/nope123456/accept`, { method: "POST" }), params("nope123456"));
    expect(acc.status).toBe(404);
    expect((await (await getCard(links.id)).json()).rung).toBe("confirmed");
  });

  it("rejects audio over 2 MB (413), of the wrong type (415) or empty (400), and stores nothing", async () => {
    const { links, k } = await newCard();
    expect((await vouchReq(links.id, { k, level: "intro" }, { bytes: audioBytes(2 * 1024 * 1024 + 1), type: "audio/webm" })).status).toBe(413);
    expect((await vouchReq(links.id, { k, level: "intro" }, { bytes: audioBytes(10), type: "video/webm" })).status).toBe(415);
    expect((await vouchReq(links.id, { k, level: "intro" }, { bytes: audioBytes(10), type: "text/plain" })).status).toBe(415);
    expect((await vouchReq(links.id, { k, level: "intro" }, { bytes: new Uint8Array(0), type: "audio/ogg" })).status).toBe(400);
    expect((await vouchReq(links.id, { k, level: "intro" }, { bytes: audioBytes(2 * 1024 * 1024), type: "audio/mpeg" })).status).toBe(200);
    expect(readdirSync(path.join(dataDir, "audio"))).toEqual([`${links.id}.mp3`]);
  });

  it("serves the audio with Range: 200 whole, 206 with Content-Range, 416 past the end", async () => {
    const { links, k } = await newCard();
    const bytes = audioBytes(1000);
    await vouchReq(links.id, { k, level: "intro" }, { bytes, type: "audio/mp4" });
    const get = (range?: string) => audioGET(new Request(`${BASE}/api/cards/${links.id}/audio`, range ? { headers: { Range: range } } : {}), params(links.id));

    const whole = await get();
    expect(whole.status).toBe(200);
    expect(whole.headers.get("content-type")).toBe("audio/mp4");
    expect(whole.headers.get("accept-ranges")).toBe("bytes");
    expect(new Uint8Array(await whole.arrayBuffer())).toEqual(bytes);

    const first = await get("bytes=0-1");
    expect(first.status).toBe(206);
    expect(first.headers.get("content-range")).toBe("bytes 0-1/1000");
    expect(first.headers.get("content-length")).toBe("2");
    expect(Array.from(new Uint8Array(await first.arrayBuffer()))).toEqual([0, 1]);

    const tail = await get("bytes=990-");
    expect(tail.headers.get("content-range")).toBe("bytes 990-999/1000");
    const past = await get("bytes=5000-");
    expect(past.status).toBe(416);
    expect(past.headers.get("content-range")).toBe("bytes */1000");

    expect((await audioGET(new Request(`${BASE}/api/cards/nope123456/audio`), params("nope123456"))).status).toBe(404);
  });

  it("the demo card answers a vouch with its bridge token and refuses one without", async () => {
    expect((await vouchReq("demo", { k: "demo", level: "mention" })).status).toBe(200);
    expect((await vouchReq("demo", { k: "nope", level: "mention" })).status).toBe(403);
  });
});

describe("pure helpers", () => {
  it("rungAfterVouch", () => {
    expect(rungAfterVouch("confirmed", "intro")).toBe("vouched");
    expect(rungAfterVouch("confirmed", "mention")).toBe("vouched");
    expect(rungAfterVouch("confirmed", "advice")).toBe("confirmed");
    expect(rungAfterVouch("vouched", "not_now")).toBe("confirmed");
    expect(rungAfterVouch("accepted", "not_now")).toBe("accepted");
  });

  it("tokenOk", () => {
    const t = "a".repeat(32);
    expect(tokenOk(t, t)).toBe(true);
    expect(tokenOk(t, "a".repeat(31))).toBe(false);
    expect(tokenOk(t, "b".repeat(32))).toBe(false);
    expect(tokenOk(t, undefined)).toBe(false);
    expect(tokenOk(t, "")).toBe(false);
  });

  it("parseRange", () => {
    expect(parseRange(null, 100)).toBeUndefined();
    expect(parseRange("bytes=0-1", 100)).toEqual({ start: 0, end: 1 });
    expect(parseRange("bytes=0-", 100)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=50-500", 100)).toEqual({ start: 50, end: 99 });
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=-500", 100)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=100-", 100)).toBe("unsatisfiable");
    expect(parseRange("bytes=5-2", 100)).toBe("unsatisfiable");
    expect(parseRange("bytes=-", 100)).toBe("unsatisfiable");
    expect(parseRange("items=0-1", 100)).toBe("unsatisfiable");
    expect(parseRange("bytes=0-1,5-6", 100)).toBeUndefined();
  });
});
