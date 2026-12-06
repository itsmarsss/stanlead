// LinkedIn Scout's loop (D54), with Chrome and the network injected so it's tested in Node. Two
// jobs, both started by the user from the side panel, in one LinkedIn tab of the visible
// "StanLead Scout" group, at a steady pace (one page action every STEP_MS, a plain fixed
// interval), with Pause and Stop:
// - Sync my connections: read her connections list, scroll one viewport at a time, press the
//   page's own "Show more results" when it's there, until nothing new appears, the cap, a wall,
//   or Stop. Saves in batches of ≤ 200 (POST /api/crm/import).
// - Check mutuals: for each target, open their profile (or find it by a people search, exact
//   name only), open "N mutual connections", read every result card, press "Next" up to 10 pages,
//   and post them to the run (POST /api/run/:id/mutuals).
// Every url goes through allowedLinkedInUrl and every page action through pageCommand's allow-list.
import { allowedLinkedInUrl, CONNECTIONS_URL, detectLinkedInWall, normName, peopleSearchUrl, profileUrl, type LiPerson, type PageCmd, type PageRead, type PageReply } from "./li-read";
import type { LogLine, RunState } from "./scout-runner";

export const STEP_MS = 4_000;
export const DEFAULT_CAP = 500;
export const MAX_CAP = 2_000;
export const IMPORT_BATCH = 200;
export const MAX_RESULT_PAGES = 10;
export const MAX_TARGETS = 10;
/** Rounds in a row with no new connection (after scrolling or Show more) before the list is done. */
export const STALE_ROUNDS = 3;

export interface LiTarget { runId: string; dId: string; name: string; org?: string; linkedinUrl?: string }
export interface MutualsReply { ok?: boolean; added: number; matched: number; tapped: number; paths: number }

export interface LiDeps {
  /** Opens the url in the one LinkedIn tab (created on first use) and waits until it loaded. */
  open(url: string): Promise<void>;
  /** Runs one command in that tab's page script. */
  page(cmd: PageCmd): Promise<PageReply>;
  /** Closes the tab. */
  close(): Promise<void>;
  importBatch(people: LiPerson[]): Promise<{ saved: number }>;
  postMutuals(t: LiTarget, mutuals: LiPerson[], profileUrl: string): Promise<MutualsReply>;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  emit(e: LiEvent): void;
}

export type LiMode = "sync" | "mutuals";
/** What one target's check found, for the chat's tool result (D55). */
export interface TargetResult { dId: string; name: string; found: number; paths: number; note?: string; mutuals?: LiPerson[]; profileUrl?: string }
export type LiEvent =
  | { type: "state"; state: RunState; mode: LiMode | null; status: string; read: number; saved: number; done: number; total: number }
  | { type: "log"; line: LogLine };

class Stop extends Error {
  constructor(readonly state: RunState, readonly status: string) { super(status); }
}

export class LinkedInRunner {
  state: RunState = "idle";
  mode: LiMode | null = null;
  status = "";
  read = 0;
  saved = 0;
  done = 0;
  total = 0;
  /** Per target, filled by mutuals(): what the chat reports back. */
  results: TargetResult[] = [];
  private ctl = new AbortController();
  private resume: (() => void) | null = null;

  constructor(private deps: LiDeps) {}

  private set(state: RunState, status: string) {
    this.state = state; this.status = status;
    this.deps.emit({ type: "state", state, mode: this.mode, status, read: this.read, saved: this.saved, done: this.done, total: this.total });
  }
  private log(line: LogLine) { this.deps.emit({ type: "log", line }); }
  private progress(status: string) { this.set(this.state, status); }

  pause() { if (this.state === "running") this.set("paused", "Paused. Resume when you're ready."); }
  resumeRun() {
    if (this.state !== "paused") return;
    this.set("running", this.mode === "sync" ? this.syncLine() : "Checking mutuals on LinkedIn…");
    this.resume?.(); this.resume = null;
  }
  stop() {
    if (this.state !== "running" && this.state !== "paused") return;
    this.ctl.abort();
    this.resume?.(); this.resume = null;
  }

  private syncLine = () => `Read ${this.read} connection${this.read === 1 ? "" : "s"} · saved ${this.saved}`;

  /** Waits out a pause; throws Stop once stopped. */
  private async gate(): Promise<void> {
    while (this.state === "paused" && !this.ctl.signal.aborted) await new Promise<void>(r => { this.resume = r; });
    if (this.ctl.signal.aborted) throw new Stop("stopped", "Stopped.");
  }

  /** The steady pace: one page action every STEP_MS. */
  private async step(): Promise<void> {
    try { await this.deps.sleep(STEP_MS, this.ctl.signal); } catch { /* stopped */ }
    await this.gate();
  }

