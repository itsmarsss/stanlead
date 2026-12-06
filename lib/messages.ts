// Messages and things to talk about for one path (dev/docs/05-pipeline.md § Step 7, D27, #16).
// Shared by step 7 (top 3 paths) and POST /api/messages (regenerate, paths 4–5, generic style).
// After writing, every proper noun must appear in the inputs: one regeneration with
// "Do not mention: …", then whatever is still unknown is returned as `flagged`.
import { hooksWithPlaces } from "./hooks";
import { llm } from "./llm";
import { messagesPrompt, type MessagesInput, type MessagesOut } from "./prompts/messages";
import type { RunHandle } from "./registry";
import { finalCloseness } from "./score";
import { canonicalUrl } from "./search";
import type { Hook, Messages, Path, RunSnapshot } from "./types";
import { norm, tok } from "./verify";

export const WRITE_TEMPERATURE = 0.4;

export const msgKey = (pathId: string, style: Messages["style"]) => style === "generic" ? `${pathId}#generic` : pathId;

const COMMON_CAPS = new Set(["I", "Hi", "Hey", "Hello", "Thanks", "Thank", "Best", "Cheers",
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  "January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December",
  "LinkedIn", "Instagram", "TikTok", "YouTube", "Twitter", "X", "Zoom", "Google", "Gmail", "Stan"]);

/** Capitalised words (not starting a sentence) that never appear in the prompt's inputs. */
export function unknownProperNouns(m: Messages, inputs: string): string[] {
  const allowed = new Set(tok(norm(inputs)));
  const tp = [...m.talkingPoints.withB, ...m.talkingPoints.withD.map(p => p.point)];
  const text = [m.toB, m.forwardable, m.toD, m.subjectLine, ...tp].filter(Boolean).join("\n");
  const out = new Set<string>();
  for (const sentence of text.split(/(?<=[.!?])\s+|\n/)) {
    sentence.split(/\s+/).forEach((w, i) => {
      const clean = w.replace(/[^\p{L}\p{N}'@-]/gu, "").replace(/['’]s$/u, "");   // "Maya's" is Maya
      if (i === 0 || !/^\p{Lu}/u.test(clean) || COMMON_CAPS.has(clean)) return;
      if (!allowed.has(norm(clean))) out.add(clean);
    });
  }
  return [...out];
}

/** The prompt inputs for one path, from the run snapshot. */
export function messagesInput(snap: RunSnapshot, path: Path, style: Messages["style"], tone?: "casual" | "formal"): MessagesInput {
  const [, second] = path.nodes;
  const dId = path.nodes.at(-1)!;
  const d = snap.people[dId];
  const b = path.kind === "known" ? undefined : snap.people[second];
  const n = snap.normalized;
  const linkEdges = path.edges.filter(e => path.kind === "known"
    ? [e.from, e.to].includes("a") && [e.from, e.to].includes(dId)
    : [e.from, e.to].includes(second) && [e.from, e.to].includes(dId));
  const org = path.kind === "company" && path.orgEvidence
    ? { name: b?.org ?? d?.org ?? "", quote: path.orgEvidence.quote, url: path.orgEvidence.url }
    : undefined;
  return {
    aName: snap.people.a?.name ?? snap.profile.name,
    aboutA: n?.aboutA ?? snap.profile.about ?? "",
    intent: n?.goal.intent ?? snap.goal,
    kind: path.kind,
    b: b ? { name: b.name, headline: b.headline } : undefined,
    d: { name: d?.name ?? dId, headline: d?.headline },
    sharedContext: snap.parsedNotes[second]?.sharedContext ?? null,
    closeness: snap.knows[second] ? finalCloseness(snap.knows[second], snap.parsedNotes[second]) : undefined,
    edges: linkEdges.map(e => ({ relation: e.relation, quote: e.evidenceQuote, url: e.evidenceUrl })),
    org,
    hooks: hooksWithPlaces(snap, dId),     // shared places too (D39), so talking points can cite them
    styleSamples: style === "mine" ? n?.styleSamples ?? [] : [],
    style, tone,
  };
}

/** Model output → Messages: drops the B-side fields on known paths and any talking-point url that isn't a hook. */
export function toMessages(out: MessagesOut, kind: Path["kind"], style: Messages["style"], hooks: Hook[]): Messages {
  const hookUrls = new Set(hooks.map(h => canonicalUrl(h.url)));
  const known = kind === "known";
  const str = (s?: string | null) => (s?.trim() ? s.trim() : undefined);
  const m: Messages = {
    toD: out.toD.trim(),
    talkingPoints: {
      withB: known ? [] : (out.talkingPoints.withB ?? []).map(s => s.trim()).filter(Boolean),
      withD: (out.talkingPoints.withD ?? []).filter(p => p.point.trim()).map(p => ({
        point: p.point.trim(),
        url: p.url && hookUrls.has(canonicalUrl(p.url)) ? p.url : null,
      })),
    },
    style,
  };
  const subject = str(out.subjectLine);
  if (subject) m.subjectLine = subject;
  if (!known) {
    const toB = str(out.toB), fw = str(out.forwardable);
    if (toB) m.toB = toB;
    if (fw) m.forwardable = fw;
  }
  return m;
}

export type Written = { messages: Messages; flagged?: string[] };

/** Writes one path's messages. null when the model call failed (nothing is stored). */
export async function writeMessages(
  h: RunHandle | undefined, snap: RunSnapshot, path: Path,
  o: { style: Messages["style"]; tone?: "casual" | "formal"; signal?: AbortSignal },
): Promise<Written | null> {
  const input = messagesInput(snap, path, o.style, o.tone);
  const prompt = messagesPrompt.build(input);
  const call = (p: string) => llm({
    tier: "strong", tag: "messages", temperature: WRITE_TEMPERATURE, signal: o.signal,
    schema: messagesPrompt.schema, prompt: p,
  }, h);
  const first = await call(prompt);
  if (!first) return null;
  const m1 = toMessages(first, path.kind, o.style, input.hooks);
  const unknown = unknownProperNouns(m1, prompt);
  if (!unknown.length) return { messages: m1 };
  // The avoid line is not an input: words checked against the original prompt only.
  const second = await call(messagesPrompt.build({ ...input, avoid: unknown }));
  if (!second) return { messages: m1, flagged: unknown };
  const m2 = toMessages(second, path.kind, o.style, input.hooks);
  const still = unknownProperNouns(m2, prompt);
  return still.length ? { messages: m2, flagged: still } : { messages: m2 };
}
