// pnpm exec tsx scripts/search-smoke.ts — 10 searches in parallel (one site:linkedin.com/in), then
// reads the top result of each. Target: all done in < 15 s, >= 8 pages with >= 300 characters.
import { loadDotEnv } from "./load-env";
import { fetchPage } from "../lib/fetchPage";
import { search } from "../lib/search";

const QUERIES = [
  '"creator partnerships manager" skincare brand',
  '"head of influencer marketing" beauty brand interview',
  'site:linkedin.com/in "Creator Partnerships" "Glow Recipe"',
  '"guest booker" podcast interview',
  '"partnerships lead" indie skincare brand team',
  'VidCon 2025 speakers creator economy panel',
  '"influencer marketing" agency team about page',
  'beauty creator brand deal case study 2025',
  '"head of partnerships" startup podcast episode',
  '"creator program manager" interview',
];

async function main() {
  loadDotEnv();
  const t0 = Date.now();
  const rows = await Promise.all(QUERIES.map(async q => {
    const s0 = Date.now();
    try {
      const results = await search(q, 5);
      const top = results[0];
      const sMs = Date.now() - s0;
      if (!top) return { q, sMs, note: "no results" };
      const p0 = Date.now();
      const page = await fetchPage(top.url, top.snippet, { publishedDate: top.publishedDate, title: top.title });
      return { q, sMs, pMs: Date.now() - p0, url: top.url, provider: top.provider, via: page?.via ?? "failed",
        len: page?.text.length ?? 0, date: page?.date ?? "-", links: page?.links.length ?? 0 };
    } catch (e) {
      return { q, sMs: Date.now() - s0, note: String(e) };
    }
  }));
  for (const r of rows) console.log(JSON.stringify(r));
  const good = rows.filter(r => "len" in r && (r.len ?? 0) >= 300).length;
  const total = Date.now() - t0;
  console.log(`\n${good}/${QUERIES.length} pages with >= 300 chars, ${total} ms total` +
    (total < 15_000 && good >= 8 ? " — PASS" : " — FAIL (target: < 15 s and >= 8)"));
  if (total >= 15_000 || good < 8) process.exitCode = 1;
}

main().catch(e => { console.error(String(e)); process.exit(1); });
