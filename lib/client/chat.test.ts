import { describe, expect, it } from "vitest";
import {
  applyEvent, chatKey, cleanOwner, extensionPresent, finish, forStorage, formatText, fromStorage, historyForServer, NEEDS_EXTENSION,
  noExtensionResult, OWNER_KEY, personAct, readChat, runHref, safeHref, sseFeed, STORE_MAX, withInstallHint, workLabel,
  type ChatEvent, type Item, type PersonCard,
} from "./chat";

const person = (over: Partial<PersonCard> = {}): PersonCard => ({ kind: "person", id: "p1", name: "Rachel Mills", role: "Casting producer", org: "MrBeast", actions: ["save", "know_well", "know_bit", "dismiss"], ...over });

describe("event reducer", () => {
  it("folds progress into one working row and ends it on reply", () => {
    let xs: Item[] = [{ id: "u1", kind: "user", text: "Find casting producers at MrBeast" }];
    xs = applyEvent(xs, { type: "progress", text: "Searching" }, "w1");
    xs = applyEvent(xs, { type: "progress", text: "Searching" }, "w1");
    xs = applyEvent(xs, { type: "progress", text: "Reading mrbeast.com" }, "w1");
    expect(xs.filter(x => x.kind === "work")).toHaveLength(1);
    expect(workLabel(xs[1] as Extract<Item, { kind: "work" }>)).toBe("Reading mrbeast.com");
    xs = applyEvent(xs, { type: "card", card: person() }, "w1");
    xs = applyEvent(xs, { type: "reply", text: "Here they are.", suggestions: ["a", "b", "c", "d", "e"] }, "w1");
    const w = xs[1] as Extract<Item, { kind: "work" }>;
    expect(w.state).toBe("done");
    expect(workLabel(w)).toBe("Done · 2 steps");
    expect(xs.map(x => x.kind)).toEqual(["user", "work", "card", "assistant"]);
    expect((xs[3] as Extract<Item, { kind: "assistant" }>).suggestions).toHaveLength(4);
  });

  it("an error ends the row as an error; client_tool and turn change nothing; never mutates", () => {
    const start: Item[] = [{ id: "w1", kind: "work", steps: ["x"], state: "working" }];
    const frozen = JSON.stringify(start);
    expect(applyEvent(start, { type: "turn", turnId: "t" }, "w1")).toBe(start);
    expect(applyEvent(start, { type: "client_tool", callId: "c", tool: "browse", args: {} }, "w1")).toBe(start);
    const xs = applyEvent(start, { type: "error", message: "Boom" }, "w1");
    expect((xs[0] as Extract<Item, { kind: "work" }>).state).toBe("error");
    expect(xs[1]).toMatchObject({ kind: "error", text: "Boom" });
    expect(JSON.stringify(start)).toBe(frozen);
    expect(finish(xs, "w1", "stopped")).toEqual(xs);   // only a working row changes
  });

  it("parses SSE chunks split anywhere, skipping pings and junk", () => {
    const got: ChatEvent[] = [];
    const feed = sseFeed(e => got.push(e));
    const raw = `: ping\n\ndata: {"type":"turn","turnId":"t1"}\n\ndata: {"type":"progress","text":"Sea`;
    feed(raw); feed(`rching"}\r\n\r\ndata: not json\n\ndata: {"nope":1}\n\n`);
    expect(got).toEqual([{ type: "turn", turnId: "t1" }, { type: "progress", text: "Searching" }]);
  });
});

describe("text and links", () => {
  it("bold, breaks and http(s) links only", () => {
    expect(formatText("**Rachel** at https://mrbeast.com.\nok")).toEqual([
      { t: "bold", s: "Rachel" }, { t: "text", s: " at " }, { t: "link", s: "https://mrbeast.com", href: "https://mrbeast.com" }, { t: "text", s: "." }, { t: "br" }, { t: "text", s: "ok" },
    ]);
    expect(safeHref("javascript:alert(1)")).toBeUndefined();
    expect(safeHref("https://x.com/a")).toBe("https://x.com/a");
  });
});

