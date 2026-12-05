// Precision and recall of the orbit extractor (#13) on hand-labelled pages: the real orbit
// prompt and the real checks (acceptEdge / orgEvidenceOk), compared with what a person marked
// as true links. Used by scripts/orbit-fixtures.ts (live model) and its test (fake model).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { normName } from "../lib/people";
import { extractPage, focalOf } from "../lib/steps/extract";
import { makeTestCtx } from "../lib/testing/ctx";
import type { Page, Person, Ring } from "../lib/types";

export type EdgeFixture = {
  file: string;                       // under eval/fixtures/pages/
  url: string; date?: string;
  synthetic?: boolean;                // hand-written smoke test, not a real page
  focal: { name: string; headline?: string; org?: string; aliases?: string[]; handles?: string[] };
  truth: { name: string; ring: Ring }[];   // every link a person confirmed on this page
};

export type FixtureResult = { file: string; accepted: { name: string; ring: Ring }[]; falseAccepts: string[]; missed: string[]; rejected: number };
export type Summary = { rows: FixtureResult[]; truePositives: number; accepted: number; truth: number; precision: number; recall: number; falseAccepts: number };

export const FIXTURE_DIR = join(process.cwd(), "eval", "fixtures");

export function loadFixtures(dir = FIXTURE_DIR): EdgeFixture[] {
  return JSON.parse(readFileSync(join(dir, "edges.json"), "utf8")) as EdgeFixture[];
}

export async function runFixture(f: EdgeFixture, text: string): Promise<FixtureResult> {
  const focal: Person = {
    id: "d", name: f.focal.name, headline: f.focal.headline, org: f.focal.org,
    aliases: f.focal.aliases ?? [], handles: f.focal.handles ?? [], urls: [],
  };
  const { ctx } = makeTestCtx({
    people: { a: { id: "a", name: "Nobody Fixture-User", aliases: [], handles: [], urls: [] }, d: focal },
    targets: [{ person: focal, fit: 1, fitReason: "", sourceUrl: f.url, sourceQuote: "", named: true }],
  });
  const page: Page = { url: f.url, title: "", text, date: f.date ?? "unknown", domain: new URL(f.url).hostname, via: "direct", links: [] };
  await extractPage(ctx, focalOf(focal), page, { capKey: "d", allowOrgRing: true, foundVia: ["fixture"] });

  const accepted = (ctx.snap.near.d ?? []).map(n => ({ name: ctx.snap.people[n.personId].name, ring: n.ring }));
  const truth = new Set(f.truth.map(t => normName(t.name)));
  const got = new Set(accepted.map(a => normName(a.name)));
  return {
    file: f.file, accepted,
    falseAccepts: accepted.filter(a => !truth.has(normName(a.name))).map(a => a.name),
    missed: f.truth.filter(t => !got.has(normName(t.name))).map(t => t.name),
    rejected: ctx.snap.rejected.length,
  };
}

export async function runAll(fixtures: EdgeFixture[], dir = FIXTURE_DIR): Promise<Summary> {
  const rows: FixtureResult[] = [];
  for (const f of fixtures) rows.push(await runFixture(f, readFileSync(join(dir, "pages", f.file), "utf8")));
  const accepted = rows.reduce((n, r) => n + r.accepted.length, 0);
  const falseAccepts = rows.reduce((n, r) => n + r.falseAccepts.length, 0);
  const truth = fixtures.reduce((n, f) => n + f.truth.length, 0);
  const truePositives = accepted - falseAccepts;
  return {
    rows, truePositives, accepted, truth, falseAccepts,
    precision: accepted ? truePositives / accepted : 1,
    recall: truth ? truePositives / truth : 1,
  };
}
