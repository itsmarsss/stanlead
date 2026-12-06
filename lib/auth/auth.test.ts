// D65: phone login. Codes (format, hashing, expiry, 5 tries, rate limits), the routes end to end
// (start → verify → me → logout), the session owning every owner-taking route, and linking a link.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canonicalOwner, db, getOtp, listCrmRows, phoneVerified } from "../db";
import { savePerson } from "../crm";
import { resetEnvForTests } from "../env";
import { resetLimitsForTests, takeToken } from "../http";
import { ownerKeyFor } from "../memory";
import { linkOwner } from "../owners";
import { checkCode, issueCode } from "./otp";
import { CODE_TTL_MS, hashCode, looksLikeCode, maskPhone, MAX_ATTEMPTS, newCode, normalizePhone, RESEND_AFTER_MS, sameHash, SENDS_PER_HOUR } from "./phone";
import { createSession, ownerFrom, SESSION_COOKIE, sessionFrom } from "./session";
import { codeText, setSmsForTests } from "./sms";

const PHONE = "+15550100123", OTHER = "+15550100145";
const GH = "https://github.com/example-founder", GH_KEY = "web:github.com/example-founder";
const sent: { to: string; text: string }[] = [];

beforeEach(() => {
  vi.stubEnv("MEMORY", "1");
  resetEnvForTests();
  setSmsForTests(async (to, text) => { sent.push({ to, text }); });
});
afterEach(() => {
  sent.length = 0;
  setSmsForTests(undefined);
  resetLimitsForTests();
  vi.unstubAllEnvs();
  resetEnvForTests();
  db().exec("DELETE FROM otp_codes; DELETE FROM sessions; DELETE FROM verified_phones; DELETE FROM owner_aliases; DELETE FROM known_people;");
});

const req = (url: string, init: { method?: string; body?: unknown; cookie?: string; ip?: string } = {}) => new Request(`http://localhost:3000${url}`, {
  method: init.method ?? (init.body ? "POST" : "GET"),
  headers: { "content-type": "application/json", "x-real-ip": init.ip ?? "6.6.6.6", ...(init.cookie ? { cookie: init.cookie } : {}) },
  ...(init.body ? { body: JSON.stringify(init.body) } : {}),
});
const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];

describe("phone numbers and codes (pure)", () => {
  it("normalises to E.164 with +1 as the default country", () => {
    expect(normalizePhone("(555) 010-0123")).toBe(PHONE);
    expect(normalizePhone("1 555 010 0123")).toBe(PHONE);
    expect(normalizePhone("+44 20 7946 0018")).toBe("+442079460018");
    expect(normalizePhone("555-0100")).toBeUndefined();
    expect(normalizePhone("call me")).toBeUndefined();
    expect(maskPhone(PHONE)).toBe("+1 •••• 0123");
  });

  it("makes 6-digit codes and compares salted hashes in constant time", () => {
    for (let i = 0; i < 50; i++) expect(looksLikeCode(newCode())).toBe(true);
    const h = hashCode("pepper", PHONE, "salt", "012345");
    expect(h).not.toContain("012345");
    expect(sameHash(h, hashCode("pepper", PHONE, "salt", "012345"))).toBe(true);
    expect(sameHash(h, hashCode("pepper", PHONE, "salt", "012346"))).toBe(false);
    expect(sameHash(h, hashCode("pepper", OTHER, "salt", "012345"))).toBe(false);
    expect(sameHash(h, "")).toBe(false);
    expect(codeText("012345")).toBe("Your StanLead code is 012345. Reply STOP to opt out.");
  });
});

