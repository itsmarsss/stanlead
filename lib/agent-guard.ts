// Smart Scout's hard limits on what a link may be (D53), shared by the server (which hides
// refused links from the model) and the extension (which refuses to open them whatever the model
// says). Pure: no imports, so the extension bundles it as is. The agent only ever follows links
// (search runs on StanLead's server, not in a tab); it never types, submits, logs in, buys,
// follows, connects, messages or likes.

// Verbs that act on the world, not read it. A link whose text starts with one, or a short link
// (a button-like label) containing one, is refused: "Follow", "Connect with Rachel", "Like · 12".
const VERB = /\b(submit|send|buy|purchase|order now|checkout|check out|add to (?:cart|bag)|pay|donate|subscribe|unsubscribe|follow|unfollow|connect|message|dm|like|unlike|react|repost|retweet|share|comment|reply|sign ?in|log ?in|log ?out|sign ?out|sign ?up|register|join|apply|book|download|install|delete|block)\b/i;
// The same actions in a url, as a whole path or query segment ("/login", "?action=follow"); a
// segment like "/author/" is not "/auth/".
const HREF = /(?:^|[/?&=#._-])(login|log-in|signin|sign-in|signup|sign-up|register|auth|oauth|oauth2|sso|checkout|cart|basket|payment|subscribe|follow|unfollow|connect|message|messages|messaging|inbox|compose|share|intent|like|logout|signout)(?:[/?&=#._-]|$)/i;

/** Why the agent may not open this link, or null when it may. */
export function refusedLink(text: string, href: string): string | null {
  let u: URL;
  try { u = new URL(href); } catch { return "not a web link"; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "not a web link";
  const label = text.replace(/\s+/g, " ").trim();
  const words = label ? label.split(" ").length : 0;
  if (label && (new RegExp(`^${VERB.source}`, "i").test(label) || (words <= 3 && VERB.test(label)))) return `"${label.slice(0, 40)}" is an action, not a page`;
  if (HREF.test(`${u.pathname}${u.search}`)) return "the link goes to a login, checkout or social action";
  return null;
}
