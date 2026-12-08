import type { SiteAllow } from "./scout-plan";

// Settings (D55, phone identity): one record in chrome.storage.local, written by the side panel's
// sign-in and setup (and by Options). The phone is the only identity: signing in with a texted code
// gives a token, sent as `Authorization: Bearer` on every call; no call sends an owner any more.
// Older records (a typed StanLead link as `owner`) migrate with that link dropped and no token, so
// she signs in once (migrateSettings, pure). Everything reads base and token through loadSettings.
export const DEFAULT_BASE = "http://localhost:3000";
export const SETTINGS_KEY = "settings";
export const SETTINGS_VERSION = 2;

export interface Settings { base: string; token: string }

/** Everything the chat needs, set once at setup. */
export interface ChatSettings {
  v: number;
  /** Setup finished (or skipped through): the chat shows instead of onboarding once she's signed in. */
  setupDone: boolean;
  base: string;
  /** The session token from POST /api/auth/phone/verify; "" = signed out. */
  token: string;
  /** Her number, masked for display only ("+1 •••• 0123"). */
  phone: string;
  /** The server's id for her account: only keeps chat history apart in this browser, never sent. */
  account: string;
  name: string;
  /** "Use my LinkedIn too" (D54): the chat may read her own LinkedIn in her browser. */
  linkedin: boolean;
  /** Notices she has confirmed, shown once each ("linkedin" is the D54 notice). */
  warned: Record<string, boolean>;
}

/**
 * Every optional permission the chat will ever use, requested once in setup's single click
 * (D55): open and group tabs, and read any http(s) page it opens for her (her LinkedIn included).
 * Exactly the manifest's optional_permissions + optional_host_permissions (tested).
 */
export const BROWSE_PERMISSIONS = { permissions: ["tabs", "tabGroups"], origins: ["https://*/*", "http://*/*"] };

const str = (v: unknown) => (typeof v === "string" ? v : "");
const flags = (v: unknown): Record<string, boolean> => {
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === "boolean")) as Record<string, boolean>;
};

/** A number for display: "+1 •••• 0123" (pure). Text that is already masked is kept. */
export function maskPhone(raw: string): string {
  const t = raw.trim();
  if (!t || t.includes("•")) return t;
  const d = t.replace(/\D/g, "");
  if (d.length < 4) return "";
  const cc = d.length === 11 && d[0] === "1" ? "+1" : t.startsWith("+") && d.length > 10 ? `+${d.slice(0, d.length - 10)}` : "";
  return `${cc ? `${cc} ` : ""}•••• ${d.slice(-4)}`;
}

/**
 * The settings from what storage holds (pure). A current (v2) local record wins. A v1 record, or
 * the old Options keys in sync, keeps base, name, LinkedIn and notices but not the typed link (and
 * has no token), so the panel asks her to sign in with her phone. After a sync-key migration
 * LinkedIn is on if "Allow Scout on LinkedIn" was on (its notice counts as seen if she confirmed it).
 */
export function migrateSettings(sync: Record<string, unknown>, local: Record<string, unknown>): ChatSettings {
  const cur = local[SETTINGS_KEY];
  if (cur && typeof cur === "object") {
    const c = cur as Record<string, unknown>;
    const token = c.v === SETTINGS_VERSION ? str(c.token).trim() : "";
    return {
      v: SETTINGS_VERSION, setupDone: c.setupDone === true,
      base: normalizeBase(str(c.base)) ?? DEFAULT_BASE,
      token, phone: token ? maskPhone(str(c.phone)) : "", account: token ? str(c.account) : "",
      name: str(c.name).trim(), linkedin: c.linkedin === true, warned: flags(c.warned),
    };
  }
  const allow = flags(sync.scoutAllow), warned = flags(sync.warned);
  const linkedin = allow.linkedin === true;
  return {
    v: SETTINGS_VERSION, setupDone: false,
    base: normalizeBase(str(sync.base)) ?? DEFAULT_BASE, token: "", phone: "", account: "", name: "",
    linkedin, warned: { ...(linkedin && (warned["scout-linkedin"] || warned["li-session"]) ? { linkedin: true } : {}) },
  };
}

/** The attributes app-mark.ts puts on StanLead's own pages (pure): on/off flags, never who she is. */
export function appMarks(local: Record<string, unknown>): Record<string, string> {
  const s = migrateSettings({}, local);
  return { "data-stanlead-linkedin": s.linkedin ? "on" : "off", "data-stanlead-signed-in": s.token ? "yes" : "no" };
}

/** Signed out (pure): token, number and account gone; everything else kept. */
export const signedOut = (s: ChatSettings): ChatSettings => ({ ...s, token: "", phone: "", account: "" });

export function normalizeBase(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && !(u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"))) return null;
    return u.origin;
  } catch {
    return null;
  }
}

export async function loadChatSettings(): Promise<ChatSettings> {
  const [sync, local] = await Promise.all([
    chrome.storage.sync.get(["base", "scoutAllow", "warned", "liButton"]).catch(() => ({})),
    chrome.storage.local.get([SETTINGS_KEY]).catch(() => ({})),
  ]);
  return migrateSettings(sync, local);
}

