// Smart Scout's loop (D53), with Chrome and the network injected so it's tested in Node. Per task:
// start where the rule says (a search StanLead runs, or a page opened in the visible "StanLead
// Scout" tab group), then repeat: observe the page (or send the search), ask StanLead for one
// action, carry it out if the rules allow, wait 3–6 s before a page action. A search never opens a
// search engine in a tab: StanLead runs it with its own search provider and sends back a results
// page, whose links the loop opens like any other. At most MAX_STEPS decisions per task, MAX_TASKS
// tasks, MAX_ACTIONS page actions a session. Stops on a login wall, captcha or rate limit, on a 429
// from StanLead, and on Stop.
import type { SiteAllow } from "../scout-plan";
import {
  keptLine, MAX_ACTIONS, MAX_STEPS, MAX_TASKS, nextGap, parseAction, SCROLL_CHARS, siteBlock, wallOf,
  type Dropped, type Kept, type Observation, type ServerAction, type Task,
} from "./plan";

/** One step: the page the tab shows (observation), or a search for StanLead to run (search). */
export interface StepRequest { mission: Task["mission"]; task: { goal?: string; personKey?: string }; observation?: Observation; search?: string; history: string[]; step: number }
/** `page`: the results page StanLead built for a search step. */
export interface StepReply { action: ServerAction; kept: Kept[]; dropped: Dropped[]; page?: Observation }

/** What the model is looking at: the Scout tab, or a results page StanLead sent. */
type View = { kind: "tab" } | { kind: "search"; query: string; fresh: boolean };

export interface AgentDeps {
  /** Opens a tab in the Scout group at this url (or navigates the task's tab there) and waits for it to load. */
  open(url: string): Promise<void>;
  back(): Promise<void>;
  /** Reads the task's tab: text from `offset` (≤ TEXT_MAX chars) and its visible links, cleaned. */
  observe(offset: number): Promise<Observation>;
  scroll(): Promise<void>;
  /** Closes the task's tab. */
  close(): Promise<void>;
  /** Whether Chrome lets the extension read this url's site; false asks her (askSite). */
  canRead(url: string): Promise<boolean>;
  /** Asks her to allow one more site; resolves with her answer. */
  askSite(url: string): Promise<boolean>;
  /** POST /api/crm/agent-step. Throws with `status` on an HTTP error. */
  step(req: StepRequest): Promise<StepReply>;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  rand?: () => number;
  emit(e: AgentEvent): void;
}

export type AgentState = "idle" | "running" | "paused" | "done" | "stopped";
export type Line = { text: string; cls: string; url?: string };
export type Counts = { task: number; tasks: number; steps: number; actions: number; verified: number; dropped: number };
export type AgentEvent =
  | { type: "state"; state: AgentState; status: string; counts: Counts }
  | { type: "line"; line: Line }
  | { type: "found"; kept: Kept };

const HISTORY_MAX = 24;

export class SmartAgent {
  state: AgentState = "idle";
  status = "";
  counts: Counts = { task: 0, tasks: 0, steps: 0, actions: 0, verified: 0, dropped: 0 };
  private ctl = new AbortController();
  private resume: (() => void) | null = null;
  private wall: string | null = null;

  constructor(private deps: AgentDeps, private allow: SiteAllow = {}) {}

  private set(state: AgentState, status: string) {
    this.state = state; this.status = status;
    this.deps.emit({ type: "state", state, status, counts: { ...this.counts } });
  }
  private line(text: string, cls = "", url?: string) { this.deps.emit({ type: "line", line: { text, cls, ...(url ? { url } : {}) } }); }

  pause() { if (this.state === "running") this.set("paused", "Paused. Resume when you're ready."); }
  resumeRun() {
    if (this.state !== "paused") return;
    this.set("running", "Smart Scout is browsing in this window…");
    this.resume?.(); this.resume = null;
  }
  stop() {
    if (this.state !== "running" && this.state !== "paused") return;
    this.ctl.abort();
    this.resume?.(); this.resume = null;
  }
  private get stopped() { return this.ctl.signal.aborted || !!this.wall; }

  private async gate(): Promise<void> {
    while (this.state === "paused" && !this.ctl.signal.aborted) await new Promise<void>(r => { this.resume = r; });
  }

