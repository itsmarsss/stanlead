// Step 5 · Notes (dev/docs/05-pipeline.md § Step 5, #15). Parses any voice note that hasn't been
// parsed yet, or changed since, all at once (llm() queues them on the fast pool). Usually the
// background parse started by the tap has already done it.
import { parseNote, pruneNotes } from "../notes";
import type { Step } from "./types";

export const notes: Step = {
  id: "notes",
  label: "Reading your notes",
  timeoutMs: 8_000,
  async run(ctx) {
    pruneNotes(ctx.run);
    const ids = Object.values(ctx.snap.knows).filter(k => k.voiceNote?.trim()).map(k => k.personId);
    await Promise.all(ids.map(id => parseNote(ctx.run, id, ctx.signal)));
  },
};
