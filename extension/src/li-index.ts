// Her LinkedIn graph's job runner (D56), with Chrome and the network injected so it's tested in
// Node. Jobs come from StanLead (GET /api/li/jobs?claim=…): the web app's onboarding, the chat's
// index_network, and the server after each run. They run one at a time, in ONE LinkedIn tab of the
// visible "StanLead" group, at D54's steady pace (one page action every STEP_MS), with caps per job,
// per session and per day:
// - sync_connections: D54's "Sync my connections" (LinkedInRunner.sync; the import also writes her
//   1st degree into the graph), then her own top card (/in/me/): her current company and school are
//   queued as 2nd-degree index jobs (onboarding: no clicks after setup).
// - index: LinkedIn's people search for the keyword with the 2nd- (or 3rd+-) degree filter, each
//   result card read (title only) with its insight line as shared links, page after page with the
//   page's own Next (allow-listed), up to maxPages. A job looking for one target that isn't 2nd
//   degree then reads one 3rd+ page. Each page is posted to POST /api/li/ingest as it's read.
// It stops at any wall (sign-in, security check) and sends nothing from that page.
import { allowedLinkedInUrl, detectLinkedInWall, normName, type PageCmd, type PageReply } from "./li-read";
import { networkSearchUrl, OWN_PROFILE_URL, type Degree, type NetworkCard, type NetworkRead } from "./li-net";
import { TEST_MODE } from "./test-mode";

export const STEP_MS = TEST_MODE?.stepMs ?? 4_000;
export const DEFAULT_PAGES = 5;
export const MAX_PAGES = 10;
/** Jobs one session (panel or StanLead tab open) runs; pages her LinkedIn is read on per day. */
export const MAX_SESSION_JOBS = 8;
export const MAX_PAGES_PER_DAY = 60;
export const SYNC_CAP = 500;
/** Her company and school queued after a sync (onboarding), at most. */
export const MAX_SEED_JOBS = 4;

export interface IndexJob { id: string; kind: "sync_connections" | "index"; keyword?: string; degree?: Degree; target?: string; maxPages?: number }
export interface IngestPerson { url: string; name: string; headline?: string; org?: string; location?: string; degree: 1 | 2 | 3; photo?: string }
export interface IngestLink { a: string; b?: string; bName?: string; via: "shared" }
export type JobPatch = { state: "pending" | "running" | "done" | "failed"; pages?: number; found?: number; note?: string };
export interface IndexStatus { state: "idle" | "running" | "held" | "stopped"; label: string; jobId?: string; pages?: number; maxPages?: number; found?: number; queued: number }

export interface IndexDeps {
  open(url: string): Promise<void>;
  /** The page script's graph read of the LinkedIn tab. */
  read(): Promise<NetworkRead | { ok: false; why: string }>;
  /** One of D54's allow-listed page commands (here: scroll to the bottom, Next). */
  page(cmd: PageCmd): Promise<PageReply>;
  close(): Promise<void>;
  ingest(b: { people: IngestPerson[]; links: IngestLink[]; jobId: string }): Promise<unknown>;
  report(id: string, p: JobPatch): Promise<unknown>;
  /** Queues a new job on StanLead (her company and school after a sync). */
  queue(j: { kind: "index"; keyword: string; degree: Degree; source: "onboarding" }): Promise<unknown>;
  /** D54's connections sync in the same tab; progress gets how many it read, and of how many LinkedIn shows (D59). */
  sync(cap: number, progress: (read: number, shown?: number) => void, signal: AbortSignal): Promise<{ read: number; saved: number; status: string; stopped: boolean }>;
  /** Pages still allowed today; spend() takes one. */
  pagesLeft(): Promise<number>;
  spend(): Promise<void>;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  emit(s: IndexStatus): void;
}

class Wall extends Error {}
class Stopped extends Error {}

const around = (j: IndexJob) => `your network around ${j.keyword}${j.degree === 3 ? " (3rd degree)" : ""}`;

export class LinkedInIndexer {
  private queue: IndexJob[] = [];
  private ran = 0;
  private running = false;
  private held = false;
  private release: (() => void) | null = null;
  private ctl = new AbortController();
  status: IndexStatus = { state: "idle", label: "", queued: 0 };

