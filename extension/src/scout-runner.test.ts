import { describe, expect, it } from "vitest";
import type { VisibleRead } from "./extract";
import type { QueueItem } from "./scout-plan";
import { ScoutRunner, type IngestReply, type RunnerEvent } from "./scout-runner";

const q = (n: number): QueueItem[] => Array.from({ length: n }, (_, i) => ({ personKey: `p${i}`, name: `Person ${i}`, url: `https://p${i}.example/` }));
const ok = (url: string, title = "A page"): VisibleRead => ({ url, title, text: "x".repeat(3000), links: [] });

function harness(o: { read?: (url: string) => Promise<VisibleRead>; ingest?: (item: QueueItem) => Promise<IngestReply> } = {}) {
  const events: RunnerEvent[] = [], reads: string[] = [], sent: string[] = [], gaps: number[] = [];
  const runner = new ScoutRunner({
    read: async url => { reads.push(url); return o.read ? o.read(url) : ok(url); },
    ingest: async (item, page) => { sent.push(page.url); return o.ingest ? o.ingest(item) : { updated: false, changes: [], nudges: [] }; },
    sleep: async ms => { gaps.push(ms); },
    rand: () => 0.25,
    emit: e => events.push(e),
  });
  const logs = () => events.flatMap(e => (e.type === "log" ? [`${e.line.kind}: ${e.line.text}`] : []));
  return { runner, events, reads, sent, gaps, logs };
}

describe("ScoutRunner", () => {
  it("reads each page, sends it, logs what changed, waits 6–10 s between pages", async () => {
    const h = harness({ ingest: async item => item.personKey === "p1"
      ? { updated: true, changes: ["1 new receipt"], nudges: [{ kind: "new_post", text: "Person 1: launched a podcast", url: "https://p1.example/" }] }
      : { updated: false, changes: [], nudges: [] } });
    await h.runner.run(q(3));
    expect(h.reads).toEqual(["https://p0.example/", "https://p1.example/", "https://p2.example/"]);
    expect(h.sent).toEqual(h.reads);
    expect(h.gaps).toEqual([7000, 7000]);   // none after the last page
    expect(h.logs()).toEqual([
      "Page: Person 0 · A page", "Nothing new: Person 0 · nothing new on this page",
      "Page: Person 1 · A page", "Changed: Person 1 · 1 new receipt", "Nudge: Person 1: launched a podcast",
      "Page: Person 2 · A page", "Nothing new: Person 2 · nothing new on this page",
      "Done: Done: 3 pages, 1 with something new, 1 nudge.",
    ]);
    expect(h.runner.state).toBe("done");
  });

  it("caps a session at 30 pages", async () => {
    const h = harness();
    await h.runner.run(q(45));
    expect(h.reads).toHaveLength(30);
  });

  it("stops at a login wall and sends nothing from it", async () => {
    const h = harness({ read: async url => (url.includes("p1") ? { url: "https://p1.example/login", title: "Sign in", text: "Sign in to continue", links: [] } : ok(url)) });
    await h.runner.run(q(4));
    expect(h.reads).toEqual(["https://p0.example/", "https://p1.example/"]);
    expect(h.sent).toEqual(["https://p0.example/"]);
    expect(h.runner.state).toBe("stopped");
    expect(h.logs().at(-2)).toMatch(/^Stopped: p1\.example showed a login page/);
  });

  it("stops when StanLead answers 429; skips a page that won't open", async () => {
    const h = harness({
      read: async url => { if (url.includes("p0")) throw new Error("timed out"); return ok(url); },
      ingest: async item => { if (item.personKey === "p2") throw Object.assign(new Error("Too many requests"), { status: 429 }); return { updated: false, changes: [], nudges: [] }; },
    });
    await h.runner.run(q(5));
    expect(h.reads).toEqual(["https://p0.example/", "https://p1.example/", "https://p2.example/"]);
    expect(h.runner.state).toBe("stopped");
    expect(h.logs()[0]).toMatch(/^Skipped: Person 0 · couldn't open/);
  });

  it("stops and says signed out on a 401 (the token is already cleared)", async () => {
    const h = harness({ ingest: async () => { throw Object.assign(new Error("signed out"), { status: 401 }); } });
    await h.runner.run(q(3));
    expect(h.reads).toEqual(["https://p0.example/"]);
    expect(h.runner.state).toBe("stopped");
    expect(h.runner.status).toMatch(/Signed out of StanLead/);
  });

  it("pauses, resumes and stops", async () => {
    let release!: () => void;
    const h = harness();
    const runner = h.runner;
    // Pause while the first page is being sent.
    const firstSent = new Promise<void>(r => { release = r; });
    (runner as unknown as { deps: { ingest: (i: QueueItem, p: VisibleRead) => Promise<IngestReply> } }).deps.ingest = async () => { runner.pause(); release(); return { updated: false, changes: [], nudges: [] }; };
    const run = runner.run(q(5));
    await firstSent;
    await new Promise(r => setTimeout(r, 10));
    expect(runner.state).toBe("paused");
    expect(h.reads).toHaveLength(1);
    runner.resumeRun();
    await new Promise(r => setTimeout(r, 10));
    runner.stop();
    await run;
    expect(runner.state).toBe("stopped");
    expect(h.reads.length).toBeLessThan(5);
  });
});
