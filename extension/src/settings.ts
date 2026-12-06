import type { SiteAllow } from "./scout-plan";

// Two settings, kept in chrome.storage.sync: the StanLead base URL and the owner link.
export const DEFAULT_BASE = "http://localhost:3000";

export interface Settings { base: string; owner: string }

export function normalizeBase(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && !(u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"))) return null;
    return u.origin;
  } catch {
    return null;
  }
}

export async function loadSettings(): Promise<Settings> {
  const s = await chrome.storage.sync.get(["base", "owner"]);
  return {
    base: typeof s.base === "string" && s.base ? s.base : DEFAULT_BASE,
    owner: typeof s.owner === "string" ? s.owner : "",
  };
}

export async function saveSettings(s: Settings): Promise<void> {
  await chrome.storage.sync.set({ base: s.base, owner: s.owner });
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
