import { describe, expect, it } from "vitest";
import { sseParser } from "../api";
import { applyEvent, cardLine, chatKey, finish, formatText, forStorage, fromStorage, historyForServer, HISTORY_MAX, safeHref, STORE_MAX, workLabel } from "./model";
import type { ChatEvent, Item, PersonCard } from "./types";

const person: PersonCard = { kind: "person", id: "c1", name: "Rachel Mills", role: "Head of Casting", org: "MrBeast", sourceUrl: "https://rachelmills.com", runId: "r_1", personId: "rachel-mills", actions: ["save"] };

describe("formatText: server text as tokens, never HTML", () => {
  it("bold, line breaks and bare links", () => {
    expect(formatText("Found **2 people**.\nSee https://rachelmills.com/about.")).toEqual([
      { t: "text", s: "Found " }, { t: "bold", s: "2 people" }, { t: "text", s: "." }, { t: "br" },
      { t: "text", s: "See " }, { t: "link", s: "https://rachelmills.com/about", href: "https://rachelmills.com/about" }, { t: "text", s: "." },
    ]);
  });
  it("keeps markup as plain text", () => {
    const t = formatText('<img src=x onerror="alert(1)"> **<b>hi</b>**');
    expect(t).toEqual([{ t: "text", s: '<img src=x onerror="alert(1)"> ' }, { t: "bold", s: "<b>hi</b>" }]);
  });
  it("only http(s) links are opened", () => {
    expect(safeHref("javascript:alert(1)")).toBeUndefined();
    expect(safeHref("data:text/html,x")).toBeUndefined();
    expect(safeHref("https://a.co/x")).toBe("https://a.co/x");
    expect(formatText("javascript:alert(1)")).toEqual([{ t: "text", s: "javascript:alert(1)" }]);
  });
});

describe("history for the server", () => {
  it("folds cards into the assistant turn with their ids, skips work rows and errors", () => {
    const items: Item[] = [
      { id: "1", kind: "user", text: "Find casting producers at MrBeast" },
      { id: "2", kind: "work", steps: ["Searching"], state: "done" },
      { id: "3", kind: "assistant", text: "I found one." },
      { id: "4", kind: "card", card: person, done: "Saved as someone you want to meet" },
      { id: "5", kind: "error", text: "boom" },
      { id: "6", kind: "user", text: "Tap her" },
    ];
    expect(historyForServer(items)).toEqual([
      { role: "user", text: "Find casting producers at MrBeast" },
      { role: "assistant", text: "I found one.\n[person] Rachel Mills, Head of Casting at MrBeast (runId r_1, personId rachel-mills) · Saved as someone you want to meet" },
      { role: "user", text: "Tap her" },
    ]);
  });
  it("keeps the last 20 turns, each at most 4000 chars", () => {
    const items: Item[] = Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, kind: i % 2 ? "assistant" : "user", text: `m${i}`.padEnd(i === 29 ? 5000 : 3, "x") }) as Item);
    const h = historyForServer(items);
    expect(h).toHaveLength(HISTORY_MAX);
    expect(h[0].text.startsWith("m10")).toBe(true);
    expect(h.at(-1)!.text).toHaveLength(4000);
  });
  it("names paths with their ids", () => {
    expect(cardLine({ kind: "path", id: "p", runId: "r_1", pathId: "p1", nodes: ["You", "Nicolas", "Leonice"], receipt: "x" })).toBe("[path] You → Nicolas → Leonice (runId r_1, pathId p1)");
  });
});

describe("events into the conversation", () => {
  const run = (events: ChatEvent[]) => events.reduce<Item[]>((xs, e) => applyEvent(xs, e, "w1"), [{ id: "u", kind: "user", text: "hi" }]);
  it("one working row collects the steps; the reply closes it", () => {
    const xs = run([
      { type: "turn", turnId: "t" }, { type: "progress", text: "Searching 'casting producers at MrBeast'" },
      { type: "progress", text: "Reading rachelmills.com" }, { type: "progress", text: "Reading rachelmills.com" },
      { type: "card", card: person }, { type: "reply", text: "Found Rachel.", suggestions: ["Save her"] }, { type: "done" },
    ]);
    expect(xs.map(x => x.kind)).toEqual(["user", "work", "card", "assistant"]);
    const w = xs[1] as Extract<Item, { kind: "work" }>;
    expect(w.steps).toEqual(["Searching 'casting producers at MrBeast'", "Reading rachelmills.com"]);
    expect(w.state).toBe("done");
    expect(workLabel(w)).toBe("Done · 2 steps");
    expect(xs[3]).toMatchObject({ kind: "assistant", text: "Found Rachel.", suggestions: ["Save her"] });
  });
  it("shows the current step while working, and errors end it", () => {
    const xs = run([{ type: "progress", text: "Checking 14 mutuals on LinkedIn" }]);
    expect(workLabel(xs[1] as Extract<Item, { kind: "work" }>)).toBe("Checking 14 mutuals on LinkedIn");
    const ys = applyEvent(xs, { type: "error", message: "No model" }, "w1");
    expect(ys[1]).toMatchObject({ state: "error" });
    expect(ys.at(-1)).toMatchObject({ kind: "error", text: "No model" });
    expect(finish(xs, "w1", "stopped")[1]).toMatchObject({ state: "stopped" });
  });
  it("say lines are their own bubbles", () => {
    expect(run([{ type: "say", text: "Checking your LinkedIn mutuals with Leonice and Paul…" }]).at(-1)).toMatchObject({ kind: "assistant" });
  });
  it("parses the server's SSE frames with the extension's parser", () => {
    const got: unknown[] = [];
    const feed = sseParser(e => got.push(e.data));
    feed(': open\n\ndata: {"type":"progress","text":"Searching"}\n\n: ping\n\ndata: {"type":"do');
    feed('ne"}\n\n');
    expect(got).toEqual([{ type: "progress", text: "Searching" }, { type: "done" }]);
  });
});

describe("storage", () => {
  it("keeps the newest 150 rows and never stores a live working row", () => {
    const xs: Item[] = [...Array.from({ length: 160 }, (_, i) => ({ id: `${i}`, kind: "user", text: "x" }) as Item), { id: "w", kind: "work", steps: ["a"], state: "working" }];
    const s = forStorage(xs);
    expect(s).toHaveLength(STORE_MAX);
    expect(s.at(-1)).toMatchObject({ state: "stopped" });
  });
  it("drops malformed rows; one key per owner", () => {
    expect(fromStorage([{ id: "a", kind: "user", text: "x" }, { kind: "user" }, null, { id: "b", kind: "evil" }])).toHaveLength(1);
    expect(fromStorage("nope")).toEqual([]);
    expect(chatKey(" https://GitHub.com/x ")).toBe("chat:https://github.com/x");
  });
});
