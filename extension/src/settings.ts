import type { SiteAllow } from "./scout-plan";

// Settings (D55): one record in chrome.storage.local, written by the side panel's one-time setup
// (and by Options). The old Options keys in chrome.storage.sync (base, owner, scoutAllow, liButton,
// warned) are read once and migrated (migrateSettings, pure). The popup, the LinkedIn Save button
// and Options read base and owner through loadSettings, so everything shares one source.
export const DEFAULT_BASE = "http://localhost:3000";
export const SETTINGS_KEY = "settings";
export const SETTINGS_VERSION = 1;

export interface Settings { base: string; owner: string }

/** Everything the chat needs, set once at setup. */
export interface ChatSettings {
  v: number;
  /** Setup finished (or skipped through): the chat shows instead of onboarding. */
  setupDone: boolean;
  base: string;
  owner: string;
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

/**
 * The settings from what storage holds (pure). A current local record wins. Otherwise the old
 * Options keys migrate: base and owner; LinkedIn is on if "Allow Scout on LinkedIn" was on (and its
 * notice counts as seen if she confirmed it there). setupDone stays false after a migration, so she
 * still sees setup once: her link and server are prefilled and the one permission click is new.
 */
export function migrateSettings(sync: Record<string, unknown>, local: Record<string, unknown>): ChatSettings {
  const cur = local[SETTINGS_KEY];
  if (cur && typeof cur === "object") {
    const c = cur as Record<string, unknown>;
    return {
      v: SETTINGS_VERSION, setupDone: c.setupDone === true,
      base: normalizeBase(str(c.base)) ?? DEFAULT_BASE, owner: str(c.owner).trim(), name: str(c.name).trim(),
      linkedin: c.linkedin === true, warned: flags(c.warned),
    };
  }
  const allow = flags(sync.scoutAllow), warned = flags(sync.warned);
  const linkedin = allow.linkedin === true;
  return {
    v: SETTINGS_VERSION, setupDone: false,
    base: normalizeBase(str(sync.base)) ?? DEFAULT_BASE, owner: str(sync.owner).trim(), name: "",
    linkedin, warned: { ...(linkedin && (warned["scout-linkedin"] || warned["li-session"]) ? { linkedin: true } : {}) },
  };
}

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
    chrome.storage.sync.get(["base", "owner", "scoutAllow", "warned", "liButton"]).catch(() => ({})),
    chrome.storage.local.get([SETTINGS_KEY]).catch(() => ({})),
  ]);
  return migrateSettings(sync, local);
}

export async function saveChatSettings(s: ChatSettings): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: { ...s, v: SETTINGS_VERSION } });
}

export async function loadSettings(): Promise<Settings> {
  const s = await loadChatSettings();
  return { base: s.base, owner: s.owner };
}

/** Options' Save: base and owner into the one record (the rest kept). */
export async function saveSettings(s: Settings): Promise<void> {
  const cur = await loadChatSettings();
  await saveChatSettings({ ...cur, base: s.base, owner: s.owner });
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