  constructor(private deps: IndexDeps) {}

  /** Jobs still to run this session (the cap counts what already ran). */
  room(): number { return Math.max(0, MAX_SESSION_JOBS - this.ran - this.queue.length - (this.running ? 1 : 0)); }
  get busy(): boolean { return this.running || this.queue.length > 0; }

  private set(s: Omit<IndexStatus, "queued">) {
    this.status = { ...s, queued: this.queue.length };
    this.deps.emit(this.status);
  }

  /** Adds jobs (up to the session cap) and starts the loop if it isn't running. Returns how many were taken. */
  add(jobs: IndexJob[]): number {
    const take = jobs.slice(0, this.room());
    this.queue.push(...take);
    if (take.length && !this.running) void this.loop();
    return take.length;
  }

  /** While held (a chat LinkedIn tool is using LinkedIn), the indexer waits between page actions. */
  hold(on: boolean) {
    this.held = on;
    if (!on) { this.release?.(); this.release = null; }
    if (on && this.running) this.set({ ...this.status, state: "held", label: `Paused while StanLead uses LinkedIn for the chat` });
  }

  /** A line from the tab (D59: no browser control, so it reads with page scripts), shown as the status until the next step. */
  note(text: string) { if (this.running) this.set({ ...this.status, label: text }); }

  /** Stops after the current page action; jobs not started go back to StanLead's queue. */
  stop() {
    this.ctl.abort();
    void this.giveBack();
    this.release?.(); this.release = null;
  }

  private async giveBack() {
    const left = this.queue;
    this.queue = [];
    for (const j of left) await this.deps.report(j.id, { state: "pending" }).catch(() => {});
  }

  private async gate() {
    while (this.held && !this.ctl.signal.aborted) await new Promise<void>(r => { this.release = r; });
    if (this.ctl.signal.aborted) throw new Stopped("stopped");
  }

  private async step() {
    try { await this.deps.sleep(STEP_MS, this.ctl.signal); } catch { /* stopped */ }
    await this.gate();
  }

  private async open(url: string) {
    const ok = allowedLinkedInUrl(url);
    if (!ok.ok) throw new Error(`refused ${url}: ${ok.why}`);
    await this.gate();
    await this.deps.open(url);
  }

  /** Reads the tab; throws Wall (and sends nothing) on a sign-in or security page. */
  private async read(): Promise<NetworkRead> {
    const r = await this.deps.read();
    if (!r.ok) throw new Error(`couldn't read the LinkedIn page: ${r.why}`);
    const wall = detectLinkedInWall(r);
    if (wall) throw new Wall(`LinkedIn showed ${wall.why}`);
    return r;
  }

  private async loop() {
    this.running = true;
    if (this.ctl.signal.aborted) this.ctl = new AbortController();
    try {
      while (this.queue.length && !this.ctl.signal.aborted) {
        const job = this.queue.shift()!;
        this.ran++;
        try {
          await this.gate();
          const r = job.kind === "sync_connections" ? await this.sync(job) : await this.index(job);
          await this.deps.report(job.id, { state: "done", ...r }).catch(() => {});
        } catch (err) {
          const note = err instanceof Stopped ? "stopped: the StanLead panel or tab closed" : (err as Error).message;
          await this.deps.report(job.id, { state: "failed", note: note.slice(0, 300) }).catch(() => {});
          if (err instanceof Wall || err instanceof Stopped) {
            await this.giveBack();
            this.set({ state: "stopped", label: err instanceof Wall ? `Stopped: ${note}. Nothing was sent from that page.` : "Stopped." });
            return;
          }
          if ((err as { status?: number }).status === 429) { await this.giveBack(); this.set({ state: "stopped", label: "StanLead asked to slow down. Indexing resumes next time." }); return; }
          if ((err as { status?: number }).status === 401) { this.set({ state: "stopped", label: "Signed out of StanLead. Sign in again to keep indexing." }); return; }
        }
        if (this.queue.length) await this.step().catch(() => {});
      }
      this.set({ state: "idle", label: "" });
    } finally {
      this.running = false;
      await this.deps.close().catch(() => {});
    }
  }

  // ---- index ----

