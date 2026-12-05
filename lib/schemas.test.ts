import { describe, expect, it } from "vitest";
import { KnowBody, MessagesBody, RunRequest, VouchFields } from "./schemas";

describe("request schemas", () => {
  it("RunRequest trims and enforces the 04 limits", () => {
    const ok = RunRequest.parse({ profile: { name: " Kay ", links: ["https://stan.example/kay"] }, goal: "  a brand deal  " });
    expect(ok.goal).toBe("a brand deal");
    expect(ok.profile.name).toBe("Kay");
    expect(RunRequest.safeParse({ profile: { name: "Kay", links: [] }, goal: "hey" }).success).toBe(false);
    expect(RunRequest.safeParse({ profile: { name: "Kay", links: ["ftp://x.example"] }, goal: "a brand deal" }).success).toBe(false);
    expect(RunRequest.safeParse({ profile: { name: "Kay", links: Array(6).fill("https://x.example") }, goal: "a brand deal" }).success).toBe(false);
    expect(RunRequest.safeParse({ profile: { name: "Kay", about: "x".repeat(201), links: [] }, goal: "a brand deal" }).success).toBe(false);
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
