// Phone sign-in in the browser. Her phone is her only identity; her links (GitHub, LinkedIn, a
// site) are attributes of it. The session is an HttpOnly cookie, so the page only learns it from
// GET /api/auth/me, and every personal API answers 401 {error:"sign_in"} without it.

// `phone` is masked by the server ("+1 •••• 0123"); `masked` is the same, to show.
export type Me = { signedIn: true; owner: string; phone: string; masked: string; name?: string; links: string[] };

/** /me's body (and /api/auth/profile's, which is the same) as a Me, or null when it isn't one. */
export function parseMe(j: unknown): Me | null {
  if (!j || typeof j !== "object") return null;
  const o = j as Record<string, unknown>;
  if (typeof o.phone !== "string" || typeof o.owner !== "string") return null;
  const links = Array.isArray(o.links) ? o.links.filter((l): l is string => typeof l === "string") : [];
  const name = typeof o.name === "string" && o.name.trim() ? o.name.trim() : undefined;
  const masked = typeof o.masked === "string" && o.masked ? o.masked : maskPhone(o.phone);
  return { signedIn: true, owner: o.owner, phone: o.phone, masked, links, ...(name ? { name } : {}) };
}

/** Who is signed in, or null when nobody is (401, or the server can't be reached). */
export async function fetchMe(): Promise<Me | null> {
  try {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    return res.ok ? parseMe(await res.json()) : null;
  } catch {
    return null;
  }
}

export async function signOut(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
}

/** A personal API's "you're not signed in" answer: the page sends her to /login. */
export const needsSignIn = (status: number, body: unknown) =>
  status === 401 && !!body && typeof body === "object" && (body as { error?: unknown }).error === "sign_in";

/**
 * Passes a response through, unless it is the sign_in 401: then it calls onSignIn (the page sends
 * her to /login) and throws, so the caller stops there.
 */
export async function guardSignIn(res: Response, onSignIn: () => void): Promise<Response> {
  if (res.status !== 401) return res;
  const body = await res.clone().json().catch(() => null);
  if (!needsSignIn(res.status, body)) return res;
  onSignIn();
  throw new Error("Sign in to continue.");
}

/** /login, coming back to `next` afterwards. */
export const loginHref = (next: string) => `/login?next=${next}`;

/** The phone as she'd type it: "+1" and the national number, digits only. */
export const joinPhone = (cc: string, num: string) => `+${cc.replace(/\D/g, "")}${num.replace(/\D/g, "")}`;

/** "+15550100123" → "+1 •••• 0123": enough for her to recognise it, not enough to read it out. */
export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (d.length < 4 || phone.includes("•")) return phone;
  const cc = d.length === 11 && d.startsWith("1") ? "1" : d.length > 10 ? d.slice(0, d.length - 10) : "";
  return `${cc ? `+${cc} ` : ""}•••• ${d.slice(-4)}`;
}

/** Where to go after signing in: a same-site path only (never an open redirect). */
export function safeNext(raw: string | null): string {
  return raw && /^\/(?!\/)[\w\-/?=&%.]*$/.test(raw) ? raw : "/chat";
}

/** /api/auth/profile's per-link errors (a link already on another phone, a phone given as a link). */
export const profileErrors = (j: unknown): string[] =>
  j && typeof j === "object" && Array.isArray((j as { errors?: unknown }).errors)
    ? (j as { errors: unknown[] }).errors.filter((e): e is string => typeof e === "string")
    : [];

/** A new account (no name, no links) gets the one-time "Add your links" step after signing in. */
export const needsLinksStep = (me: Me) => !me.name && me.links.length === 0;

/**
 * A link she typed, as a URL, or null when it isn't one. `kind` lets the GitHub and LinkedIn
 * fields take a bare handle ("you" → https://github.com/you).
 */
export function cleanLink(raw: string, kind: "github" | "linkedin" | "website" = "website"): string | null {
  const v = raw.trim().replace(/^@/, "");
  if (!v || v.length > 300) return null;
  if (kind === "github" && /^[a-z\d](?:[a-z\d-]{0,38})$/i.test(v)) return `https://github.com/${v}`;
  if (kind === "linkedin" && /^[\w-]{3,100}$/.test(v)) return `https://www.linkedin.com/in/${v}`;
  const link = /^https?:\/\//i.test(v) ? v : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(v) ? `https://${v}` : null;
  if (!link) return null;
  try { return new URL(link).hostname.includes(".") ? link : null; } catch { return null; }
}

export type LinkFields = { github: string; linkedin: string; website: string };

/** The links step's fields as URLs to add, and the first field that isn't a link (if any). */
export function linksFromFields(f: LinkFields): { links: string[]; bad?: keyof LinkFields } {
  const links: string[] = [];
  for (const k of ["github", "linkedin", "website"] as const) {
    if (!f[k].trim()) continue;
    const l = cleanLink(f[k], k);
    if (!l) return { links, bad: k };
    links.push(l);
  }
  return { links };
}
