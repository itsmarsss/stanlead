// pnpm tsx scripts/fix-mutuals.ts --owner <her link> --run <runId> --keep "Name or linkedin url[,…]" [--dry | --apply] [--crm] [--db path]
// Cleans a run after a LinkedIn mutuals call took people who aren't the target's mutuals: everyone
// a mutuals call added who isn't on --keep (the list re-read from LinkedIn; "" keeps nobody) loses
// the call's "linkedin" edges, its tap, suggestion, near entry, paths, messages and run events
// (lib/fix-mutuals.ts). --crm also removes the CRM rows and LinkedIn receipts only that call wrote.
// --dry (the default) prints exactly what would change and writes nothing; --apply writes.
// Stop the app first (or restart it after): a running server keeps the run in memory and would
// save its old copy over the fix.
import { loadDotEnv } from "./load-env";

type Args = { owner?: string; run?: string; keep?: string[]; apply: boolean; crm: boolean; db?: string };

function parse(argv: string[]): Args {
  const a: Args = { apply: false, crm: false };
  if (argv[0] === "--") argv = argv.slice(1);
  for (let i = 0; i < argv.length; i++) {
    const f = argv[i];
    const val = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${f} needs a value`); return v; };
    if (f === "--owner") a.owner = val();
    else if (f === "--run") a.run = val();
    else if (f === "--keep") a.keep = [...(a.keep ?? []), ...val().split(",").map(s => s.trim()).filter(Boolean)];
    else if (f === "--apply") a.apply = true;
    else if (f === "--dry") a.apply = false;
    else if (f === "--crm") a.crm = true;
    else if (f === "--db") a.db = val();
    else throw new Error(`Unknown argument: ${f}`);
  }
  if (!a.owner || !a.run || !a.keep) throw new Error('Usage: --owner <link> --run <runId> --keep "Name[,Name|url…]" ("" keeps nobody) [--dry|--apply] [--crm] [--db path]');
  return a;
}

async function main() {
  loadDotEnv();
  const a = parse(process.argv.slice(2));
  if (a.db) process.env.CACHE_PATH = a.db;
  const { db, events, listCrmRows, listEvidence, loadSnapshot, saveSnapshot } = await import("../lib/db");
  const { claimKey } = await import("../lib/memory");
  const { canonicalOwner } = await import("../lib/db");
  const { applyFix, crmPlan, planFix } = await import("../lib/fix-mutuals");
  const k = claimKey(a.owner!);
  const ownerKey = k && canonicalOwner(k);
  if (!ownerKey) throw new Error(`Not an owner link: ${a.owner}`);
  const snap = loadSnapshot(a.run!);
  if (!snap) throw new Error(`No run ${a.run}`);
  if (snap.ownerKey !== ownerKey) throw new Error(`Run ${a.run} belongs to ${snap.ownerKey ?? "nobody"}, not ${ownerKey}`);
  const evs = events(a.run!);
  const plan = planFix(snap, evs, a.keep!);
  const crm = a.crm ? crmPlan(listCrmRows(ownerKey), listEvidence(ownerKey), plan.remove) : undefined;

  const out = (s: string) => console.log(s);
  out(`${a.apply ? "APPLY" : "DRY RUN"} · run ${snap.id} · "${snap.goal}" · owner ${ownerKey}`);
  out(`keep list: ${a.keep!.length ? a.keep!.join(", ") : "(nobody)"}`);
  if (plan.kept.length) out(`kept (on the list): ${plan.kept.join(", ")}`);
  if (!plan.remove.length) { out("Nothing to change: no one a mutuals call added is missing from the keep list."); return; }
  for (const r of plan.remove) out(`remove ${r.name} (${r.personId}) · came from the mutuals of ${r.targets.join(", ")} · urls ${r.urls.join(" ") || "-"}`);
  const name = (id: string) => (id === "a" ? "You" : snap.people[id]?.name ?? id);
  for (const id of plan.edges) { const e = snap.edges.find(x => x.id === id)!; out(`  edge ${id}: ${name(e.from)} – ${name(e.to)} · "${e.evidenceQuote}"`); }
  for (const pid of plan.taps) out(`  tap ${name(pid)} (closeness ${snap.knows[pid].closeness}, "${snap.knows[pid].voiceNote}")`);
  for (const id of plan.paths) { const p = snap.paths!.find(x => x.id === id)!; out(`  path ${id}: ${p.nodes.map(name).join(" → ")}`); }
  for (const k of plan.messages) out(`  messages ${k}`);
  for (const pid of plan.people) out(`  person ${pid} (${name(pid)}) leaves the run: nothing else links them`);
  for (const e of plan.events) out(`  event #${e.seq} ${e.type}: ${e.change}`);
  if (crm) {
    for (const k of crm.rows) out(`  crm row ${k}`);
    for (const e of crm.evidence) out(`  crm receipt ${e.personKey} · ${e.url} · "${e.quote}"`);
  } else out("  (CRM untouched; add --crm to also remove the CRM rows only this call wrote)");
  if (!a.apply) { out("Nothing written. Re-run with --apply to make these changes (stop the app first)."); return; }

  const fix = applyFix(snap, evs, plan);
  const conn = db();
  conn.transaction(() => {
    saveSnapshot(snap);
    const del = conn.prepare("DELETE FROM run_events WHERE run_id = ? AND seq = ?");
    for (const seq of fix.drop) del.run(snap.id, seq);
    const upd = conn.prepare("UPDATE run_events SET event = ? WHERE run_id = ? AND seq = ?");
    for (const e of fix.rewrite) upd.run(JSON.stringify(e), snap.id, e.seq);
    if (crm) {
      const delRow = conn.prepare("DELETE FROM known_people WHERE owner_key = ? AND person_key = ?");
      const delEv = conn.prepare("DELETE FROM crm_evidence WHERE owner_key = ? AND person_key = ? AND url = ? AND quote = ?");
      for (const k of crm.rows) delRow.run(ownerKey, k);
      for (const e of crm.evidence) delEv.run(ownerKey, e.personKey, e.url, e.quote);
    }
  })();
  out(`Done: ${plan.remove.length} people, ${plan.edges.length} edges, ${plan.taps.length} taps, ${plan.paths.length} paths, ${fix.drop.length + fix.rewrite.length} events${crm ? `, ${crm.rows.length} CRM rows` : ""}. Restart the app so it reloads the run.`);
}

main().catch(err => { console.error((err as Error).message); process.exit(1); });
