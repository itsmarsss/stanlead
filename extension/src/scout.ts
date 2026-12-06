// Turns Scout's server events into log lines. Pure; tolerant of extra or missing fields.
import type { ScoutEvent } from "./api";

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** One log line per event, from whatever fields the server sends. */
export function scoutLine(e: ScoutEvent): { kind: string; cls: string; text: string; url?: string } {
  const d = (e.data && typeof e.data === "object" ? e.data : {}) as Record<string, unknown>;
  const who = str(d.name) || str(d.person);
  const url = str(d.url) || undefined;
  switch (e.event) {
    case "scout.page":
      return { kind: "Page", cls: "page", text: [who, str(d.title) || url || "page"].filter(Boolean).join(" · "), url };
    case "scout.update": {
      const changes = Array.isArray(d.changes) ? d.changes.map(c => (typeof c === "string" ? c : JSON.stringify(c))).join("; ") : "";
      const field = str(d.field);
      const what = changes || (field ? `${field}: ${str(d.from) || "?"} → ${str(d.to) || "?"}` : str(d.text) || str(d.summary));
      return { kind: "Changed", cls: "update", text: [who, what].filter(Boolean).join(" · ") || JSON.stringify(d), url };
    }
    case "scout.nudge":
      return { kind: "Nudge", cls: "nudge", text: str(d.text) || str(d.message) || [who, str(d.summary)].filter(Boolean).join(" · "), url };
    case "scout.done": {
      const n = (k: string) => (typeof d[k] === "number" ? `${d[k]} ${k}` : "");
      return { kind: "Done", cls: "done", text: [n("pages"), n("updates"), n("nudges")].filter(Boolean).join(", ") || "Finished." };
    }
    default:
      return { kind: e.event, cls: "", text: typeof e.data === "string" ? e.data : JSON.stringify(e.data) };
  }
}

