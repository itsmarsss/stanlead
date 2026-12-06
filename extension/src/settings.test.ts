import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BROWSE_PERMISSIONS, DEFAULT_BASE, migrateSettings, parseTheme, resolveTheme, SETTINGS_KEY } from "./settings";

const manifest = JSON.parse(readFileSync(new URL("../static/manifest.json", import.meta.url), "utf8"));

describe("setup's one permission click (D55)", () => {
  it("asks for exactly the manifest's optional permissions and hosts, nothing more", () => {
    expect([...BROWSE_PERMISSIONS.permissions].sort()).toEqual([...manifest.optional_permissions].sort());
    expect([...BROWSE_PERMISSIONS.origins].sort()).toEqual([...manifest.optional_host_permissions].sort());
  });
  it("keeps the required permissions narrow: no <all_urls>, no broad host up front", () => {
    expect(manifest.permissions).not.toContain("<all_urls>");
    expect(manifest.host_permissions).toEqual(["http://localhost:3000/*"]);
    expect(manifest.permissions).not.toContain("tabs");
  });
});

describe("settings migration from the old Options keys", () => {
  it("brings base and owner over, and still shows setup once", () => {
    const s = migrateSettings({ base: "https://stanlead.example.com/", owner: " https://github.com/itsmarsss " }, {});
    expect(s).toEqual({ v: 1, setupDone: false, base: "https://stanlead.example.com", owner: "https://github.com/itsmarsss", name: "", linkedin: false, warned: {} });
  });
  it("turns LinkedIn on only if Allow Scout on LinkedIn was on, keeping a notice she already confirmed", () => {
    expect(migrateSettings({ scoutAllow: { linkedin: true, x: true }, warned: { "scout-linkedin": true } }, {})).toMatchObject({ linkedin: true, warned: { linkedin: true } });
    expect(migrateSettings({ scoutAllow: { linkedin: true } }, {})).toMatchObject({ linkedin: true, warned: {} });
    expect(migrateSettings({ scoutAllow: { instagram: true }, liButton: true, warned: { "scout-linkedin": true } }, {})).toMatchObject({ linkedin: false, warned: {} });
  });
  it("defaults on empty storage and refuses a bad base", () => {
    expect(migrateSettings({}, {})).toMatchObject({ setupDone: false, base: DEFAULT_BASE, owner: "", linkedin: false });
    expect(migrateSettings({ base: "http://evil.example.com" }, {}).base).toBe(DEFAULT_BASE);
  });
  it("prefers the new local record, and cleans it", () => {
    const local = { [SETTINGS_KEY]: { setupDone: true, base: "http://localhost:3271/x", owner: "https://a.co", name: " Kenny Wu ", linkedin: true, warned: { linkedin: true, junk: "x" } } };
    expect(migrateSettings({ base: "https://old.example.com", owner: "https://old.co" }, local))
      .toEqual({ v: 1, setupDone: true, base: "http://localhost:3271", owner: "https://a.co", name: "Kenny Wu", linkedin: true, warned: { linkedin: true } });
  });
});

describe("theme setting", () => {
  it("parses what storage holds and defaults to system", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("system")).toBe("system");
    for (const v of [undefined, null, "", "Dark", 1, {}]) expect(parseTheme(v)).toBe("system");
  });
  it("follows the browser only on system", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});