  private async open(url: string): Promise<void> {
    const ok = allowedLinkedInUrl(url);
    if (!ok.ok) throw new Stop("stopped", `Scout refused to open ${url}: ${ok.why}.`);
    await this.gate();
    await this.deps.open(url);
  }

  private async readPage(): Promise<PageRead> {
    const r = await this.deps.page({ op: "read" });
    if (!r.ok || !("kind" in r)) throw new Stop("stopped", `Couldn't read the LinkedIn page: ${r.ok ? "no text" : r.why}.`);
    const wall = detectLinkedInWall(r);
    if (wall) {
      this.log({ kind: "Stopped", cls: "error", text: `LinkedIn showed ${wall.why}. Scout stopped and sent nothing from that page.`, url: r.url });
      throw new Stop("stopped", `Stopped at ${wall.why}. Nothing was sent from that page.`);
    }
    return r;
  }

  private async act(cmd: PageCmd): Promise<boolean> {
    const r = await this.deps.page(cmd);
    if (!r.ok) { this.log({ kind: "Refused", cls: "", text: r.why }); return false; }
    return true;
  }

  private async begin(mode: LiMode, status: string, run: () => Promise<string>): Promise<void> {
    if (this.state === "running" || this.state === "paused") return;
    this.ctl = new AbortController();
    this.mode = mode; this.read = 0; this.saved = 0; this.done = 0; this.total = 0; this.results = [];
    this.set("running", status);
    let end: { state: RunState; status: string };
    try {
      end = { state: "done", status: await run() };
    } catch (err) {
      end = err instanceof Stop ? { state: err.state, status: err.status }
        : { state: "stopped", status: `Scout stopped: ${(err as Error).message}` };
      if (err instanceof Stop && err.status === "Stopped." && mode === "sync") end.status = `Stopped. ${this.syncLine()}.`;
    }
    await this.deps.close().catch(() => {});
    this.log({ kind: end.state === "done" ? "Done" : "Stopped", cls: end.state === "done" ? "done" : "error", text: end.status });
    this.set(end.state, end.status);
  }

  // ---- Sync my connections ----

  sync(cap = DEFAULT_CAP): Promise<void> {
    const limit = Math.max(1, Math.min(MAX_CAP, Math.floor(cap) || DEFAULT_CAP));
    return this.begin("sync", "Opening your LinkedIn connections…", async () => {
      const seen = new Set<string>();
      let pending: LiPerson[] = [];
      const flush = async (all = false) => {
        while (pending.length >= IMPORT_BATCH || (all && pending.length)) {
          const batch = pending.slice(0, IMPORT_BATCH);
          pending = pending.slice(batch.length);
          const r = await this.deps.importBatch(batch);
          this.saved += r.saved;
          this.progress(this.syncLine());
        }
      };
      try {
        await this.open(CONNECTIONS_URL);
        this.log({ kind: "Page", cls: "page", text: "Your LinkedIn connections", url: CONNECTIONS_URL });
        let stale = 0;
        for (;;) {
          await this.gate();
          const page = await this.readPage();
          if (page.kind !== "connections") throw new Stop("stopped", "LinkedIn didn't show your connections list. Is this browser signed in to LinkedIn?");
          const fresh = page.connections.filter(c => !seen.has(c.url)).slice(0, limit - seen.size);
          for (const c of fresh) { seen.add(c.url); pending.push(c); }
          this.read = seen.size;
          this.progress(this.syncLine());
          await flush();
          if (seen.size >= limit) return `Done at the ${limit}-connection cap. ${this.syncLine()}.`;
          stale = fresh.length ? 0 : stale + 1;
          if (stale >= STALE_ROUNDS) return `Done: no new connections appeared. ${this.syncLine()}.`;
          if (!fresh.length && page.controls.showMore) await this.act({ op: "click", control: "show-more" });
          else await this.act({ op: "scroll" });
          await this.step();
        }
      } finally {
        await flush(true).catch(err => this.log({ kind: "Error", cls: "error", text: `Couldn't save the last ${pending.length}: ${(err as Error).message}` }));
      }
    });
  }

  // ---- Check mutuals for my targets ----

