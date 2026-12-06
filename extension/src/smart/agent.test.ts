import { describe, expect, it } from "vitest";
import { SmartAgent, type AgentEvent, type StepReply, type StepRequest } from "./agent";
import { MAX_ACTIONS, MAX_STEPS, type Observation, type Task } from "./plan";

const lead: Task = { mission: "leads", goal: "casting producers at MrBeast", firstUrl: "https://duckduckgo.com/html/?q=casting%20producers%20at%20MrBeast" };
const page = (url: string, text = "Ordinary page text. ".repeat(200), links: Observation["links"] = []): Observation => ({ url, title: "A page", text, links });

/** A fake browser: `pages` maps a url to what the tab shows there; history for back. */
function harness(o: { pages?: Record<string, Observation>; reply: (req: StepRequest, n: number) => StepReply; allowed?: (url: string) => boolean; ask?: boolean }) {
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
    step: async req => { requests.push(req); return o.reply(req, requests.length); },
    sleep: async ms => { gaps.push(ms); },
    rand: () => 0,
    emit: e => events.push(e),
  });
  const lines = () => events.flatMap(e => (e.type === "line" ? [e.line.text] : []));
  return { agent, events, opened, gaps, asked, requests, lines };
}

const search = (q: string): StepReply => ({ action: { action: "search", query: q }, kept: [], dropped: [] });

describe("SmartAgent (D53)", () => {
  it("opens the task's first page by rule, then asks StanLead once per page; hits the step cap", async () => {
    const h = harness({ reply: (_r, n) => search(`query ${n}`) });
    await h.agent.run([lead]);
    expect(h.opened[0]).toBe(lead.firstUrl);
    expect(h.requests).toHaveLength(MAX_STEPS - 1);            // the first step is the rule's
    expect(h.opened).toHaveLength(MAX_STEPS);                   // every step opened a page
    expect(h.gaps.every(g => g === 3000)).toBe(true);
    expect(h.gaps).toHaveLength(MAX_STEPS - 1);
    expect(h.lines()).toContain(`Step limit reached (${MAX_STEPS}) for this task.`);
    expect(h.lines()).toContain("Searching 'query 1'");
    expect(h.requests[1].history).toContain("Searched 'query 1'");
    expect(h.requests[0]).toMatchObject({ mission: "leads", task: { goal: lead.goal }, step: 1 });
    expect(h.agent.state).toBe("done");
  });

  it("stops the whole session at a login wall or captcha and sends nothing from it", async () => {
    const wall = "https://example.com/challenge";
    // The first search page links to the wall.
    const first = page(lead.firstUrl, "results ".repeat(500), [{ i: 0, text: "Rachel Mills", href: wall }]);
    const h = harness({ pages: { [lead.firstUrl]: first, [wall]: { ...page(wall), title: "Just a moment..." } }, reply: () => ({ action: { action: "open_link", index: 0 }, kept: [], dropped: [] }) });
    await h.agent.run([lead, lead]);
    expect(h.requests.map(r => r.observation.url)).toEqual([lead.firstUrl]);   // the wall was never sent
    expect(h.agent.state).toBe("stopped");
    expect(h.agent.status).toMatch(/^Stopped at a bot check or captcha/);
    expect(h.opened).toEqual([lead.firstUrl, wall]);                         // and the second task never ran
  });

  it("refuses actions the rules forbid and tells the model; counts verified and dropped findings", async () => {
    const first = page(lead.firstUrl, "results ".repeat(500), [{ i: 0, text: "Follow", href: "https://example.com/rachel" }]);
    const replies: StepReply[] = [
      { action: { action: "open_link", index: 0 }, kept: [], dropped: [] },
      { action: { action: "record", findings: [{}, {}] }, kept: [{ kind: "lead", name: "Rachel Mills", org: "MrBeast", title: "Head of Casting", quote: "q", url: lead.firstUrl, personKey: "rachel mills@mrbeast", status: "saved" }], dropped: [{ kind: "lead", name: "Jimmy Donaldson", why: "quote not on the page" }] },
      { action: { action: "done", reason: "found one lead" }, kept: [], dropped: [] },
    ];
    const h = harness({ pages: { [lead.firstUrl]: first }, reply: (_r, n) => replies[n - 1] });
    await h.agent.run([lead]);
    expect(h.opened).toEqual([lead.firstUrl]);   // never opened "Follow"
    expect(h.lines()).toEqual(expect.arrayContaining([
      'Refused to open "Follow": "Follow" is an action, not a page',
      "Recorded: Rachel Mills, Head of Casting at MrBeast (verified)",
      "Dropped: Jimmy Donaldson (quote not on the page)",
      "Done: found one lead",
    ]));
    expect(h.requests[1].history.at(-1)).toContain("Refused");
    expect(h.agent.counts).toMatchObject({ verified: 1, dropped: 1 });
    expect(h.events.filter(e => e.type === "found")).toHaveLength(1);
    expect(h.agent.status).toBe("Done: 1 page action, 1 finding verified · 1 dropped.");
  });

  it("asks before reading a new site and skips it when she says no", async () => {
    const first = page(lead.firstUrl, "results ".repeat(500), [{ i: 0, text: "Rachel Mills", href: "https://rachelmills.com/" }]);
    const replies: StepReply[] = [{ action: { action: "open_link", index: 0 }, kept: [], dropped: [] }, { action: { action: "done", reason: "ok" }, kept: [], dropped: [] }];
    const h = harness({ pages: { [lead.firstUrl]: first }, allowed: u => u.includes("duckduckgo"), reply: (_r, n) => replies[n - 1] });
    await h.agent.run([lead]);
    expect(h.asked).toEqual(["https://rachelmills.com/"]);
    expect(h.opened).toEqual([lead.firstUrl]);
    expect(h.requests[1].history.at(-1)).toBe("She didn't allow rachelmills.com; pick another page.");
  });

  it("caps a session at 3 tasks and 40 page actions; a 429 from StanLead ends it", async () => {
    const h = harness({ reply: (_r, n) => search(`q${n}`) });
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