export async function saveChatSettings(s: ChatSettings): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: { ...s, v: SETTINGS_VERSION } });
}

export async function loadSettings(): Promise<Settings> {
  const s = await loadChatSettings();
  return { base: s.base, token: s.token };
}

/** Options' Save: the base URL into the one record (the rest kept). */
export async function saveBase(base: string): Promise<void> {
  const cur = await loadChatSettings();
  await saveChatSettings({ ...cur, base });
}

/**
 * Drops the token (a 401 {error:"sign_in"}, or Sign out). Every open page and the worker watch
 * this record, so the panel shows sign-in and background jobs stop. A no-op outside Chrome.
 */
export async function clearToken(): Promise<void> {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return;
  const cur = await loadChatSettings();
  if (cur.token) await saveChatSettings(signedOut(cur));
}

/** Host access for the base URL: localhost:3000 ships in the manifest, anything else is asked for once. */
export async function ensureAccess(base: string): Promise<boolean> {
  const origins = [base + "/*"];
  if (await chrome.permissions.contains({ origins })) return true;
  return chrome.permissions.request({ origins });
}

// ---- Opt-in helpers (D52): Scout on blocked sites, the LinkedIn Save button ----

export interface Helpers {
  scoutAllow: SiteAllow;
  liButton: boolean;
  /** Which warnings the user has already confirmed (shown once each). */
  warned: Record<string, boolean>;
}

const obj = (v: unknown) => (v && typeof v === "object" ? v as Record<string, boolean> : {});

export async function loadHelpers(): Promise<Helpers> {
  const s = await chrome.storage.sync.get(["scoutAllow", "liButton", "warned"]);
  return { scoutAllow: obj(s.scoutAllow), liButton: s.liButton === true, warned: obj(s.warned) };
}

export async function saveHelpers(h: Helpers): Promise<void> {
  await chrome.storage.sync.set({ scoutAllow: h.scoutAllow, liButton: h.liButton, warned: h.warned });
}

export const LI_SCRIPT_ID = "stanlead-linkedin-save";
export const LI_ORIGIN = "https://www.linkedin.com/*";

/** Asks for linkedin.com and registers the Save button on /in/ profiles. Call from a click. */
export async function enableLiButton(): Promise<boolean> {
  if (!(await chrome.permissions.request({ origins: [LI_ORIGIN] }))) return false;
  const had = await chrome.scripting.getRegisteredContentScripts({ ids: [LI_SCRIPT_ID] });
  if (!had.length) {
    await chrome.scripting.registerContentScripts([{
      id: LI_SCRIPT_ID, matches: ["https://www.linkedin.com/in/*"], js: ["li-button.js"], runAt: "document_idle", persistAcrossSessions: true,
    }]);
  }
  return true;
}

/** Unregisters the button and gives linkedin.com access back. */
export async function disableLiButton(): Promise<void> {
  try { await chrome.scripting.unregisterContentScripts({ ids: [LI_SCRIPT_ID] }); } catch { /* wasn't registered */ }
  try { await chrome.permissions.remove({ origins: [LI_ORIGIN] }); } catch { /* not granted */ }
}

// ---- LinkedIn Scout (D54) ----

/** Shown when "Allow Scout on LinkedIn" is turned on, and again on the first Sync. */
export const LI_NOTICE = "LinkedIn's terms forbid automated browsing, even in your own account. If LinkedIn acts, it's your account that's affected. StanLead only reads, never clicks Connect, Message or Follow.";

/** The per-session cap on connections read by Sync my connections (default 500). */
export async function loadLiCap(): Promise<number> {
  const s = await chrome.storage.sync.get(["liCap"]);
  const n = Number(s.liCap);
  return Number.isFinite(n) && n >= 1 ? Math.min(2_000, Math.floor(n)) : 500;
}

export async function saveLiCap(n: number): Promise<void> {
  await chrome.storage.sync.set({ liCap: Math.max(1, Math.min(2_000, Math.floor(n) || 500)) });
}

// ---- Theme: System / Light / Dark (Options), applied on every extension page by theme.ts ----

export type ThemePref = "system" | "light" | "dark";
/** Its own chrome.storage.local key: the side panel rewrites the setup record whole. */
export const THEME_KEY = "theme";
export const THEME_PREFS: readonly ThemePref[] = ["system", "light", "dark"];

/** What storage holds, as a preference; anything unknown is "system" (pure). */
export function parseTheme(v: unknown): ThemePref {
  return THEME_PREFS.includes(v as ThemePref) ? v as ThemePref : "system";
}

/** The theme a page shows: the preference, or the browser's when it's "system" (pure). */
export function resolveTheme(pref: ThemePref, systemDark: boolean): "light" | "dark" {
  return pref === "system" ? (systemDark ? "dark" : "light") : pref;
}

export async function loadTheme(): Promise<ThemePref> {
  const s = await chrome.storage.local.get([THEME_KEY]).catch(() => ({} as Record<string, unknown>));
  return parseTheme(s[THEME_KEY]);
}

export async function saveTheme(t: ThemePref): Promise<void> {
  await chrome.storage.local.set({ [THEME_KEY]: parseTheme(t) });
}
