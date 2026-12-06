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
