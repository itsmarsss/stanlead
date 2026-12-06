import { describe, expect, it } from "vitest";
import { KnowBody, MessagesBody, ProfileSchema, RunRequest, VouchFields } from "./schemas";

describe("request schemas", () => {
  it("a profile is a name or a link, at least one (D48)", () => {
    expect(ProfileSchema.parse({ links: ["https://stan.store/erintreloar"] })).toEqual({ links: ["https://stan.store/erintreloar"] });
    expect(ProfileSchema.parse({ name: "Erin Treloar" })).toEqual({ name: "Erin Treloar", links: [] });
    const none = ProfileSchema.safeParse({ about: "beauty creator", links: [] });
    expect(none.success).toBe(false);
    expect(!none.success && none.error.issues[0]).toMatchObject({ message: "Give a name or a link", path: ["name"] });
    expect(ProfileSchema.safeParse({ name: "  ", links: [] }).success).toBe(false);
    expect(ProfileSchema.safeParse({ links: ["https://x.example"], extra: 1 }).success).toBe(false);
    expect(RunRequest.safeParse({ profile: { links: ["https://linktr.ee/kay"] }, goal: "a brand deal" }).success).toBe(true);
  });

  it("RunRequest trims and enforces the 04 limits", () => {
    const ok = RunRequest.parse({ profile: { name: " Kay ", links: ["https://stan.example/kay"] }, goal: "  a brand deal  " });
    expect(ok.goal).toBe("a brand deal");
    expect(ok.profile.name).toBe("Kay");
    expect(RunRequest.safeParse({ profile: { name: "Kay", links: [] }, goal: "hey" }).success).toBe(false);
    expect(RunRequest.safeParse({ profile: { name: "Kay", links: ["ftp://x.example"] }, goal: "a brand deal" }).success).toBe(false);
    expect(RunRequest.safeParse({ profile: { name: "Kay", links: Array(6).fill("https://x.example") }, goal: "a brand deal" }).success).toBe(false);
    expect(RunRequest.safeParse({ profile: { name: "Kay", about: "x".repeat(201), links: [] }, goal: "a brand deal" }).success).toBe(false);
  });

  it("RunRequest takes up to 10 known names (D49), each 3-80 characters", () => {
    const base = { profile: { name: "Kay", links: [] }, goal: "a brand deal" };
    const ok = RunRequest.parse({ ...base, knows: [{ name: " Arina Hemati ", closeness: 3, note: "we did a collab" }, { name: "Sam Okafor" }] });
    expect(ok.knows).toEqual([{ name: "Arina Hemati", closeness: 3, note: "we did a collab" }, { name: "Sam Okafor" }]);
    expect(RunRequest.parse(base).knows).toBeUndefined();
    expect(RunRequest.safeParse({ ...base, knows: [{ name: "Al" }] }).success).toBe(false);
    expect(RunRequest.safeParse({ ...base, knows: [{ name: "x".repeat(81) }] }).success).toBe(false);
    expect(RunRequest.safeParse({ ...base, knows: [{ name: "Sam Okafor", closeness: 4 }] }).success).toBe(false);
    expect(RunRequest.safeParse({ ...base, knows: [{ name: "Sam Okafor", org: "x" }] }).success).toBe(false);
    expect(RunRequest.safeParse({ ...base, knows: Array(11).fill({ name: "Sam Okafor" }) }).success).toBe(false);
  });

  it("KnowBody accepts tap, untap and dismiss only", () => {
    expect(KnowBody.safeParse({ personId: "p", closeness: 2 }).success).toBe(true);
    expect(KnowBody.safeParse({ personId: "p", remove: true }).success).toBe(true);
    expect(KnowBody.safeParse({ personId: "p", dismiss: true }).success).toBe(true);
    expect(KnowBody.safeParse({ personId: "p", closeness: 4 }).success).toBe(false);
    expect(KnowBody.safeParse({ personId: "p", closeness: 1, voiceNote: "x".repeat(1001) }).success).toBe(false);
  });

  it("MessagesBody and VouchFields check their enums", () => {
    expect(MessagesBody.safeParse({ runId: "r", pathId: "p", tone: "casual" }).success).toBe(true);
    expect(MessagesBody.safeParse({ runId: "r", pathId: "p", tone: "rude" }).success).toBe(false);
    expect(VouchFields.safeParse({ k: "t", level: "intro" }).success).toBe(true);
    expect(VouchFields.safeParse({ k: "t", level: "maybe" }).success).toBe(false);
  });
});
