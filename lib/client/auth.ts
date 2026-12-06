// Phone login in the browser (D65): who is signed in, and signing out. The session is an HttpOnly
// cookie, so the page only learns it from GET /api/auth/me.

export type Me = { signedIn: false } | { signedIn: true; phone: string; masked: string; ownerKey: string; aliases: string[] };

export async function fetchMe(): Promise<Me> {
  try {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (!res.ok) return { signedIn: false };
    const j = await res.json();
    return j?.signedIn && typeof j.phone === "string" ? j as Me : { signedIn: false };
  } catch {
    return { signedIn: false };
  }
}

export async function signOut(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
}

/** The phone as she'd type it: "+1" and the national number, digits and spaces only. */
export const joinPhone = (cc: string, num: string) => `+${cc.replace(/\D/g, "")}${num.replace(/\D/g, "")}`;

/** Where to go after signing in: a same-site path only (never an open redirect). */
export function safeNext(raw: string | null): string {
  return raw && /^\/(?!\/)[\w\-/?=&%.]*$/.test(raw) ? raw : "/chat";
}
