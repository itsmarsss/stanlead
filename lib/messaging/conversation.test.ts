// The conversation engine on a fake transport and a fake runner: no LLM, no network.
import { afterEach, describe, expect, it } from "vitest";
import { db, loadConversation } from "../db";
import { RunHandle } from "../registry";
import type { KnowBody, RunRequest } from "../schemas";
import { emptySnapshot } from "../testing/ctx";
import type { Person } from "../types";
import { ASK_GOAL, ASK_KNOWS, ASK_PROFILE, LOOKING, handleText, type BridgeDeps } from "./conversation";
import { ASK_KNOWS_AGAIN, ASK_PROFILE_AGAIN, DEEPER_LINE, DEEPER_WORKING, NEXT_GOAL } from "./text";
import { createSim } from "./sim";

afterEach(() => { db().exec("DELETE FROM conversations;"); });

const person = (id: string, name: string): Person => ({ id, name, aliases: [], handles: [], urls: [] });
const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, relation: "collaborated" as const, evidenceUrl: "https://creatorweek.example/p", evidenceQuote: "q", evidenceVia: "page" as const, pageDate: "unknown", confidence: 0.8, foundVia: [] });

type Fake = { deps: BridgeDeps; sent: { to: string; text: string }[]; runs: RunHandle[]; taps: KnowBody[]; reqs: RunRequest[] };

function fake(over: Partial<BridgeDeps> = {}): Fake {
  const sim = createSim();
  const f: Fake = { sent: [], runs: [], taps: [], reqs: [], deps: undefined as unknown as BridgeDeps };
  f.deps = {
    send: async (to, text) => { f.sent.push({ to, text }); await sim.send(to, text); },
    start: async req => {
      f.reqs.push(req);
      const h = new RunHandle({ ...emptySnapshot({ ...req.profile, name: req.profile.name ?? "You" }, req.goal), id: `r_${f.runs.length + 1}`, status: "researching" });
      f.runs.push(h);
      return h;
    },
    getRun: id => f.runs.find(r => r.snap.id === id),
    know: (h, body) => { f.taps.push(body); if ("closeness" in body) h.snap.knows[body.personId] = { ...body, at: 0 }; return { ok: true }; },
    rank: async h => {
      h.snap.paths = [{ id: "p1", kind: "direct", nodes: ["a", "jordan", "maya"], edges: [], fit: 1, linkStrengths: [], score: 1, weakest: { index: 0, label: "" }, flags: [], why: "Jordan was on a panel with Maya." }];
      h.snap.messages.p1 = { toB: "Hey Jordan, would you intro me to Maya?", toD: "Hi Maya", style: "generic", talkingPoints: { withB: [], withD: [{ point: "her serum launch", url: null }] } };
      h.emit({ type: "run.completed" });
    },
    cardUrl: (runId, pathId) => `http://bridge.test/c/${runId}-${pathId}?k=tok`,
    base: "http://bridge.test",
    listAfterMs: 60_000,
    minPeople: 6,
    ...over,
  };
  return f;
}

// Phase 1 of a fake run: a target and n people around it.
function research(h: RunHandle, n: number, done = true) {
  const maya = person("maya", "Maya Lee");
  h.snap.people.maya = maya;
  h.emit({ type: "target.found", target: { person: maya, fit: 0.9, fitReason: "", sourceUrl: "", sourceQuote: "", named: false } });
  const names = ["Jordan Park", "Sam Okafor", "Priya Shah", "Ann Bo", "Cy Do", "Di Ek", "Ed Fu", "Fi Gu", "Gil Ho"];
  for (let i = 0; i < n; i++) {
    const p = person(i === 0 ? "jordan" : `p${i}`, names[i]);
    h.snap.people[p.id] = p;
    h.emit({ type: "person.near", dId: "maya", ring: "linked", person: p, edge: edge(p.id, "maya") });
  }
  if (done) h.emit({ type: "research.done", stats: { pagesRead: 1, edgesVerified: n, edgesRejected: 0, people: n, ms: 1 } });
}

