import { describe, expect, it } from "vitest";
import type { Person, Target } from "@/lib/types";
import { allNudges, parseFrame, seedFromRun, sortPeople, summary, type CrmPerson } from "./crm";

const p = (name: string, o: Partial<CrmPerson> = {}): CrmPerson => ({
  personKey: name.toLowerCase(), name, wantToMeet: false, tags: [], source: "save", urls: [], handles: [],
  firstSeen: 0, lastSeen: 0, evidence: [], nudges: [], ...o,
});
const person = (id: string, name: string, o: Partial<Person> = {}): Person => ({ id, name, aliases: [], handles: [], urls: [], ...o });

describe("lab crm", () => {
  it("summarizes and sorts the CRM, nudges newest first", () => {
    const list = [
      p("Ann", { closeness: 1, lastSeen: 5 }),
      p("Bo", { closeness: 3, wantToMeet: true, nudges: [{ kind: "new_post", text: "posted", url: "u1", at: 1 }] }),
      p("Cy", { lastSeen: 9, wantToMeet: true, nudges: [{ kind: "job_change", text: "moved", url: "u2", at: 7 }] }),
    ];
    expect(summary(list)).toEqual({ people: 3, knowWell: 1, wantToMeet: 2, nudges: 2 });
    expect(sortPeople(list).map(x => x.name)).toEqual(["Bo", "Ann", "Cy"]);
    expect(allNudges(list).map(n => n.name)).toEqual(["Cy", "Bo"]);
  });

  it("seeds tapped people with closeness and targets as want to meet", () => {
    const d = person("d", "Dee Target", { org: "Shopify" });
    const targets = [{ person: d, fit: 0.8, fitReason: "", sourceUrl: "https://x.com/d", sourceQuote: "", named: false } as Target];
    const bodies = seedFromRun("https://github.com/me", {
      knows: { b: { personId: "b", closeness: 3, at: 1 }, n: { personId: "n", closeness: 2, at: 1 } },
      people: { b: person("b", "Bea", { urls: ["https://b.dev"] }), n: person("n", "No Url") },
      targets,
    });
    expect(bodies).toEqual([
      { owner: "https://github.com/me", person: { name: "Bea", url: "https://b.dev" }, closeness: 3, tags: ["from run"] },
      { owner: "https://github.com/me", person: { name: "Dee Target", org: "Shopify", url: "https://x.com/d" }, wantToMeet: true, tags: ["from run", "target"] },
    ]);
  });

  it("parses SSE frames by event line or data.type", () => {
    expect(parseFrame('event: scout.page\ndata: {"url":"u"}')).toEqual({ type: "scout.page", data: { url: "u" } });
    expect(parseFrame('data: {"type":"scout.done","n":2}')).toEqual({ type: "scout.done", data: { type: "scout.done", n: 2 } });
    expect(parseFrame(": ping")).toBeNull();
  });
});