describe("issueCode / checkCode", () => {
  it("stores only a hash, and a right code works once", () => {
    const r = issueCode(PHONE, 1_000);
    if (!r.ok) throw new Error(r.error);
    const row = getOtp(PHONE)!;
    expect(row.codeHash).not.toContain(r.code);
    expect(JSON.stringify(row)).not.toContain(`"${r.code}"`);
    expect(checkCode(PHONE, r.code, 2_000)).toEqual({ ok: true });
    expect(checkCode(PHONE, r.code, 2_000).ok).toBe(false);
  });

  it("expires after 10 minutes", () => {
    const r = issueCode(PHONE, 0);
    if (!r.ok) throw new Error(r.error);
    expect(checkCode(PHONE, r.code, CODE_TTL_MS + 1)).toEqual({ ok: false, error: "That code has expired. Send a new one." });
  });

  it("burns the code after 5 wrong tries, even if the 6th is right", () => {
    const r = issueCode(PHONE, 0);
    if (!r.ok) throw new Error(r.error);
    const wrong = r.code === "000000" ? "111111" : "000000";
    for (let i = 1; i < MAX_ATTEMPTS; i++) expect(checkCode(PHONE, wrong, 1).ok).toBe(false);
    expect(checkCode(PHONE, wrong, 1)).toEqual({ ok: false, error: "Too many tries. Send a new code." });
    expect(checkCode(PHONE, r.code, 1).ok).toBe(false);
  });

  it("limits resends per phone (30 s apart, 5 an hour)", () => {
    expect(issueCode(PHONE, 0).ok).toBe(true);
    expect(issueCode(PHONE, RESEND_AFTER_MS - 1).ok).toBe(false);
    let t = 0;
    for (let i = 1; i < SENDS_PER_HOUR; i++) { t += RESEND_AFTER_MS; expect(issueCode(PHONE, t).ok).toBe(true); }
    expect(issueCode(PHONE, t + RESEND_AFTER_MS).ok).toBe(false);
    expect(issueCode(PHONE, 60 * 60_000).ok).toBe(true);   // a new hour
    expect(issueCode(OTHER, t).ok).toBe(true);             // per phone, not global
  });
});

describe("the routes", () => {
  it("start → verify → me → logout, with an HttpOnly cookie and no code in production", async () => {
    vi.stubEnv("ALLOW_MOCK", "1"); resetEnvForTests();
    const start = await import("../../app/api/auth/phone/start/route");
    const verify = await import("../../app/api/auth/phone/verify/route");
    const me = await import("../../app/api/auth/me/route");
    const logout = await import("../../app/api/auth/logout/route");

    const s = await start.POST(req("/api/auth/phone/start", { body: { phone: "(555) 010-0123" } }));
    expect(s.status).toBe(200);
    const sj = await s.json();
    expect(sj.phone).toBe("+1 •••• 0123");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({ to: PHONE, text: codeText(sj.devCode) });

    expect((await verify.POST(req("/api/auth/phone/verify", { body: { phone: PHONE, code: "abc" } }))).status).toBe(401);
    const v = await verify.POST(req("/api/auth/phone/verify", { body: { phone: PHONE, code: sj.devCode } }));
    expect(v.status).toBe(200);
    const set = v.headers.get("set-cookie")!;
    expect(set).toMatch(new RegExp(`^${SESSION_COOKIE}=[\\w-]{40,}; Path=/; HttpOnly; SameSite=Lax`));
    expect(set).not.toContain("Secure");   // http://localhost in tests
    const cookie = cookieOf(v);
    expect(db().prepare("SELECT token_hash FROM sessions").all()).not.toContainEqual({ token_hash: cookie.split("=")[1] });

    const m = await (await me.GET(req("/api/auth/me", { cookie }))).json();
    expect(m).toMatchObject({ signedIn: true, phone: PHONE, masked: "+1 •••• 0123", ownerKey: `sms:${PHONE}` });
    expect(await (await me.GET(req("/api/auth/me"))).json()).toEqual({ signedIn: false });

    await logout.POST(req("/api/auth/logout", { method: "POST", cookie }));
    expect(await (await me.GET(req("/api/auth/me", { cookie }))).json()).toEqual({ signedIn: false });

    vi.stubEnv("NODE_ENV", "production");
    const p = await (await start.POST(req("/api/auth/phone/start", { body: { phone: OTHER } }))).json();
    expect(p.devCode).toBeUndefined();
  });

  it("refuses a bad number and rate-limits per IP", async () => {
    const start = await import("../../app/api/auth/phone/start/route");
    expect((await start.POST(req("/api/auth/phone/start", { body: { phone: "hello" } }))).status).toBe(400);
    for (let i = 0; i < 5; i++) takeToken("otp-start:7.7.7.7", 5);
    const r = await start.POST(req("/api/auth/phone/start", { body: { phone: PHONE }, ip: "7.7.7.7" }));
    expect(r.status).toBe(429);
    expect(sent).toHaveLength(0);
  });
});

