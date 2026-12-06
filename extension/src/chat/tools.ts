// The chat's client tools (D55): what StanLead asks this browser to do, run in the side panel (an
// extension page, so it has chrome.tabs and chrome.scripting) in the visible "StanLead" tab group.
// - browse: open one public page, read its visible text once (scout-read.js), close it.
// - linkedin_mutuals / linkedin_sync_connections (D54, only with "Use my LinkedIn too" on): the
//   salvaged LinkedInRunner in ONE LinkedIn tab; it only reads, scrolls and presses LinkedIn's own
//   "Show more results" / "Next", never Connect, Message or Follow, and never types.
// Every tool checks its permissions first and fails in words; nothing here asks Chrome for more
// (that needs a click: the chat shows an "Allow" button instead).
import { importConnections, postMutuals } from "../api";
import { LI_ORIGIN } from "../li-read";
import { liTab } from "../li-worker";
import { LinkedInRunner, type LiEvent } from "../li-runner";
import { originPattern, readInTab, sleep } from "../tabs";
import type { ClientTool, LiTargetArg } from "./types";

export const TEXT_MAX = 12_000;
export const LINKS_MAX = 100;

export class NeedsPermission extends Error {}

export interface ToolCtx { base: string; owner: string; linkedin: boolean; windowId?: number; signal: AbortSignal; progress: (text: string) => void }

async function need(origins: string[]): Promise<void> {
  const ok = await chrome.permissions.contains({ permissions: ["tabs", "tabGroups"], origins }).catch(() => false);
  if (!ok) throw new NeedsPermission("StanLead isn't allowed to open tabs in this browser yet. Press Allow StanLead to browse, then ask again.");
}

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** Checks a tool's args and that it may run here (pure apart from nothing); null = fine. */
export function refuseTool(tool: string, args: Record<string, unknown>, linkedin: boolean): string | null {
  if (tool === "browse") {
    const u = args.url;
    if (!isStr(u) || !originPattern(u)) return "browse needs an http(s) url";
    if (/^https?:\/\/([a-z0-9-]+\.)*linkedin\.com(\/|$)/i.test(u) && !linkedin) return "LinkedIn is off in this browser. Turn on Use my LinkedIn too in StanLead's settings.";
    return null;
  }
  if (tool === "linkedin_mutuals" || tool === "linkedin_sync_connections") {
    if (!linkedin) return "LinkedIn is off in this browser. Turn on Use my LinkedIn too in StanLead's settings.";
    if (tool === "linkedin_mutuals") {
      const t = args.targets;
      if (!Array.isArray(t) || !t.length || !t.every(x => x && isStr((x as LiTargetArg).runId) && isStr((x as LiTargetArg).dId) && isStr((x as LiTargetArg).name))) return "linkedin_mutuals needs targets with runId, dId and name";
    }
    return null;
  }
  return `this browser doesn't know the tool ${tool}`;
}

/** Runs one client tool; the result is what gets POSTed to /api/chat/tool-result. */
export async function runTool(tool: ClientTool, args: Record<string, unknown>, c: ToolCtx): Promise<unknown> {
  const why = refuseTool(tool, args, c.linkedin);
  if (why) throw new Error(why);
  if (tool === "browse") {
    const url = String(args.url);
    await need([originPattern(url)!]);
    c.progress(`Reading ${hostOf(url)}`);
    const r = await readInTab(url, c.windowId, c.signal);
    return { url: r.url, title: r.title, text: r.text.slice(0, TEXT_MAX), links: r.links.slice(0, LINKS_MAX) };
  }
  await need([`${LI_ORIGIN}/*`]);
  const tab = liTab(c.windowId, { note: text => { runner.note(text); c.progress(text); }, stop: why => { runner.note(why); runner.stop(); } });
  const runner = new LinkedInRunner({
    open: url => tab.open(url),
    page: cmd => tab.page(cmd),
    close: () => tab.close(),
    importBatch: people => importConnections(c.base, c.owner, people),
    postMutuals: (t, mutuals, profileUrl) => postMutuals(c.base, c.owner, t.runId, { dId: t.dId, profileUrl, mutuals }),
    sleep,
    emit: (e: LiEvent) => { if (e.type === "state" && e.state === "running" && e.status) c.progress(e.status); },
  });
  c.signal.addEventListener("abort", () => runner.stop(), { once: true });
  if (tool === "linkedin_sync_connections") {
    const cap = Number(args.cap);
    await runner.sync(Number.isFinite(cap) && cap > 0 ? cap : undefined);
    return { read: runner.read, saved: runner.saved, status: runner.status };
  }
  const targets = (args.targets as LiTargetArg[]).map(t => ({ runId: t.runId, dId: t.dId, name: t.name, ...(t.org ? { org: t.org } : {}), ...(t.linkedinUrl ? { linkedinUrl: t.linkedinUrl } : {}) }));
  c.progress(`Checking your LinkedIn mutuals with ${targets.map(t => t.name.split(" ")[0]).join(" and ")}`);
  await runner.mutuals(targets);
  return { targets: runner.results, status: runner.status };
}

const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