describe("cards", () => {
  it("maps person buttons to act bodies like the extension", () => {
    expect(personAct(person({ runId: "r1", personId: "x" }), "know_well")).toEqual({ act: "tap", runId: "r1", personId: "x", closeness: 3 });
    expect(personAct(person({ runId: "r1", personId: "x" }), "dismiss")).toEqual({ act: "dismiss", runId: "r1", personId: "x" });
    expect(personAct(person({ sourceUrl: "https://a.com/r" }), "save")).toEqual({ act: "save", person: { name: "Rachel Mills", headline: "Casting producer", org: "MrBeast", url: "https://a.com/r" }, wantToMeet: true });
    expect(personAct(person({ personKey: "k" }), "know_bit")).toMatchObject({ act: "save", personKey: "k", closeness: 2 });
    expect(personAct(person(), "save")).toEqual({ error: expect.any(String) });
  });

  it("history folds cards into the assistant turn and leaves out work rows and hints", () => {
    const xs: Item[] = [
      { id: "u", kind: "user", text: "hi" },
      { id: "w", kind: "work", steps: ["a"], state: "done" },
      { id: "c", kind: "card", card: person({ runId: "r1", personId: "x" }), done: "Saved" },
      { id: "x", kind: "install", tool: "browse" },
      { id: "a", kind: "assistant", text: "Found one." },
    ];
    expect(historyForServer(xs)).toEqual([
      { role: "user", text: "hi" },
      { role: "assistant", text: "[person] Rachel Mills, Casting producer at MrBeast (runId r1, personId x) · Saved\nFound one." },
    ]);
  });

  it("links a run into the results view", () => expect(runHref("run 1")).toBe("/?run=run%201"));
});

describe("persistence", () => {
  it("keys per owner, case-insensitively", () => {
    expect(chatKey(" https://GitHub.com/itsmarsss ")).toBe("stanlead.chat:https://github.com/itsmarsss");
    expect(OWNER_KEY).toBe("stanlead.chat.owner");
  });

  it("stores the newest rows with working rows stopped, and reads back only good rows", () => {
    const xs: Item[] = Array.from({ length: STORE_MAX + 5 }, (_, i) => ({ id: `u${i}`, kind: "user" as const, text: String(i) }));
    xs.push({ id: "w", kind: "work", steps: [], state: "working" });
    const stored = forStorage(xs);
    expect(stored).toHaveLength(STORE_MAX);
    expect(stored.at(-1)).toMatchObject({ state: "stopped" });
    expect(fromStorage([{ id: "a", kind: "user", text: "x" }, { kind: "user" }, null, { id: "b", kind: "evil" }, { id: "c", kind: "install", tool: "browse" }]).map(x => x.id)).toEqual(["a", "c"]);
    expect(readChat("{bad json").items).toEqual([]);
    expect(readChat(JSON.stringify({ chatId: "chat_1", items: [{ id: "a", kind: "user", text: "x" }] }))).toMatchObject({ chatId: "chat_1", items: [{ id: "a" }] });
  });
});

describe("owner", () => {
  it("accepts what the server accepts", () => {
    expect(cleanOwner("https://github.com/itsmarsss")).toBe("https://github.com/itsmarsss");
    expect(cleanOwner("github.com/itsmarsss")).toBe("https://github.com/itsmarsss");
    expect(cleanOwner("me@x.com")).toBe("me@x.com");
    expect(cleanOwner("itsmarsss")).toBeNull();
    expect(cleanOwner("http://localhost")).toBeNull();
  });
});

describe("browser tools from the web", () => {
  it("detects the extension's mark on <html>", () => {
    expect(extensionPresent({ hasAttribute: n => n === "data-stanlead-extension" })).toBe(true);
    expect(extensionPresent({ hasAttribute: () => false })).toBe(false);
    expect(extensionPresent(null)).toBe(false);
  });

  it("answers in words the model repeats, and shows the install hint once per turn", () => {
    const r = noExtensionResult("browse", false);
    expect(r.ok).toBe(false);
    expect(r.error).toContain(NEEDS_EXTENSION);
    let xs: Item[] = [{ id: "u", kind: "user", text: "read this" }];
    xs = withInstallHint(xs, "browse");
    xs = withInstallHint(xs, "linkedin_mutuals");
    expect(xs.filter(x => x.kind === "install")).toHaveLength(1);
    xs = withInstallHint([...xs, { id: "u2", kind: "user", text: "again" }], "browse");
    expect(xs.filter(x => x.kind === "install")).toHaveLength(2);
  });
});
