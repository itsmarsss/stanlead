import { describe, expect, it } from "vitest";
import type { SiteAllow } from "../scout-plan";
import { SmartAgent, type AgentEvent, type StepReply, type StepRequest } from "./agent";
import { MAX_ACTIONS, MAX_STEPS, type Observation, type Task } from "./plan";

const GOAL = "casting producers at MrBeast";
const lead: Task = { mission: "leads", goal: GOAL, firstSearch: GOAL };
const page = (url: string, text = "Ordinary page text. ".repeat(200), links: Observation["links"] = []): Observation => ({ url, title: "A page", text, links });
/** The results page StanLead sends back for a search step. */
const results = (q: string, links: Observation["links"]): Observation => ({
  url: `https://stanlead.local/search?q=${encodeURIComponent(q)}`, title: `Search: ${q}`,
  text: [`Web search results for: ${q}`, ...links.map(l => `[${l.i}] ${l.text}\n${l.href}\nA snippet.`)].join("\n\n"), links,
});
const RESULT_LINKS: Observation["links"] = [
  { i: 0, text: "Inside MrBeast's casting team", href: "https://example.com/mrbeast-casting" },
  { i: 1, text: "Rachel Mills - MrBeast | LinkedIn", href: "https://www.linkedin.com/in/rachel-mills" },
];

/** A fake browser: `pages` maps a url to what the tab shows there; history for back. */
function harness(o: { pages?: Record<string, Observation>; reply: (req: StepRequest, n: number) => StepReply; allowed?: (url: string) => boolean; ask?: boolean; allow?: SiteAllow }) {
  const events: AgentEvent[] = [], opened: string[] = [], gaps: number[] = [], asked: string[] = [], requests: StepRequest[] = [];
  let at = "", trail: string[] = [];
  const agent = new SmartAgent({
    open: async url => { opened.push(url); trail.push(at); at = url; },
    back: async () => { opened.push("(back)"); at = trail.pop() ?? at; },
    scroll: async () => { opened.push("(scroll)"); },
    observe: async () => o.pages?.[at] ?? page(at),
    close: async () => { trail = []; at = ""; },
    canRead: async url => o.allowed?.(url) ?? true,
    askSite: async url => { asked.push(url); return o.ask ?? false; },
    step: async req => { requests.push(structuredClone(req)); return o.reply(req, requests.length); },
    sleep: async ms => { gaps.push(ms); },
    rand: () => 0,
    emit: e => events.push(e),
  }, o.allow);
  const lines = () => events.flatMap(e => (e.type === "line" ? [e.line.text] : []));
  return { agent, events, opened, gaps, asked, requests, lines };
}

const act = (action: StepReply["action"], over: Partial<StepReply> = {}): StepReply => ({ action, kept: [], dropped: [], ...over });
/** StanLead's reply to a search step: its results page and the model's choice on it. */
const onResults = (req: StepRequest, action: StepReply["action"], links = RESULT_LINKS, over: Partial<StepReply> = {}): StepReply => act(action, { page: results(req.search!, links), ...over });

