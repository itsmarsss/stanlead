import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appMarks, BROWSE_PERMISSIONS, DEFAULT_BASE, maskPhone, migrateSettings, parseTheme, resolveTheme, SETTINGS_KEY, signedOut } from "./settings";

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

describe("settings migration (phone identity)", () => {
  it("drops the old typed link from the sync keys: base comes over, no token, setup shows", () => {
    const s = migrateSettings({ base: "https://stanlead.example.com/", owner: " https://example.com/me " }, {});
    expect(s).toEqual({ v: 2, setupDone: false, base: "https://stanlead.example.com", token: "", phone: "", account: "", name: "", linkedin: false, warned: {} });
    expect(JSON.stringify(s)).not.toContain("example.com/me");
  });
  it("a v1 record keeps setup, base, name and LinkedIn, loses its owner, and has to sign in", () => {
    const local = { [SETTINGS_KEY]: { v: 1, setupDone: true, base: "http://localhost:3271", owner: "https://example.com/me", name: "Sam", linkedin: true, warned: { linkedin: true } } };
    const s = migrateSettings({}, local);
    expect(s).toEqual({ v: 2, setupDone: true, base: "http://localhost:3271", token: "", phone: "", account: "", name: "Sam", linkedin: true, warned: { linkedin: true } });
    expect("owner" in s).toBe(false);
  });
  it("a v1 record can't smuggle a token in", () => {
    expect(migrateSettings({}, { [SETTINGS_KEY]: { v: 1, token: "t", phone: "+15555550123" } }).token).toBe("");
  });
  it("keeps a v2 session, with the number masked", () => {
    const local = { [SETTINGS_KEY]: { v: 2, setupDone: true, base: "http://localhost:3000", token: " tok ", phone: "+1 555 555 0123", account: "acct-1", name: "", linkedin: false, warned: {} } };
    expect(migrateSettings({}, local)).toMatchObject({ token: "tok", phone: "+1 •••• 0123", account: "acct-1" });
  });
  it("signing out keeps everything but the session", () => {
    const local = { [SETTINGS_KEY]: { v: 2, setupDone: true, base: "http://localhost:3000", token: "tok", phone: "+1 •••• 0123", account: "a", name: "Sam", linkedin: true, warned: {} } };
    expect(signedOut(migrateSettings({}, local))).toMatchObject({ token: "", phone: "", account: "", setupDone: true, name: "Sam", linkedin: true });
  });
  it("turns LinkedIn on only if Allow Scout on LinkedIn was on, keeping a notice she already confirmed", () => {
    expect(migrateSettings({ scoutAllow: { linkedin: true, x: true }, warned: { "scout-linkedin": true } }, {})).toMatchObject({ linkedin: true, warned: { linkedin: true } });
    expect(migrateSettings({ scoutAllow: { linkedin: true } }, {})).toMatchObject({ linkedin: true, warned: {} });
    expect(migrateSettings({ scoutAllow: { instagram: true }, liButton: true, warned: { "scout-linkedin": true } }, {})).toMatchObject({ linkedin: false, warned: {} });
  });
  it("defaults on empty storage and refuses a bad base", () => {
    expect(migrateSettings({}, {})).toMatchObject({ setupDone: false, base: DEFAULT_BASE, token: "", linkedin: false });
    expect(migrateSettings({ base: "http://evil.example.com" }, {}).base).toBe(DEFAULT_BASE);
  });
  it("prefers the new local record, and cleans it", () => {
    const local = { [SETTINGS_KEY]: { v: 2, setupDone: true, base: "http://localhost:3271/x", token: "tok", phone: "+1 •••• 0123", account: "a", name: " Sam Lee ", linkedin: true, warned: { linkedin: true, junk: "x" } } };
    expect(migrateSettings({ base: "https://old.example.com" }, local))
      .toEqual({ v: 2, setupDone: true, base: "http://localhost:3271", token: "tok", phone: "+1 •••• 0123", account: "a", name: "Sam Lee", linkedin: true, warned: { linkedin: true } });
  });
});

describe("the signed-in line and the app's marks", () => {
  it("masks a number to its country code and last four", () => {
    expect(maskPhone("+1 (555) 555-0123")).toBe("+1 •••• 0123");
    expect(maskPhone("15555550123")).toBe("+1 •••• 0123");
    expect(maskPhone("5555550123")).toBe("•••• 0123");
    expect(maskPhone("+44 7700 900123")).toBe("+44 •••• 0123");
    expect(maskPhone("+1 ••• ••• 0123")).toBe("+1 ••• ••• 0123");
    expect(maskPhone("")).toBe("");
  });
  it("app-mark says signed in yes/no and never who", () => {
    const on = { [SETTINGS_KEY]: { v: 2, token: "secret-token", phone: "+1 •••• 0123", account: "acct-1", linkedin: true } };
    expect(appMarks(on)).toEqual({ "data-stanlead-linkedin": "on", "data-stanlead-signed-in": "yes" });
    expect(JSON.stringify(appMarks(on))).not.toMatch(/secret|0123|acct/);
    expect(appMarks({ [SETTINGS_KEY]: { v: 1, owner: "https://example.com/me" } })).toEqual({ "data-stanlead-linkedin": "off", "data-stanlead-signed-in": "no" });
    expect(appMarks({})).toEqual({ "data-stanlead-linkedin": "off", "data-stanlead-signed-in": "no" });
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