describe("sessions and owners", () => {
  it("the phone's owner key is Text StanLead's, and a session resolves it", () => {
    const { token } = createSession(PHONE, Date.now());
    expect(ownerKeyFor({ handle: PHONE })).toBe(`sms:${PHONE}`);
    const s = sessionFrom(req("/", { cookie: `${SESSION_COOKIE}=${token}` }));
    expect(s).toMatchObject({ phone: PHONE, ownerKey: `sms:${PHONE}` });
    expect(sessionFrom(req("/", { cookie: `${SESSION_COOKIE}=nope` }))).toBeUndefined();
    expect(sessionFrom(req("/", { cookie: `${SESSION_COOKIE}=${token}` }), Date.now() + 31 * 86_400_000)).toBeUndefined();
  });

  it("signed in, a different claimed owner is ignored; signed out, the claim works, except a verified phone", () => {
    const { token } = createSession(PHONE);
    const cookie = `${SESSION_COOKIE}=${token}`;
    expect(ownerFrom(req("/", { cookie }), GH)).toBe(`sms:${PHONE}`);
    expect(ownerFrom(req("/"), GH)).toBe(GH_KEY);
    expect(ownerFrom(req("/"), PHONE)).toBeUndefined();
    expect(phoneVerified(PHONE)).toBe(true);
    expect(ownerFrom(req("/"), OTHER)).toBe(`sms:${OTHER}`);   // never signed in: still a claim
  });

  it("an owner-taking route reads the session's network, not the claimed one", async () => {
    savePerson(GH_KEY, { owner: GH, person: { name: "Avery Example", org: "Example Co", url: "https://example.com/avery" } });
    savePerson(`sms:${PHONE}`, { owner: PHONE, person: { name: "Riley Sample", org: "Sample Inc", url: "https://example.com/riley" } });
    const people = await import("../../app/api/crm/people/route");
    const { token } = createSession(PHONE);
    const mine = await (await people.GET(req(`/api/crm/people?owner=${encodeURIComponent(GH)}`, { cookie: `${SESSION_COOKIE}=${token}` }))).json();
    expect(mine.people.map((p: { name: string }) => p.name)).toEqual(["Riley Sample"]);
    const claim = await (await people.GET(req(`/api/crm/people?owner=${encodeURIComponent(GH)}`))).json();
    expect(claim.people.map((p: { name: string }) => p.name)).toEqual(["Avery Example"]);
  });

  it("Link your link too: the link becomes an alias of the phone and its people move in", async () => {
    savePerson(GH_KEY, { owner: GH, person: { name: "Avery Example", org: "Example Co", url: "https://example.com/avery" } });
    const aliases = await import("../../app/api/crm/aliases/route");
    const { token } = createSession(PHONE);
    const r = await aliases.POST(req("/api/crm/aliases", { body: { owner: "https://someone-else.example", alias: GH }, cookie: `${SESSION_COOKIE}=${token}` }));
    expect(await r.json()).toMatchObject({ ok: true, canonical: `sms:${PHONE}`, alias: GH_KEY, merged: 1 });
    expect(canonicalOwner(GH_KEY)).toBe(`sms:${PHONE}`);
    expect(listCrmRows(`sms:${PHONE}`).map(p => p.name)).toEqual(["Avery Example"]);
    // A phone is linked only by signing in with it.
    const p = await aliases.POST(req("/api/crm/aliases", { body: { owner: GH, alias: OTHER } }));
    expect(p.status).toBe(403);
  });

  it("signing in makes the phone canonical when a link had claimed it as an alias", () => {
    savePerson(GH_KEY, { owner: GH, person: { name: "Avery Example", org: "Example Co", url: "https://example.com/avery" } });
    expect(linkOwner(GH, PHONE).ok).toBe(true);
    expect(canonicalOwner(`sms:${PHONE}`)).toBe(GH_KEY);
    const { merged } = createSession(PHONE);
    expect(merged).toBe(1);
    expect(canonicalOwner(`sms:${PHONE}`)).toBe(`sms:${PHONE}`);
    expect(canonicalOwner(GH_KEY)).toBe(`sms:${PHONE}`);
    expect(listCrmRows(`sms:${PHONE}`).map(p => p.name)).toEqual(["Avery Example"]);
  });
});
