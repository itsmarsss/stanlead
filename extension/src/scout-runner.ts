// Browser Scout's loop (D52), with Chrome and the network injected so it's tested in Node. One
// page at a time: open it in the "StanLead Scout" tab group, read what it shows, close it, send
// the text to StanLead, log what changed, wait 6–10 s. Stops at MAX_PAGES, on a wall, or on Stop.
import type { VisibleRead } from "./extract";
import { detectWall, MAX_PAGES, nextGap, type QueueItem } from "./scout-plan";

export interface IngestReply { updated: boolean; changes: string[]; nudges: { kind: string; text: string; url: string }[]; skipped?: string }

export interface RunnerDeps {
  /** Opens the url in a background tab in the Scout group, reads it, closes the tab. */
  read(url: string): Promise<VisibleRead>;
  /** POST /api/crm/ingest. Throws with `status` on an HTTP error. */
  ingest(item: QueueItem, page: VisibleRead): Promise<IngestReply>;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  rand?: () => number;
  emit(e: RunnerEvent): void;
}

export type RunState = "idle" | "running" | "paused" | "done" | "stopped";
export type LogLine = { kind: string; cls: string; text: string; url?: string };
export type RunnerEvent = { type: "state"; state: RunState; done: number; total: number; status: string } | { type: "log"; line: LogLine };

export class ScoutRunner {
  state: RunState = "idle";
  done = 0;
  total = 0;
  status = "";
  private ctl = new AbortController();
  private resume: (() => void) | null = null;

  constructor(private deps: RunnerDeps) {}

  private set(state: RunState, status: string) {
    this.state = state; this.status = status;
    this.deps.emit({ type: "state", state, done: this.done, total: this.total, status });
  }
  private log(line: LogLine) { this.deps.emit({ type: "log", line }); }

  pause() { if (this.state === "running") this.set("paused", "Paused. Resume when you're ready."); }
  resumeRun() {
    if (this.state !== "paused") return;
    this.set("running", "Scout is reading public pages in this browser…");
    this.resume?.(); this.resume = null;
  }
  stop() {
    if (this.state !== "running" && this.state !== "paused") return;
    this.ctl.abort();
    this.resume?.(); this.resume = null;
  }

  private async gate(): Promise<void> {
    while (this.state === "paused" && !this.ctl.signal.aborted) await new Promise<void>(r => { this.resume = r; });
  }

  async run(queue: QueueItem[]): Promise<void> {
    const items = queue.slice(0, MAX_PAGES);
    this.done = 0; this.total = items.length;
    this.set("running", "Scout is reading public pages in this browser…");
    let updated = 0, nudges = 0;
    let end: { state: RunState; status: string } | null = null;
    for (let i = 0; i < items.length && !end; i++) {
      await this.gate();
      if (this.ctl.signal.aborted) break;
      const item = items[i];
      let page: VisibleRead;
      try {
        page = await this.deps.read(item.url);
      } catch (err) {
        this.log({ kind: "Skipped", cls: "error", text: `${item.name} · couldn't open ${item.url}: ${(err as Error).message}`, url: item.url });
        this.done++;
        await this.wait(i, items.length);
        continue;
      }
      this.log({ kind: "Page", cls: "page", text: `${item.name} · ${page.title || item.url}`, url: page.url || item.url });
      const wall = detectWall(page);
      if (wall) {
        this.log({ kind: "Stopped", cls: "error", text: `${new URL(item.url).hostname} showed ${wall.why}. Scout stopped and sent nothing from it.`, url: item.url });
        end = { state: "stopped", status: `Stopped at ${wall.why}. Nothing was sent from that page.` };
        break;
      }
      try {
        const r = await this.deps.ingest(item, page);
        if (r.skipped) this.log({ kind: "Nothing new", cls: "", text: `${item.name} · ${r.skipped}` });
        else if (!r.changes.length && !r.nudges.length) this.log({ kind: "Nothing new", cls: "", text: `${item.name} · nothing new on this page` });
        if (r.changes.length) { updated++; this.log({ kind: "Changed", cls: "update", text: `${item.name} · ${r.changes.join("; ")}`, url: item.url }); }
        for (const n of r.nudges) { nudges++; this.log({ kind: "Nudge", cls: "nudge", text: n.text, url: n.url }); }
      } catch (err) {
        const status = (err as { status?: number }).status;
        this.log({ kind: "Error", cls: "error", text: `${item.name} · StanLead couldn't read it: ${(err as Error).message}` });
        if (status === 429) { end = { state: "stopped", status: "StanLead asked Scout to slow down (429). Try again in a minute." }; break; }
        if (status === 401) { end = { state: "stopped", status: "Signed out of StanLead. Sign in again in the side panel." }; break; }
      }
      this.done++;
      this.set(this.state, this.status);
      await this.wait(i, items.length);
    }
    if (!end) end = this.ctl.signal.aborted
      ? { state: "stopped", status: `Stopped after ${this.done} page${this.done === 1 ? "" : "s"}.` }
      : { state: "done", status: `Done: ${this.done} page${this.done === 1 ? "" : "s"}, ${updated} with something new, ${nudges} nudge${nudges === 1 ? "" : "s"}.` };
    this.log({ kind: end.state === "done" ? "Done" : "Stopped", cls: "done", text: end.status });
    this.set(end.state, end.status);
  }

  private async wait(i: number, n: number) {
    if (i >= n - 1 || this.ctl.signal.aborted) return;
    try { await this.deps.sleep(nextGap(this.deps.rand?.()), this.ctl.signal); } catch { /* stopped */ }
  }
}
