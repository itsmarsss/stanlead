// A-side suggestions, "We think you know them" (dev/docs/05-pipeline.md § A-side suggestions,
// #14, D19). Cheap research on A's own public footprint, run inside the orbit queue at priority
// 90: A's links plus 2-3 searches, at most 8 pages, extracted with the orbit prompt (focal = A,
// no org ring). A checked A-person edge goes into snap.aLinked; when that person is also in a
// target's orbit, extract.ts emits person.suggested. It only suggests: a path needs a tap.
import { normName } from "../people";
import { registerOrbitWork, type OrbitQueue } from "../queue";
import { search } from "../search";
import type { RunSnapshot } from "../types";
import { focalOf, orbitState, processResult } from "./extract";
import { soft } from "./shared";
import type { StepCtx } from "./types";
import { asideObjective } from "../objectives";

export const ASIDE_PRIORITY = 90;
const TOP_N = 4;
const MAX_LINKS = 3;

/**
 * The A-side queries: collabs and interviews by name, each anchored to A's org (else 1-2
 * distinctive words from A's about line), and the best handle for creators. The bare name found
 * namesakes in live runs (Dec 5): "Marcus Chen", a SaaS founder, got a cardiologist's co-speaker.
 * With nothing to anchor on, the name searches are skipped rather than run bare.
 */
export function asideQueries(snap: RunSnapshot): string[] {
  const a = snap.people.a;
  const out: string[] = [];
  const anchor = a ? asideAnchor(snap) : "";
  // A one-word name finds strangers, not A.
  if (a && anchor && normName(a.name).split(" ").length >= 2) {
    out.push(`"${a.name}" collab OR collaboration OR "worked with" OR featuring ${anchor}`, `"${a.name}" podcast OR interview ${anchor}`);
  }
  const handle = a?.handles[0]?.replace(/^@/, "");
  if (snap.normalized?.isCreator && handle) out.push(`"${handle}"`);
  return out;
}

const MAX_ABOUT_WORDS = 2;
// Words that say nothing about which person of that name this is.
const STOP = new Set(("the and for with from that this who what our your their about into over just also very " +
  "i'm im am are was were been being have has had will would can could i me my we us you they them she her he him his its " +
  "work works working worked love loves based help helps helping make makes making people things stuff currently").split(" "));

/** A's org, quoted, else up to two distinctive words from the about line; "" when there are none. */
export function asideAnchor(snap: RunSnapshot): string {
  const org = (snap.normalized?.orgs[0] ?? snap.people.a?.org ?? "").trim();
  if (org) return `"${org.replace(/"/g, "")}"`;
  const about = snap.profile.about?.trim() || snap.normalized?.aboutA.trim() || "";
  const nameWords = new Set(normName(snap.profile.name).split(" "));
  const words = [...new Set(about.split(/[^\p{L}\p{N}'&+.-]+/u).map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")))]
    .filter(w => w.length >= 3 && /\p{L}/u.test(w) && !/\d/.test(w) && !STOP.has(w.toLowerCase()) && !nameWords.has(w.toLowerCase()));
  // Capitalised words (YouTube, SaaS, Toronto) first: they're the most distinctive.
  const caps = words.filter(w => /\p{Lu}/u.test(w));
  return [...caps, ...words.filter(w => !caps.includes(w))].slice(0, MAX_ABOUT_WORDS).join(" ");
}

export function asideWork(q: OrbitQueue, ctx: StepCtx) {
  const st = orbitState(ctx);
  const a = ctx.snap.people.a;
  if (!st || !a) return;
  const focal = () => focalOf(ctx.snap.people.a);
  const page = (r: { url: string; snippet?: string; title?: string; publishedDate?: string }, via: string) => ({
    priority: ASIDE_PRIORITY, kind: "aside" as const,
    run: async () => { await processResult(ctx, st, focal(), r, { capKey: "aside", allowOrgRing: false, foundVia: [via] }); },
  });

  // A's own links were read (and cached) in step 1, so these cost one extraction each.
  ctx.snap.profile.links.slice(0, MAX_LINKS).forEach((url, i) => q.push(page({ url }, `A:link${i + 1}`)));
  asideQueries(ctx.snap).forEach((query, i) => q.push({
    priority: ASIDE_PRIORITY, kind: "aside",
    run: async () => {
      if (q.pagesLeft("aside") <= 0) return;
      const results = await soft(() => search(query, TOP_N, ctx.signal, ctx.run, asideObjective(ctx.snap.people.a ?? a)), []);
      for (const r of results) q.push(page(r, `A:q${i + 1}`));
    },
  }));
}

registerOrbitWork(asideWork);