describe("SmartAgent (D53)", () => {
  it("a search runs on StanLead, never in a tab; the loop opens a result from its page; hits the step cap", async () => {
    const h = harness({ reply: (r, n) => (r.search ? onResults(r, { action: "open_link", index: 0 }) : act({ action: "search", query: `query ${n}` })) });
    await h.agent.run([lead]);
    expect(h.requests[0]).toMatchObject({ mission: "leads", task: { goal: GOAL }, search: GOAL, step: 0 });
    expect(h.requests[0].observation).toBeUndefined();
    expect(h.requests).toHaveLength(MAX_STEPS);                    // one StanLead call per step, the first included
    expect(h.requests.filter(r => r.search)).toHaveLength(MAX_STEPS / 2);
    expect(h.opened).toEqual(Array(MAX_STEPS / 2).fill("https://example.com/mrbeast-casting"));   // only result pages, never a search engine
    expect(h.requests[1].observation?.url).toBe("https://example.com/mrbeast-casting");
    expect(h.requests[2].search).toBe("query 2");
    expect(h.gaps.every(g => g === 3000)).toBe(true);
    expect(h.lines()).toEqual(expect.arrayContaining([`Searched '${GOAL}': 2 results`, "Searching 'query 2'", "Opening example.com/mrbeast-casting", `Step limit reached (${MAX_STEPS}) for this task.`]));
    expect(h.requests[1].history).toEqual([`Searched '${GOAL}'`, "Opened https://example.com/mrbeast-casting"]);
    expect(h.agent.state).toBe("done");
  });

  it("never opens a LinkedIn result unless she allowed LinkedIn; the snippet is all it sees", async () => {
    const reply = (r: StepRequest, n: number) => (r.search ? onResults(r, n === 1 ? { action: "open_link", index: 1 } : { action: "done", reason: "ok" }) : act({ action: "done", reason: "ok" }));
    const h = harness({ reply });
    await h.agent.run([lead]);
    expect(h.opened).toEqual([]);
    expect(h.asked).toEqual([]);
    expect(h.lines()).toContain('Refused to open "Rachel Mills - MrBeast | LinkedIn": LinkedIn is blocked by your site policy');
    const allowed = harness({ reply, allow: { linkedin: true } });
    await allowed.agent.run([lead]);
    expect(allowed.opened).toEqual(["https://www.linkedin.com/in/rachel-mills"]);
  });

  it("back from a result returns to the results page without moving the tab; scroll on results is refused", async () => {
    const replies = [
      (r: StepRequest) => onResults(r, { action: "open_link", index: 0 }),
      () => act({ action: "back" }),
      (r: StepRequest) => onResults(r, { action: "scroll" }),
      (r: StepRequest) => onResults(r, { action: "done", reason: "nothing more" }),
    ];
    const h = harness({ reply: (r, n) => replies[n - 1](r) });
    await h.agent.run([lead]);
    expect(h.opened).toEqual(["https://example.com/mrbeast-casting"]);
    expect(h.requests.map(r => r.search ?? r.observation?.url)).toEqual([GOAL, "https://example.com/mrbeast-casting", GOAL, GOAL]);
    expect(h.lines().filter(l => l.startsWith("Searched"))).toHaveLength(1);   // a revisit is not a new search
    expect(h.lines()).toEqual(expect.arrayContaining([`Back to the results for '${GOAL}'`, "Refused: a results page has nothing further down", "Done: nothing more"]));
  });

  it("shows a finding verified on the results page with its result's url", async () => {
    const kept = { kind: "lead" as const, name: "Rachel Mills", org: "MrBeast", title: "Head of Casting", quote: "Rachel Mills is the Head of Casting at MrBeast.", url: "https://www.linkedin.com/in/rachel-mills", personKey: "rachel mills@mrbeast", status: "saved" as const };
    const replies = [
      (r: StepRequest) => onResults(r, { action: "record", findings: [{}] }, RESULT_LINKS, { kept: [kept] }),
      (r: StepRequest) => onResults(r, { action: "done", reason: "found one lead" }),
    ];
    const h = harness({ reply: (r, n) => replies[n - 1](r) });
    await h.agent.run([lead]);
    expect(h.events).toContainEqual({ type: "found", kept });
    expect(h.events).toContainEqual({ type: "line", line: { text: "Recorded: Rachel Mills, Head of Casting at MrBeast (verified)", cls: "update", url: kept.url } });
    expect(h.requests[1].history).toContain("Recorded lead: Rachel Mills (MrBeast)");
    expect(h.opened).toEqual([]);
    expect(h.agent.counts).toMatchObject({ verified: 1, dropped: 0 });
  });

  it("stops the whole session at a login wall or captcha and sends nothing from it", async () => {
    const wall = "https://example.com/challenge";
    const h = harness({
      pages: { [wall]: { ...page(wall), title: "Just a moment..." } },
      reply: r => onResults(r, { action: "open_link", index: 0 }, [{ i: 0, text: "Rachel Mills", href: wall }]),
    });
    await h.agent.run([lead, lead]);
    expect(h.requests.map(r => r.search ?? r.observation?.url)).toEqual([GOAL]);   // the wall was never sent
    expect(h.agent.state).toBe("stopped");
    expect(h.agent.status).toMatch(/^Stopped at a bot check or captcha/);
    expect(h.opened).toEqual([wall]);                                             // and the second task never ran
  });

  it("refuses actions the rules forbid and tells the model; counts verified and dropped findings", async () => {
    const links = [{ i: 0, text: "Follow", href: "https://example.com/rachel" }];
    const replies: ((r: StepRequest) => StepReply)[] = [
      r => onResults(r, { action: "open_link", index: 0 }, links),
      r => onResults(r, { action: "record", findings: [{}, {}] }, links, { kept: [{ kind: "lead", name: "Rachel Mills", org: "MrBeast", title: "Head of Casting", quote: "q", url: "https://example.com/r", personKey: "rachel mills@mrbeast", status: "saved" }], dropped: [{ kind: "lead", name: "Jimmy Donaldson", why: "quote not on the page" }] }),
      r => onResults(r, { action: "done", reason: "found one lead" }, links),
    ];
    const h = harness({ reply: (r, n) => replies[n - 1](r) });
    await h.agent.run([lead]);
    expect(h.opened).toEqual([]);   // never opened "Follow"
    expect(h.lines()).toEqual(expect.arrayContaining([
      'Refused to open "Follow": "Follow" is an action, not a page',
      "Recorded: Rachel Mills, Head of Casting at MrBeast (verified)",
      "Dropped: Jimmy Donaldson (quote not on the page)",
      "Done: found one lead",
    ]));
    expect(h.requests[1].history.at(-1)).toContain("Refused");
    expect(h.agent.counts).toMatchObject({ verified: 1, dropped: 1 });
    expect(h.events.filter(e => e.type === "found")).toHaveLength(1);
    expect(h.agent.status).toBe("Done: 0 page actions, 1 finding verified · 1 dropped.");
  });

  it("asks before reading a new site and skips it when she says no", async () => {
    const links = [{ i: 0, text: "Rachel Mills", href: "https://rachelmills.com/" }];
    const replies = [(r: StepRequest) => onResults(r, { action: "open_link", index: 0 }, links), (r: StepRequest) => onResults(r, { action: "done", reason: "ok" }, links)];
    const h = harness({ allowed: () => false, reply: (r, n) => replies[n - 1](r) });
    await h.agent.run([lead]);
    expect(h.asked).toEqual(["https://rachelmills.com/"]);
    expect(h.opened).toEqual([]);
    expect(h.requests[1].history.at(-1)).toBe("She didn't allow rachelmills.com; pick another page.");
  });

  it("a connections task can start on the person's own page", async () => {
    const own: Task = { mission: "connections", personKey: "paul", name: "Paul Nuschke", firstUrl: "https://getsubmarine.com/blog/hallway-chat" };
    const h = harness({ reply: () => act({ action: "done", reason: "ok" }) });
    await h.agent.run([own]);
    expect(h.opened).toEqual([own.firstUrl]);
    expect(h.requests[0]).toMatchObject({ step: 1, observation: { url: own.firstUrl } });
  });

  it("caps a session at 3 tasks and 40 page actions; a 429 from StanLead ends it", async () => {
    const h = harness({ reply: (r, n) => (r.search ? onResults(r, { action: "open_link", index: 0 }) : act({ action: "search", query: `q${n}` })) });
    await h.agent.run([lead, lead, lead, lead]);
    expect(h.agent.counts.tasks).toBe(3);
    expect(h.opened.length).toBeLessThanOrEqual(MAX_ACTIONS);
    const busy = harness({ reply: () => { throw Object.assign(new Error("Too many requests"), { status: 429 }); } });
    await busy.agent.run([lead, lead]);
    expect(busy.requests).toHaveLength(1);
    expect(busy.agent.state).toBe("stopped");
    expect(busy.agent.status).toMatch(/429/);
  });
});