  mutuals(targets: LiTarget[]): Promise<void> {
    const list = targets.slice(0, MAX_TARGETS);
    return this.begin("mutuals", "Checking mutuals on LinkedIn…", async () => {
      this.total = list.length;
      let found = 0, paths = 0;
      for (const [i, t] of list.entries()) {
        await this.gate();
        if (i > 0) await this.step();
        try {
          const r = await this.mutualsFor(t);
          if (r) { found += r.found; paths += r.paths; }
          this.results.push({ dId: t.dId, name: t.name, found: r?.found ?? 0, paths: r?.paths ?? 0, ...(r?.note ? { note: r.note } : {}),
            ...(r?.mutuals ? { mutuals: r.mutuals } : {}), ...(r?.profileUrl ? { profileUrl: r.profileUrl } : {}) });
        } catch (err) {
          if (err instanceof Stop) throw err;
          this.results.push({ dId: t.dId, name: t.name, found: 0, paths: 0, note: `StanLead couldn't take the mutuals: ${(err as Error).message}` });
          const status = (err as { status?: number }).status;
          this.log({ kind: "Error", cls: "error", text: `${t.name} · StanLead couldn't take the mutuals: ${(err as Error).message}` });
          if (status === 429) throw new Stop("stopped", "StanLead asked Scout to slow down (429). Try again in a minute.");
        }
        this.done++;
        this.progress(`Checked ${this.done} of ${this.total} target${this.total === 1 ? "" : "s"} · ${found} mutual${found === 1 ? "" : "s"}`);
      }
      return `Done: ${this.done} target${this.done === 1 ? "" : "s"}, ${found} mutual${found === 1 ? "" : "s"}, ${paths} new warm path${paths === 1 ? "" : "s"}.`;
    });
  }

  private async mutualsFor(t: LiTarget): Promise<{ found: number; paths: number; note?: string; mutuals?: LiPerson[]; profileUrl?: string }> {
    const who = t.org ? `${t.name} (${t.org})` : t.name;
    let profile = t.linkedinUrl ? profileUrl(t.linkedinUrl) : undefined;
    if (!profile) {
      const url = peopleSearchUrl(t.name, t.org);
      await this.open(url);
      const page = await this.readPage();
      const hit = page.results.find(c => normName(c.name) === normName(t.name));
      if (!hit) { this.log({ kind: "Not found", cls: "", text: `${who} · no LinkedIn result with exactly that name`, url }); return { found: 0, paths: 0, note: "no LinkedIn result with exactly that name" }; }
      profile = hit.url;
      await this.step();
    }
    await this.open(profile);
    const page = await this.readPage();
    const shown = page.profile?.name ?? "";
    if (shown && normName(shown) !== normName(t.name) && !normName(shown).split(" ").some(w => normName(t.name).split(" ").includes(w))) {
      this.log({ kind: "Skipped", cls: "", text: `${who} · that profile is ${shown}'s`, url: profile }); return { found: 0, paths: 0, note: `that profile is ${shown}'s` };
    }
    const link = page.profile?.mutualsUrl;
    if (!link) { this.log({ kind: "No mutuals", cls: "", text: `${who} · LinkedIn shows no mutual connections`, url: profile }); return { found: 0, paths: 0, note: "LinkedIn shows no mutual connections" }; }
    this.log({ kind: "Page", cls: "page", text: `${who} · ${page.profile?.mutualCount ?? "some"} mutual connection${page.profile?.mutualCount === 1 ? "" : "s"}`, url: profile });
    await this.step();
    await this.open(link);
    const people = new Map<string, LiPerson>();
    for (let n = 1; n <= MAX_RESULT_PAGES; n++) {
      const res = await this.readPage();
      const before = people.size;
      for (const c of res.results) if (normName(c.name) !== normName(t.name)) people.set(c.url, c);
      if (n > 1 && people.size === before) break;           // the same page again: the list ended
      if (!res.controls.next || n === MAX_RESULT_PAGES) break;
      if (!(await this.act({ op: "click", control: "next" }))) break;
      await this.step();
    }
    // The list is the cards read above, never the profile's mutuals line (a hint: "X, Y and 12
    // other mutual connections"). A list longer than the profile's own count is a misread: keep
    // only the people both agree on.
    let mutuals = [...people.values()];
    let note: string | undefined;
    const count = page.profile?.mutualCount, hint = (page.profile?.mutualHint ?? []).map(normName);
    if (count !== undefined && mutuals.length > count) {
      const agreed = mutuals.filter(m => hint.includes(normName(m.name)));
      note = `LinkedIn's list showed ${mutuals.length} people but ${t.name}'s profile says ${count}; kept ${agreed.length} the profile names`;
      this.log({ kind: "Checked", cls: "", text: `${who} · ${note}`, url: link });
      mutuals = agreed;
    } else if (!mutuals.length && count) {
      note = `LinkedIn says ${count} mutual connection${count === 1 ? "" : "s"}, but Scout couldn't read the list`;
    }
    const r = await this.deps.postMutuals(t, mutuals.map(m => ({ name: m.name, url: m.url, ...(m.headline ? { headline: m.headline } : {}) })), profile);
    this.log({ kind: "Changed", cls: "update", text: `${who} · ${mutuals.length} mutual${mutuals.length === 1 ? "" : "s"} (${r.added} new, ${r.matched} already in the orbit), ${r.paths} warm path${r.paths === 1 ? "" : "s"}`, url: link });
    return { found: mutuals.length, paths: r.paths, mutuals, profileUrl: profile, ...(note ? { note } : {}) };
  }
}