  async run(tasks: Task[]): Promise<void> {
    const list = tasks.slice(0, MAX_TASKS);
    this.counts = { task: 0, tasks: list.length, steps: 0, actions: 0, verified: 0, dropped: 0 };
    this.set("running", "Smart Scout is browsing in this window…");
    // What the model should know across tasks: who's already been found and which searches ran.
    const session: string[] = [];
    let end: string | null = null;
    for (let t = 0; t < list.length && !this.stopped && !end; t++) {
      this.counts.task = t + 1;
      const task = list[t];
      this.line(task.mission === "leads" ? `Task ${t + 1} of ${list.length}: leads for "${task.goal}"` : `Task ${t + 1} of ${list.length}: ${task.name}`, "page");
      try {
        end = await this.runTask(task, session);
      } finally {
        await this.deps.close().catch(() => {});
      }
    }
    const summary = `${this.counts.verified} finding${this.counts.verified === 1 ? "" : "s"} verified · ${this.counts.dropped} dropped`;
    const final = this.wall ? { state: "stopped" as const, status: `Stopped at ${this.wall}. Nothing was sent from that page. ${summary}.` }
      : end ? { state: "stopped" as const, status: `${end} ${summary}.` }
      : this.ctl.signal.aborted ? { state: "stopped" as const, status: `Stopped. ${summary}.` }
      : { state: "done" as const, status: `Done: ${this.counts.actions} page action${this.counts.actions === 1 ? "" : "s"}, ${summary}.` };
    this.line(final.status, final.state === "done" ? "done" : "error");
    this.set(final.state, final.status);
  }

  /** One task. Returns why the whole session must end (a 429, the action cap), or null. */
  private async runTask(task: Task, session: string[]): Promise<string | null> {
    const history: string[] = [...session];
    const note = (h: string, toSession = false) => {
      history.push(h); if (history.length > HISTORY_MAX) history.splice(0, history.length - HISTORY_MAX);
      if (toSession) session.push(h);
    };
    let offset = 0;
    let view: View | null = task.firstSearch ? { kind: "search", query: task.firstSearch, fresh: true } : null;
    const trail: View[] = [];
    for (let step = 0; step < MAX_STEPS; step++) {
      await this.gate();
      if (this.stopped) return null;
      if (!view) {
        // The first page is chosen by rule: the person's own saved page.
        if (!task.firstUrl) return null;
        if (!(await this.readable(task.firstUrl))) { this.line(`Skipped this task: ${hostOf(task.firstUrl)} isn't allowed`, "error"); return null; }
        if (!(await this.act({ kind: "navigate", url: task.firstUrl, line: `Opening ${hostOf(task.firstUrl)}` }))) return this.capped();
        note(`Opened ${task.firstUrl}`);
        view = { kind: "tab" };
        this.counts.steps++;
        continue;
      }
      const base = { mission: task.mission, task: { goal: task.goal, personKey: task.personKey }, step };
      let req: StepRequest;
      if (view.kind === "search") {
        req = { ...base, search: view.query, history: [...history] };
      } else {
        let obs: Observation;
        try {
          obs = await this.deps.observe(offset);
        } catch (err) {
          this.line(`Couldn't read this page: ${(err as Error).message}`, "error");
          note("The last page couldn't be read; try another.");
          if (!(await this.goBack(view, trail))) return this.capped();
          view = trail.pop() ?? view;
          continue;
        }
        const wall = wallOf(obs);
        if (wall) { this.wall = wall.why; this.line(`${hostOf(obs.url)} showed ${wall.why}. Smart Scout stopped and sent nothing from it.`, "error", obs.url); return null; }
        const blocked = siteBlock(obs.url, this.allow);
        if (blocked) {
          // A redirect can land somewhere the policy blocks: nothing from it is sent.
          this.line(`Landed on ${hostOf(obs.url)}: ${blocked}. Going back without reading it.`, "error");
          note(`Landed on ${hostOf(obs.url)}, which is blocked; went back.`);
          if (!(await this.goBack(view, trail))) return this.capped();
          view = trail.pop() ?? view;
          continue;
        }
        req = { ...base, observation: obs, history: [...history] };
      }
      let reply: StepReply;
      try {
        reply = await this.deps.step(req);
      } catch (err) {
        const status = (err as { status?: number }).status;
        if (this.ctl.signal.aborted) return null;
        this.line(`StanLead couldn't take this step: ${(err as Error).message}`, "error");
        if (status === 429) return "StanLead asked Smart Scout to slow down (429). Try again in a minute.";
        return null;
      }
      this.counts.steps++;
      const obs: Observation = req.observation ?? reply.page ?? { url: "", title: "", text: "", links: [] };
      if (view.kind === "search" && view.fresh) {
        view.fresh = false;
        const n = reply.page?.links.length ?? 0;
        if (reply.page) this.line(`Searched '${view.query}': ${n} result${n === 1 ? "" : "s"}`, "page");
        note(`Searched '${view.query}'`, true);
      }
      for (const k of reply.kept) {
        this.counts.verified++;
        this.line(keptLine(k), "update", k.url);
        this.deps.emit({ type: "found", kept: k });
        note(`Recorded ${k.kind}: ${k.name}${k.org ? ` (${k.org})` : ""}`, true);
      }
      for (const d of reply.dropped) {
        this.counts.dropped++;
        this.line(`Dropped: ${d.name || "a finding"} (${d.why})`, "error");
        note(`Dropped ${d.kind} ${d.name}: ${d.why}. Quote the page exactly.`);
      }
      this.set(this.state, this.status);
      const s = parseAction(reply.action, obs, this.allow);
      if (s.kind === "record") { if (!reply.kept.length && !reply.dropped.length) note("Recorded nothing."); continue; }
      if (s.kind === "done") { this.line(s.line, ""); return null; }
      if (s.kind === "refused") { this.line(s.line, "error"); note(s.line); continue; }
      if (s.kind === "search") {
        // No tab moves: StanLead runs the search on the next step and sends back its results page.
        this.line(s.line, "page");
        trail.push(view);
        view = { kind: "search", query: s.query, fresh: true };
        offset = 0;
        continue;
      }
      if (s.kind === "scroll" && view.kind === "search") { const why = "Refused: a results page has nothing further down"; this.line(why, "error"); note(why); continue; }
      if (s.kind === "back") {
        if (!trail.length) { const why = "Refused: there is nothing to go back to"; this.line(why, "error"); note(why); continue; }
        if (!(await this.goBack(view, trail))) return this.capped();
        view = trail.pop()!;
        note("Went back");
        offset = 0;
        continue;
      }
      if (s.kind === "navigate" && !(await this.readable(s.url))) {
        note(`She didn't allow ${hostOf(s.url)}; pick another page.`);
        continue;
      }
      if (!(await this.act(s))) return this.capped();
      if (s.kind === "navigate") { trail.push(view); view = { kind: "tab" }; note(`Opened ${s.url}`); offset = 0; }
      else { note(s.line); offset += SCROLL_CHARS; }
    }
    if (!this.stopped) this.line(`Step limit reached (${MAX_STEPS}) for this task.`, "");
    return null;
  }

