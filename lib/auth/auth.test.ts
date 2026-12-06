// D65: phone login. Codes (format, hashing, expiry, 5 tries, rate limits), the routes end to end
// (start → verify → me → logout), the session owning every owner-taking route, and linking a link.
// D67: the phone is the only identity: no session, no owner; the extension's bearer token.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canonicalOwner, db, getOtp, listCrmRows, listKnown, phoneVerified, saveSnapshot } from "../db";
import { savePerson } from "../crm";
import { resetEnvForTests } from "../env";
import { resetLimitsForTests, takeToken } from "../http";
import { ownerKeyFor } from "../memory";
import { linkOwner } from "../owners";
import { registry, RunHandle } from "../registry";
import { emptySnapshot } from "../testing/ctx";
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
  db().exec("DELETE FROM otp_codes; DELETE FROM sessions; DELETE FROM verified_phones; DELETE FROM owner_aliases; DELETE FROM known_people; DELETE FROM owner_profiles;");
});

const req = (url: string, init: { method?: string; body?: unknown; cookie?: string; bearer?: string; origin?: string; ip?: string } = {}) => new Request(`http://localhost:3000${url}`, {
  method: init.method ?? (init.body ? "POST" : "GET"),
  headers: {
    "content-type": "application/json", "x-real-ip": init.ip ?? "6.6.6.6", ...(init.cookie ? { cookie: init.cookie } : {}),
    ...(init.bearer ? { authorization: `Bearer ${init.bearer}` } : {}), ...(init.origin ? { origin: init.origin } : {}),
  },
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
    expect(sj).toMatchObject({ phone: "+1 •••• 0123", masked: "+1 •••• 0123" });
    expect(sj.code).toBe(sj.devCode);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({ to: PHONE, text: codeText(sj.devCode) });

    expect((await verify.POST(req("/api/auth/phone/verify", { body: { phone: PHONE, code: "abc" } }))).status).toBe(401);
    const v = await verify.POST(req("/api/auth/phone/verify", { body: { phone: PHONE, code: sj.devCode } }));
    expect(v.status).toBe(200);
    const vj = await v.json();
    expect(vj).toMatchObject({ ok: true, owner: `sms:${PHONE}`, phone: "+1 •••• 0123", links: [], merged: 0 });
    expect(vj.token).toBeUndefined();   // the web gets a cookie, never a token in the body
    const set = v.headers.get("set-cookie")!;
    expect(set).toMatch(new RegExp(`^${SESSION_COOKIE}=[\\w-]{40,}; Path=/; HttpOnly; SameSite=Lax`));
    expect(set).not.toContain("Secure");   // http://localhost in tests
    const cookie = cookieOf(v);
    expect(db().prepare("SELECT token_hash FROM sessions").all()).not.toContainEqual({ token_hash: cookie.split("=")[1] });

    const m = await (await me.GET(req("/api/auth/me", { cookie }))).json();
    expect(m).toMatchObject({ signedIn: true, phone: "+1 •••• 0123", masked: "+1 •••• 0123", owner: `sms:${PHONE}`, ownerKey: `sms:${PHONE}`, links: [] });
    const anon = await me.GET(req("/api/auth/me"));
    expect(anon.status).toBe(401);
    expect(await anon.json()).toEqual({ error: "sign_in" });

    await logout.POST(req("/api/auth/logout", { method: "POST", cookie }));
    expect((await me.GET(req("/api/auth/me", { cookie }))).status).toBe(401);

    vi.stubEnv("NODE_ENV", "production");
    const p = await (await start.POST(req("/api/auth/phone/start", { body: { phone: OTHER } }))).json();
    expect(p.devCode).toBeUndefined();
    expect(p.code).toBeUndefined();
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

  it("signed out there is no owner, whatever is claimed; signed in it is always the session's", () => {
    expect(ownerFrom(req(`/?owner=${encodeURIComponent(GH)}`))).toBeUndefined();
    const { token } = createSession(PHONE);
    expect(ownerFrom(req("/", { cookie: `${SESSION_COOKIE}=${token}` }))).toBe(`sms:${PHONE}`);
    expect(ownerFrom(req("/", { bearer: token }))).toBe(`sms:${PHONE}`);
    expect(ownerFrom(req("/", { bearer: "not-a-token" }))).toBeUndefined();
    expect(phoneVerified(PHONE)).toBe(true);
  });

  it("an owner-taking route reads only the session's network; signed out it answers 401 sign_in", async () => {
    savePerson(GH_KEY, { person: { name: "Avery Example", org: "Example Co", url: "https://example.com/avery" } });
    savePerson(`sms:${PHONE}`, { person: { name: "Riley Sample", org: "Sample Inc", url: "https://example.com/riley" } });
    const people = await import("../../app/api/crm/people/route");
    const { token } = createSession(PHONE);
    const mine = await (await people.GET(req(`/api/crm/people?owner=${encodeURIComponent(GH)}`, { cookie: `${SESSION_COOKIE}=${token}` }))).json();
    expect(mine.people.map((p: { name: string }) => p.name)).toEqual(["Riley Sample"]);
    const claim = await people.GET(req(`/api/crm/people?owner=${encodeURIComponent(GH)}`));
    expect(claim.status).toBe(401);
    expect(await claim.json()).toEqual({ error: "sign_in" });
  });

  it("the extension: verify with client extension returns a bearer token (no cookie) that signs its calls in", async () => {
    vi.stubEnv("ALLOW_MOCK", "1"); resetEnvForTests();
    const start = await import("../../app/api/auth/phone/start/route");
    const verify = await import("../../app/api/auth/phone/verify/route");
    const me = await import("../../app/api/auth/me/route");
    const people = await import("../../app/api/crm/people/route");
    const logout = await import("../../app/api/auth/logout/route");
    const EXT = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
    savePerson(`sms:${PHONE}`, { person: { name: "Riley Sample", org: "Sample Inc", url: "https://example.com/riley" } });

    const s = await start.POST(req("/api/auth/phone/start", { body: { phone: PHONE }, origin: EXT }));
    expect(s.headers.get("access-control-allow-origin")).toBe(EXT);
    const { code } = await s.json();
    const v = await verify.POST(req("/api/auth/phone/verify", { body: { phone: PHONE, code, client: "extension" }, origin: EXT }));
    expect(v.status).toBe(200);
    expect(v.headers.get("set-cookie")).toBeNull();
    expect(v.headers.get("access-control-allow-origin")).toBe(EXT);
    const vj = await v.json();
    expect(vj).toMatchObject({ ok: true, owner: `sms:${PHONE}`, phone: "+1 •••• 0123", links: [] });
    expect(vj.token).toMatch(/^[\w-]{40,}$/);
    expect(db().prepare("SELECT token_hash FROM sessions").all()).not.toContainEqual({ token_hash: vj.token });   // only its hash is kept

    expect(await (await me.GET(req("/api/auth/me", { bearer: vj.token, origin: EXT }))).json()).toMatchObject({ signedIn: true, owner: `sms:${PHONE}` });
    const list = await (await people.GET(req("/api/crm/people", { bearer: vj.token, origin: EXT }))).json();
    expect(list.people.map((p: { name: string }) => p.name)).toEqual(["Riley Sample"]);

    // Sign out in Options: the token stops working.
    await logout.POST(req("/api/auth/logout", { method: "POST", bearer: vj.token, origin: EXT }));
    expect((await people.GET(req("/api/crm/people", { bearer: vj.token }))).status).toBe(401);
  });

  it("CORS preflight on a personal route allows the extension's Authorization header, never credentials", async () => {
    const people = await import("../../app/api/crm/people/route");
    const pre = people.OPTIONS(req("/api/crm/people", { method: "OPTIONS", origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop" }));
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-headers")?.split(/,\s*/)).toContain("authorization");
    expect(pre.headers.get("access-control-allow-credentials")).toBeNull();
    expect(people.OPTIONS(req("/api/crm/people", { method: "OPTIONS", origin: "https://evil.example" })).headers.get("access-control-allow-origin")).toBeNull();
  });

  it("texting StanLead and signing in on the web are one owner for the same number", () => {
    const { token } = createSession(PHONE);
    const web = sessionFrom(req("/", { cookie: `${SESSION_COOKIE}=${token}` }))!.ownerKey;
    for (const handle of [PHONE, "+1 (555) 010-0123", "15550100123"]) expect(ownerKeyFor({ handle })).toBe(web);
    // Still one owner after she adds a link to her identity.
    expect(linkOwner(PHONE, GH).ok).toBe(true);
    expect(ownerKeyFor({ handle: PHONE })).toBe(sessionFrom(req("/", { cookie: `${SESSION_COOKIE}=${token}` }))!.ownerKey);
  });

  it("a link already on another phone can't be linked by a second phone", async () => {
    const aliases = await import("../../app/api/crm/aliases/route");
    const a = createSession(PHONE).token, b = createSession(OTHER).token;
    expect((await aliases.POST(req("/api/crm/aliases", { body: { alias: GH }, bearer: a }))).status).toBe(200);
    const r = await aliases.POST(req("/api/crm/aliases", { body: { alias: GH }, bearer: b }));
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ ok: false, error: expect.stringMatching(/another StanLead account/) });
    expect(canonicalOwner(GH_KEY)).toBe(`sms:${PHONE}`);
    expect(canonicalOwner(`sms:${PHONE}`)).toBe(`sms:${PHONE}`);   // her phone never becomes someone's alias
  });

  it("her profile: name and links on her identity, added and removed; DELETE /api/crm/aliases detaches a link", async () => {
    savePerson(GH_KEY, { person: { name: "Avery Example", org: "Example Co", url: "https://example.com/avery" } });
    const profile = await import("../../app/api/auth/profile/route");
    const me = await import("../../app/api/auth/me/route");
    const aliases = await import("../../app/api/crm/aliases/route");
    const { token } = createSession(PHONE);
    expect((await profile.POST(req("/api/auth/profile", { body: { name: "Sam Example" } }))).status).toBe(401);

    const p = await profile.POST(req("/api/auth/profile", { body: { name: "Sam Example", addLinks: [GH, "https://www.linkedin.com/in/example-founder"] }, bearer: token }));
    expect(p.status).toBe(200);
    expect(await p.json()).toMatchObject({ name: "Sam Example", merged: 1, links: ["https://github.com/example-founder", "https://linkedin.com/in/example-founder"] });
    expect(listCrmRows(`sms:${PHONE}`).map(r => r.name)).toEqual(["Avery Example"]);
    expect(await (await me.GET(req("/api/auth/me", { bearer: token }))).json()).toMatchObject({ name: "Sam Example", links: ["https://github.com/example-founder", "https://linkedin.com/in/example-founder"] });

    // A phone number is never a link; adding only bad links is a 400.
    const bad = await profile.POST(req("/api/auth/profile", { body: { addLinks: [OTHER] }, bearer: token }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).errors).toHaveLength(1);

    const del = await aliases.DELETE(req("/api/crm/aliases", { method: "DELETE", body: { alias: "linkedin.com/in/example-founder" }, bearer: token }));
    expect(await del.json()).toEqual({ ok: true });
    expect((await aliases.DELETE(req("/api/crm/aliases", { method: "DELETE", body: { alias: "linkedin.com/in/example-founder" }, bearer: token }))).status).toBe(404);
    const removed = await profile.POST(req("/api/auth/profile", { body: { name: "", removeLinks: [GH] }, bearer: token }));
    const rj = await removed.json();
    expect(rj.links).toEqual([]);
    expect(rj.name).toBeUndefined();
    expect(listCrmRows(`sms:${PHONE}`).map(r => r.name)).toEqual(["Avery Example"]);   // people stay
  });

  it("a tap from someone who isn't the run's owner changes the run but never her memory", async () => {
    const know = await import("../../app/api/run/[id]/know/route");
    const { token } = createSession(PHONE);
    const id = "r_tapper";
    const snap = { ...emptySnapshot({ name: "Sam Example", links: [] }, "meet someone at Example Co"), id, runKey: id, status: "ready" as const, ownerKey: `sms:${PHONE}`, createdAt: 1 };
    snap.people.p1 = { id: "p1", name: "Jordan Sample", org: "Example Co", aliases: [], urls: [], handles: [] } as never;
    saveSnapshot(snap);
    const h = new RunHandle(snap);
    registry.set(id, h);
    try {
      const params = { params: Promise.resolve({ id }) };
      const stranger = await know.POST(req(`/api/run/${id}/know`, { body: { personId: "p1", closeness: 2 } }), params);
      expect(stranger.status).toBe(200);
      expect(h.snap.knows.p1).toMatchObject({ closeness: 2 });
      expect(listKnown(`sms:${PHONE}`)).toEqual([]);
      const mine = await know.POST(req(`/api/run/${id}/know`, { body: { personId: "p1", closeness: 3 }, bearer: token }), params);
      expect(mine.status).toBe(200);
      expect(listKnown(`sms:${PHONE}`).map(k => k.name)).toEqual(["Jordan Sample"]);
    } finally { registry.delete(id); }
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
    const p = await aliases.POST(req("/api/crm/aliases", { body: { alias: OTHER }, cookie: `${SESSION_COOKIE}=${token}` }));
    expect(p.status).toBe(403);
    expect((await aliases.POST(req("/api/crm/aliases", { body: { alias: GH } }))).status).toBe(401);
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
