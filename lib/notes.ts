// Voice notes (dev/docs/05-pipeline.md § Know taps and voice notes, § Step 5, D22). A tap with a
// voiceNote is parsed in the background straight away (onVoiceNote), so step 5 rarely waits;
// step 5 parses whatever is still missing or changed.
import { createHash } from "node:crypto";
import * as store from "./db";
import { llm } from "./llm";
import { notePrompt } from "./prompts/note";
import type { RunHandle } from "./registry";
import type { ParsedNote } from "./types";
import { norm, tok } from "./verify";

const SHARED_WORDS = 12;
const OVERLAP = 0.6;

export const noteHash = (voiceNote: string) => createHash("sha1").update(voiceNote.trim()).digest("hex").slice(0, 16);

/** sharedContext must take at least 60% of its words from the transcript; else its first 12 words. */
export function groundSharedContext(shared: string, transcript: string): string {
  const said = new Set(tok(norm(transcript)));
  const words = tok(norm(shared));
  const firstWords = transcript.trim().split(/\s+/).slice(0, SHARED_WORDS).join(" ");
  if (!words.length) return firstWords;
  const hits = words.filter(w => said.has(w)).length;
  return hits / words.length >= OVERLAP ? shared.trim().split(/\s+/).slice(0, SHARED_WORDS).join(" ") : firstWords;
}

// One parse per (run, person, note): the know route's background parse and step 5 share it.
const inflight = new WeakMap<RunHandle, Map<string, Promise<ParsedNote | null>>>();

/** Parses the tapped person's voice note into snap.parsedNotes, unless it's already parsed. */
export function parseNote(h: RunHandle, personId: string, signal?: AbortSignal): Promise<ParsedNote | null> {
  const know = h.snap.knows[personId];
  const note = know?.voiceNote?.trim();
  if (!note) return Promise.resolve(null);
  const hash = noteHash(note);
  const have = h.snap.parsedNotes[personId];
  if (have?.hash === hash) return Promise.resolve(have);
  let runs = inflight.get(h);
  if (!runs) { runs = new Map(); inflight.set(h, runs); }
  const key = `${personId}|${hash}`;
  const running = runs.get(key);
  if (running) return running;
  const p = (async () => {
    const person = h.snap.people[personId];
    const out = await llm({
      tier: "fast", tag: "note", signal, schema: notePrompt.schema,
      prompt: notePrompt.build({ name: person?.name ?? personId, headline: person?.headline, voiceNote: note }),
    }, h);
    if (!out) return null;
    const parsed: ParsedNote = { ...out, sharedContext: groundSharedContext(out.sharedContext, note), hash };
    // The note may have been edited or removed while this was parsing.
    if (h.snap.knows[personId]?.voiceNote?.trim() === note) h.snap.parsedNotes[personId] = parsed;
    return parsed;
  })().finally(() => runs!.delete(key));
  runs.set(key, p);
  return p;
}

/** Drops parsed notes whose tap (or voice note) is gone, so they can't change a score. */
export function pruneNotes(h: RunHandle): void {
  for (const id of Object.keys(h.snap.parsedNotes)) {
    const note = h.snap.knows[id]?.voiceNote?.trim();
    if (!note || noteHash(note) !== h.snap.parsedNotes[id].hash) delete h.snap.parsedNotes[id];
  }
}

// Called by the know route after it stores a tap with a voiceNote. Failures are ignored here:
// step 5 parses anything that's still missing, and reports errors there.
export function onVoiceNote(h: RunHandle, personId: string): void {
  parseNote(h, personId)
    .then(p => { if (p) store.saveSnapshot(h.snap); })
    .catch(() => {});
}