  private async index(job: IndexJob): Promise<{ pages: number; found: number; note?: string }> {
    const degree: Degree = job.degree === 3 ? 3 : 2;
    const max = Math.max(1, Math.min(MAX_PAGES, job.maxPages ?? DEFAULT_PAGES));
    const found = new Map<string, NetworkCard>();
    let pages = 0, note: string | undefined;
    const progress = () => this.set({ state: "running", label: `Indexing ${around({ ...job, degree })}: ${pages} of ${max} page${max === 1 ? "" : "s"}`, jobId: job.id, pages, maxPages: max, found: found.size });
    progress();
    const readPages = async (d: Degree, limit: number) => {
      await this.open(networkSearchUrl(job.keyword!, d));
      for (let n = 1; n <= limit; n++) {
        if ((await this.deps.pagesLeft()) <= 0) { note = "today's page cap is reached"; return; }
        await this.deps.page({ op: "scroll", to: "bottom" });   // D59: the last cards and Next render late
        const r = await this.read();
        await this.deps.spend();
        if (r.kind !== "search") throw new Error("LinkedIn didn't show search results. Is this browser signed in to LinkedIn?");
        const fresh = r.cards.filter(c => !found.has(c.url));
        for (const c of fresh) found.set(c.url, c);
        if (d === 2) pages = n; else pages++;
        await this.deps.ingest({
          jobId: job.id,
          people: fresh.map(c => ({ url: c.url, name: c.name, degree: c.degree ?? d,
            ...(c.headline ? { headline: c.headline } : {}), ...(c.org ? { org: c.org } : {}), ...(c.location ? { location: c.location } : {}), ...(c.photo ? { photo: c.photo } : {}) })),
          // Shared links only from a 2nd-degree card: its insight line names her own connections.
          links: fresh.filter(c => (c.degree ?? d) === 2).flatMap(c => c.mutuals.map(m => ({ a: c.url, ...(m.url ? { b: m.url } : {}), bName: m.name, via: "shared" as const }))),
        });
        await this.deps.report(job.id, { state: "running", pages, found: found.size }).catch(() => {});
        progress();
        if (n > 1 && !fresh.length) return;                     // the same page again: the list ended
        if (!r.next || n === limit) return;
        await this.step();
        const pressed = await this.deps.page({ op: "click", control: "next" });
        if (!pressed.ok) return;
        await this.step();
      }
    };
    await readPages(degree, max);
    // A target not found at 2nd degree: one 3rd+ page, so the run knows how far they are.
    const want = job.target ? normName(job.target) : "";
    if (want && degree === 2 && !note && ![...found.values()].some(c => normName(c.name) === want)) {
      await this.step();
      await readPages(3, 1);
    }
    return { pages, found: found.size, ...(note ? { note } : {}) };
  }

  // ---- sync, then her company and school ----

  private async sync(job: IndexJob): Promise<{ pages: number; found: number; note?: string }> {
    this.set({ state: "running", label: "Reading your LinkedIn connections", jobId: job.id, found: 0 });
    const r = await this.deps.sync(SYNC_CAP, (read, shown) => {
      this.set({ state: "running", label: `Reading your LinkedIn connections: ${read}${shown ? ` of ~${shown}` : " so far"}`, jobId: job.id, found: read });
      void this.deps.report(job.id, { state: "running", found: read }).catch(() => {});
    }, this.ctl.signal);
    if (this.ctl.signal.aborted) throw new Stopped("stopped");
    if (r.stopped) throw /stopped at|security|sign-in/i.test(r.status) ? new Wall(r.status.replace(/^Stopped at /i, "LinkedIn showed ").replace(/\. Nothing was sent.*$/, "")) : new Error(r.status);
    await this.step();
    // Her own profile's top card: the seeds of 2nd-degree indexing.
    await this.open(OWN_PROFILE_URL);
    const me = await this.read();
    const seeds = [...(me.own?.orgs ?? []), ...(me.own?.schools ?? [])].slice(0, MAX_SEED_JOBS);
    for (const keyword of seeds) await this.deps.queue({ kind: "index", keyword, degree: 2, source: "onboarding" }).catch(() => {});
    return { pages: 0, found: r.read, ...(seeds.length ? { note: `then indexing around ${seeds.join(", ")}` } : {}) };
  }
}