const until = async (ok: () => boolean, ms = 2_000) => {
  const t0 = Date.now();
  while (!ok()) { if (Date.now() - t0 > ms) throw new Error("timed out"); await new Promise(r => setTimeout(r, 5)); }
};
const textsTo = (f: Fake, to: string) => f.sent.filter(s => s.to === to).map(s => s.text);

describe("conversation", () => {
  it("goes new → profile → researching → numbers → done", async () => {
    const f = fake();
    await handleText(f.deps, "+1", "get a skincare brand deal");
    expect(loadConversation("+1")?.state).toBe("profile");
    expect(textsTo(f, "+1")).toEqual([ASK_PROFILE]);

    await handleText(f.deps, "+1", "Kay Brooks, beauty creator https://linktr.ee/kay");
    expect(loadConversation("+1")?.state).toBe("profile");
    expect(textsTo(f, "+1").at(-1)).toBe(ASK_KNOWS);
    expect(f.reqs).toEqual([]);
    await handleText(f.deps, "+1", "skip");
    expect(f.reqs[0]).toEqual({ profile: { name: "Kay Brooks", about: "beauty creator", links: ["https://linktr.ee/kay"] }, goal: "get a skincare brand deal", mode: "auto" });
    expect(loadConversation("+1")).toMatchObject({ state: "researching", runId: "r_1" });
    expect(textsTo(f, "+1").at(-1)).toBe(LOOKING);

    await handleText(f.deps, "+1", "hello?");
    expect(textsTo(f, "+1").at(-1)).toMatch(/Still looking/);

    research(f.runs[0], 9);
    await until(() => loadConversation("+1")?.state === "numbers");
    await until(() => textsTo(f, "+1").some(t => t.startsWith("Prefer tapping?")));
    const list = textsTo(f, "+1").find(t => t.startsWith("Best person"))!;
    expect(list).toContain("Maya Lee");
    expect(list).toContain("1. Jordan Park: collab (creatorweek.example)");
    expect(list).toContain("8. Fi Gu");
    expect(list).not.toContain("9.");
    expect(list).toContain("Reply with the numbers of anyone you know");
    expect(textsTo(f, "+1").at(-1)).toBe("Prefer tapping? http://bridge.test/?run=r_1");
    expect(loadConversation("+1")?.picks).toHaveLength(8);

    await handleText(f.deps, "+1", "1 know well we did 2 collabs, 2");
    expect(f.taps).toEqual([
      { personId: "jordan", closeness: 3, voiceNote: "know well we did 2 collabs" },
      { personId: "p1", closeness: 2 },
    ]);
    await until(() => textsTo(f, "+1").at(-1) === NEXT_GOAL);
    expect(loadConversation("+1")?.state).toBe("done");
    const out = textsTo(f, "+1");
    expect(out).toContain("You → Jordan Park → Maya Lee\n\nJordan was on a panel with Maya.");
    expect(out).toContain("Things to talk about with Maya:\n1. her serum launch");
    expect(out.some(t => t.startsWith("Your ask to Jordan (ready to forward)"))).toBe(true);
    expect(out).toContain("Path Card (send it to Jordan to vouch for you): http://bridge.test/c/r_1-p1?k=tok");
    expect(f.sent.every(s => s.to === "+1")).toBe(true);    // only ever the sender
  });

  it("sends the list early once enough people are in", async () => {
    const f = fake({ listAfterMs: 10 });
    await handleText(f.deps, "+1", "get a skincare brand deal");
    await handleText(f.deps, "+1", "Kay Brooks");
    await handleText(f.deps, "+1", "skip");
    research(f.runs[0], 5, false);
    await new Promise(r => setTimeout(r, 40));
    expect(loadConversation("+1")?.state).toBe("researching");   // 5 < 6: keeps waiting
    research(f.runs[0], 6, false);
    await until(() => loadConversation("+1")?.state === "numbers");
  });

  it("asks again when the reply has no numbers", async () => {
    const f = fake();
    await handleText(f.deps, "+1", "get a skincare brand deal");
    await handleText(f.deps, "+1", "Kay Brooks");
    await handleText(f.deps, "+1", "skip");
    research(f.runs[0], 3);
    await until(() => loadConversation("+1")?.state === "numbers");
    await handleText(f.deps, "+1", "hmm");
    expect(textsTo(f, "+1").at(-1)).toMatch(/Reply with the numbers/);
    expect(f.taps).toEqual([]);
  });

  it("restarts on new, reset or start over, and ignores the old run", async () => {
    const f = fake();
    await handleText(f.deps, "+1", "get a skincare brand deal");
    await handleText(f.deps, "+1", "Kay Brooks");
    await handleText(f.deps, "+1", "skip");
    await handleText(f.deps, "+1", "Start over");
    expect(loadConversation("+1")).toMatchObject({ state: "new" });
    expect(loadConversation("+1")?.runId).toBeUndefined();
    research(f.runs[0], 9);
    await new Promise(r => setTimeout(r, 20));
    expect(textsTo(f, "+1").some(t => t.startsWith("Best person"))).toBe(false);
    for (const w of ["reset", "new"]) {
      await handleText(f.deps, "+1", "a podcast guest spot");
      await handleText(f.deps, "+1", w);
      expect(loadConversation("+1")?.state).toBe("new");
      expect(textsTo(f, "+1").at(-1)).toBe(`Fresh start. ${ASK_GOAL}`);
    }
  });

  it("asks creator-first (D45): the goal as a deal, podcast or collab, then the Stan Store", async () => {
    const f = fake();
    await handleText(f.deps, "+1", "hi");
    expect(loadConversation("+1")?.state ?? "new").toBe("new");
    expect(textsTo(f, "+1")).toEqual([ASK_GOAL]);
    expect(ASK_GOAL).toBe("What do you want to land: a brand deal, a podcast slot, a collab? Tell me the goal in one line.");
    await handleText(f.deps, "+1", "a podcast slot on a skincare show");
    expect(textsTo(f, "+1").at(-1)).toBe("On it. Send your Stan Store or link-in-bio, or tell me who you are in one line.");
    await handleText(f.deps, "+1", "https://stan.store/kaybeauty");
    await handleText(f.deps, "+1", "no");
    expect(f.reqs[0].profile).toEqual({ name: "You", links: ["https://stan.store/kaybeauty"] });
  });

  it("a bare link or a name alone is enough for the profile question (D48)", async () => {
    const f = fake();
    await handleText(f.deps, "+1", "get a skincare brand deal");
    await handleText(f.deps, "+1", "stan.store/erintreloar");
    await handleText(f.deps, "+1", "no");
    expect(f.reqs[0].profile).toEqual({ name: "You", links: ["https://stan.store/erintreloar"] });
    expect(textsTo(f, "+1").at(-1)).toBe(LOOKING);
    await handleText(f.deps, "+2", "get a skincare brand deal");
    await handleText(f.deps, "+2", "Erin Treloar");
    await handleText(f.deps, "+2", "no");
    expect(f.reqs[1].profile).toEqual({ name: "Erin Treloar", links: [] });
  });

  it("keeps two handles' conversations apart", async () => {
    const f = fake();
    await handleText(f.deps, "+1", "get a skincare brand deal");
    await handleText(f.deps, "+2", "book a podcast guest");
    await handleText(f.deps, "+2", "Sam Lee, game dev");
    await handleText(f.deps, "+2", "no");
    expect(loadConversation("+1")).toMatchObject({ state: "profile", goal: "get a skincare brand deal" });
    expect(loadConversation("+2")).toMatchObject({ state: "researching", goal: "book a podcast guest", runId: "r_1" });
    expect(textsTo(f, "+1")).toEqual([ASK_PROFILE]);
    expect(textsTo(f, "+2")).toEqual([ASK_PROFILE, ASK_KNOWS, LOOKING]);
  });

  // Live round 4 (N11): a goal sent right after the card was dropped, and "new" re-asked the profile.
  async function toDone(f: Fake) {
    await handleText(f.deps, "+1", "get a skincare brand deal");
    await handleText(f.deps, "+1", "Kay Brooks, beauty creator https://stan.store/kay");
    await handleText(f.deps, "+1", "no");
    research(f.runs[0], 3);
    await until(() => loadConversation("+1")?.state === "numbers");
    await handleText(f.deps, "+1", "1");
    await until(() => loadConversation("+1")?.state === "done");
  }
  const KAY = { name: "Kay Brooks", about: "beauty creator", links: ["https://stan.store/kay"] };

  it("after a result, a goal texted straight away is the next goal, on the saved profile", async () => {
    const f = fake();
    await toDone(f);
    await handleText(f.deps, "+1", "Get on a podcast about skincare routines");
    expect(f.reqs[1]).toEqual({ profile: KAY, goal: "Get on a podcast about skincare routines", mode: "auto" });
    expect(loadConversation("+1")).toMatchObject({ state: "researching", runId: "r_2", profile: KAY, goal: "Get on a podcast about skincare routines" });
    expect(textsTo(f, "+1").at(-1)).toBe(`New goal: Get on a podcast about skincare routines. Using your saved profile. Reply "profile" to change it.\n${LOOKING}`);
    expect(textsTo(f, "+1")).not.toContain(ASK_PROFILE.replace("On it. ", ""));
  });

  it("thanks after a result is not a goal", async () => {
    const f = fake();
    await toDone(f);
    await handleText(f.deps, "+1", "Thanks!");
    expect(f.reqs).toHaveLength(1);
    expect(textsTo(f, "+1").at(-1)).toBe(`Anytime. ${NEXT_GOAL}`);
    expect(loadConversation("+1")?.state).toBe("done");
  });

  it('"new" keeps the profile: the next goal starts without asking for it again', async () => {
    const f = fake();
    await toDone(f);
    await handleText(f.deps, "+1", "new");
    expect(loadConversation("+1")).toMatchObject({ state: "new", profile: KAY });
    expect(textsTo(f, "+1").at(-1)).toBe(`Fresh start. ${ASK_GOAL}`);
    await handleText(f.deps, "+1", "a podcast slot on a skincare show");
    expect(f.reqs[1].profile).toEqual(KAY);
    expect(textsTo(f, "+1").at(-1)).toMatch(/^New goal: a podcast slot on a skincare show\. Using your saved profile/);
  });

  it('"profile" drops the run just started and asks for the new profile; the goal is kept', async () => {
    const f = fake();
    await toDone(f);
    await handleText(f.deps, "+1", "a podcast slot on a skincare show");
    await handleText(f.deps, "+1", "profile");
    expect(loadConversation("+1")).toMatchObject({ state: "profile", goal: "a podcast slot on a skincare show" });
    expect(loadConversation("+1")?.profile).toBeUndefined();
    expect(textsTo(f, "+1").at(-1)).toBe(ASK_PROFILE_AGAIN);
    research(f.runs[1], 9);                                    // the dropped run's list never arrives
    await new Promise(r => setTimeout(r, 20));
    expect(textsTo(f, "+1").filter(t => t.startsWith("Best person"))).toHaveLength(1);
    await handleText(f.deps, "+1", "Kay B, skincare podcaster https://linktr.ee/kayb");
    await handleText(f.deps, "+1", "no");
    expect(f.reqs[2]).toEqual({ profile: { name: "Kay B", about: "skincare podcaster", links: ["https://linktr.ee/kayb"] }, goal: "a podcast slot on a skincare show", mode: "auto" });
    expect(textsTo(f, "+1").at(-1)).toBe(LOOKING);
  });

  it('"profile" after a result forgets the saved one; the next goal asks for it', async () => {
    const f = fake();
    await toDone(f);
    await handleText(f.deps, "+1", "change profile");
    expect(loadConversation("+1")).toMatchObject({ state: "new" });
    expect(loadConversation("+1")?.profile).toBeUndefined();
    await handleText(f.deps, "+1", "a podcast slot on a skincare show");
    expect(textsTo(f, "+1").at(-1)).toBe(ASK_PROFILE);
  });

  // D49: one optional question after a new profile; names become the run's knows.
  it("asks who they already know after the profile: names go into the run, a sentence is asked again", async () => {
    const f = fake();
    await handleText(f.deps, "+1", "get a skincare brand deal");
    await handleText(f.deps, "+1", "Kay Brooks, beauty creator");
    expect(loadConversation("+1")).toMatchObject({ state: "profile", profile: { name: "Kay Brooks", about: "beauty creator", links: [] } });
    expect(textsTo(f, "+1").at(-1)).toBe("Anyone you already know in this world? Send names, or 'skip'.");
    await handleText(f.deps, "+1", "maybe a couple people");
    expect(textsTo(f, "+1").at(-1)).toBe(ASK_KNOWS_AGAIN);
    expect(f.reqs).toEqual([]);
    expect(loadConversation("+1")?.state).toBe("profile");
    await handleText(f.deps, "+1", "Arina Hemati (know well), Sam Okafor");
    expect(f.reqs[0]).toEqual({
      profile: { name: "Kay Brooks", about: "beauty creator", links: [] }, goal: "get a skincare brand deal", mode: "auto",
      knows: [{ name: "Arina Hemati", closeness: 3 }, { name: "Sam Okafor" }],
    });
    expect(loadConversation("+1")).toMatchObject({ state: "researching", runId: "r_1" });
    expect(textsTo(f, "+1").at(-1)).toBe(LOOKING);
  });

  it('"skip", "no" or "none" moves on with no names; a saved profile never asks again', async () => {
    for (const [i, w] of ["skip", "No", "none."].entries()) {
      const f = fake();
      const who = `+${i + 10}`;
      await handleText(f.deps, who, "get a skincare brand deal");
      await handleText(f.deps, who, "Kay Brooks");
      await handleText(f.deps, who, w);
      expect(f.reqs[0].knows).toBeUndefined();
      expect(loadConversation(who)?.state).toBe("researching");
    }
    const f = fake();
    await toDone(f);
    await handleText(f.deps, "+1", "a podcast slot on a skincare show");
    expect(f.reqs[1].knows).toBeUndefined();
    expect(textsTo(f, "+1").filter(t => t === ASK_KNOWS)).toHaveLength(1);   // only after the first profile
  });

  it("reports a failed run", async () => {
    const f = fake();
    await handleText(f.deps, "+1", "get a skincare brand deal");
    await handleText(f.deps, "+1", "Kay Brooks");
    await handleText(f.deps, "+1", "skip");
    f.runs[0].emit({ type: "error", message: "OPENROUTER_API_KEY is not set", recoverable: false });
    await until(() => loadConversation("+1")?.state === "done");
    expect(textsTo(f, "+1").at(-1)).toMatch(/Something went wrong: OPENROUTER_API_KEY is not set/);
  });
});