  /**
   * Back to the previous view. Only tab to tab moves the tab (history back); to or from a results
   * page nothing in the browser changes. False when the action cap is reached.
   */
  private async goBack(view: View, trail: View[]): Promise<boolean> {
    const prev = trail.at(-1);
    if (view.kind === "tab" && prev?.kind === "tab") return this.act({ kind: "back", line: "Going back" });
    if (!prev) return this.act({ kind: "back", line: "Going back" });
    this.line(prev.kind === "search" ? `Back to the results for '${prev.query}'` : "Going back", "page");
    return true;
  }

  private capped(): string | null { return this.counts.actions >= MAX_ACTIONS ? `Reached the ${MAX_ACTIONS}-action limit for a session.` : null; }

  private async readable(url: string): Promise<boolean> {
    if (await this.deps.canRead(url)) return true;
    this.line(`Smart Scout wants to read ${hostOf(url)}. Allow it below, or skip.`, "nudge");
    const was = this.state;
    this.set("paused", `Waiting for you to allow ${hostOf(url)}`);
    const ok = await this.deps.askSite(url);
    if (this.state === "paused" && was === "running") this.set("running", "Smart Scout is browsing in this window…");
    return ok;
  }

  /** Waits 3–6 s, then carries out one page action. False when the action cap is reached. */
  private async act(s: { kind: "navigate"; url: string; line: string } | { kind: "scroll" | "back"; line: string }): Promise<boolean> {
    if (this.counts.actions >= MAX_ACTIONS) return false;
    if (this.counts.actions > 0) { try { await this.deps.sleep(nextGap(this.deps.rand?.()), this.ctl.signal); } catch { return true; } }
    if (this.stopped) return true;
    this.line(s.line, "page", s.kind === "navigate" ? s.url : undefined);
    this.counts.actions++;
    try {
      if (s.kind === "navigate") await this.deps.open(s.url);
      else if (s.kind === "scroll") await this.deps.scroll();
      else await this.deps.back();
    } catch (err) {
      this.line(`That didn't work: ${(err as Error).message}`, "error");
    }
    this.set(this.state, this.status);
    return true;
  }
}

const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