describe("go deeper (D50)", () => {
  // A weak result offers "deeper"; the reply runs the pass, texts the new people as a list, and a
  // number taps one and ranks again.
  it("offers deeper after a weak result, lists the ring-2 people, and taps a number", async () => {
    let ranks = 0;
    const f = fake({
      rank: async h => {
        ranks++;
        const score = ranks === 1 ? 0.09 : 0.3;
        h.snap.paths = [{ id: `p${ranks}`, kind: "company", nodes: ["a", "jordan", "maya"], edges: [], fit: 1, linkStrengths: [], score, weakest: { index: 0, label: "" }, flags: [], why: "Jordan works at Glow Recipe." }];
        h.snap.messages[`p${ranks}`] = { toB: "Hey Jordan, would you intro me to Maya?", toD: "Hi Maya", style: "generic", talkingPoints: { withB: [], withD: [] } };
        h.emit({ type: "run.completed" });
      },
      deeper: async h => {
        queueMicrotask(() => {
          h.snap.people.omar = person("omar", "Omar Diaz");
          h.snap.edges.push({ ...edge("omar", "p1"), relation: "coauthored" });
          h.snap.near.maya = [...(h.snap.near.maya ?? []), { personId: "omar", ring: "linked", via: "p1", depth: 2 }];
          h.snap.deeper = { at: 1, added: ["omar"], queries: 3, ms: 10 };
          h.emit({ type: "deeper.done", added: 1, paths: 1, ms: 10 });
        });
        return true;
      },
    });
    await handleText(f.deps, "+1", "get a skincare brand deal");
    await handleText(f.deps, "+1", "Kay Brooks");
    await handleText(f.deps, "+1", "skip");
    const h = f.runs[0];
    research(h, 2);
    h.snap.targets = [{ person: h.snap.people.maya, fit: 0.9, fitReason: "", sourceUrl: "", sourceQuote: "", named: false }];
    await until(() => loadConversation("+1")?.state === "numbers");
    await handleText(f.deps, "+1", "1");
    await until(() => textsTo(f, "+1").at(-1) === NEXT_GOAL);
    const out = textsTo(f, "+1");
    expect(out.at(-2)).toBe(DEEPER_LINE);

    await handleText(f.deps, "+1", "deeper");
    expect(textsTo(f, "+1").at(-1)).toBe(DEEPER_WORKING);
    await until(() => loadConversation("+1")?.state === "numbers");
    const list = textsTo(f, "+1").at(-1)!;
    expect(list).toContain("One step further out:\n1. Omar Diaz: co-authored with Sam, near Maya");
    expect(loadConversation("+1")?.picks).toEqual(["omar"]);

    await handleText(f.deps, "+1", "1");
    expect(f.taps.at(-1)).toEqual({ personId: "omar", closeness: 2 });
    await until(() => ranks === 2 && textsTo(f, "+1").at(-1) === NEXT_GOAL);
    // Once looked further, a result never offers it again.
    expect(textsTo(f, "+1").filter(t => t === DEEPER_LINE)).toHaveLength(1);
  });

  it("a strong result never offers deeper, and without the pass wired it is never offered", async () => {
    const f = fake();
    await handleText(f.deps, "+1", "get a skincare brand deal");
    await handleText(f.deps, "+1", "Kay Brooks");
    await handleText(f.deps, "+1", "skip");
    research(f.runs[0], 2);
    await until(() => loadConversation("+1")?.state === "numbers");
    await handleText(f.deps, "+1", "1");
    await until(() => textsTo(f, "+1").at(-1) === NEXT_GOAL);
    expect(textsTo(f, "+1")).not.toContain(DEEPER_LINE);
  });
});

describe("sim transport", () => {
  it("keeps a thread per handle and pushes to that handle's listeners only", async () => {
    const sim = createSim();
    const got: string[] = [];
    sim.onInbound(async (from, text) => { await sim.send(from, `echo ${text}`); });
    sim.subscribe("+1", m => got.push(`${m.dir}:${m.text}`));
    await sim.receive("+1", "hi");
    await sim.receive("+2", "yo");
    expect(got).toEqual(["in:hi", "out:echo hi"]);
    expect(sim.history("+2").map(m => m.text)).toEqual(["yo", "echo yo"]);
  });
});

