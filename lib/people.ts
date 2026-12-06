// People index (dev/docs/05-pipeline.md § People index, D21): incremental entity resolution,
// so spellings of one person merge as chips stream in. Pure: no network or database.
import type { RunHandle } from "./registry";
import type { Mention, Near, Person, RunSnapshot } from "./types";
import { profilePhotoFor } from "./profile-photos";

export type Seed = { id: string; name: string; aliases: string[]; handles: string[]; org?: string };
export type Merge = { into: string; from: string[] };

const TITLES = new Set(["dr", "prof", "mr", "ms", "mrs", "mx"]);
const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "phd", "md"]);
const ORG_STOP = new Set(["inc", "ltd", "llc", "co", "corp", "labs", "hq", "the", "group", "studio", "studios"]);

const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = (s: string) => fold(s).replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);

// Live round 4 (Dec 6): "Dr. Michael Hoffman" became dr-michael-hoffman and "Selin Jessa, PhD"
// selin-jessa-phd. A leading honorific and trailing credentials are not part of the name.
const LEAD_HONORIFIC = /^((?:dr|prof|mr|mrs|ms|mx)\.?)\s+/i;
// lib/linkedin.ts CREDENTIAL (not exported there) plus the health and therapy ones live round 6
// met ("Eliana Petralito, Chn, Rhnp", "-msw-rsw" slugs): keep this a superset of that list.
const CREDENTIAL = /^(mba|cpa|ca|p\.?\s?eng|fec|icd\.d|ph\.?d|md|cfa|pmp|msc|bsc|esq\.?|chn|rhn|rhnp|cnp|rn|np|rd|msw|rsw|lmft|lcsw|ma|ba)$/i;
const isCredential = (w: string) => CREDENTIAL.test(w.replace(/\.$/, ""));
const GENERATIONAL = /^(jr|sr|ii|iii|iv)\.?$/i;
// After a comma, one short word that isn't Jr. / III is a credential the list doesn't know yet,
// as long as a first and last name stay in front of it ("Name, Lmft"; not "Lee, Kim").
const trailingCredential = (seg: string, before: string[]) =>
  isCredential(seg) || (/^[A-Za-z.]{2,5}$/.test(seg) && !GENERATIONAL.test(seg) && before.join(" ").split(" ").length >= 2);
const PRONOUN = "(?:she|he|they|her|him|them|hers|his|theirs|ze|zir|xe|xem|any|all)";
const PRONOUNS = new RegExp(`^${PRONOUN}(?:\\s*/\\s*${PRONOUN})+$`, "i");
const TRAILING_PRONOUNS = new RegExp(`(?:\\s*[,|·-]\\s*|\\s+)${PRONOUN}(?:\\s*/\\s*${PRONOUN})+$`, "i");

// "marcello gortana" -> "Marcello Gortana", the rule lib/linkedin.ts cleanName uses; a handle
// ("riya.makes") is left alone.
const titleCase = (s: string) => /[A-Z]/.test(s) || !/^[\p{L}'’ -]+$/u.test(s) ? s : s.replace(/(^|[\s'’-])([a-z])/g, (_, b: string, c: string) => b + c.toUpperCase());

/**
 * The display name without a leading honorific, trailing credentials, pronouns or a parenthetical,
 * plus the honorific as the page wrote it ("Dr.") and a one-word parenthetical as a nickname:
 * "Dr. Michael Hoffman" -> { name: "Michael Hoffman", honorific: "Dr." }, "Selin Jessa, PhD" ->
 * { name: "Selin Jessa" }, "Rudrakshi Sheoran (rudy)" -> { name: "Rudrakshi Sheoran", alias: "Rudy" },
 * "Jane Roe (she/her)" -> { name: "Jane Roe" }. An all-lowercase name is title-cased. Generational
 * suffixes (Jr., III) and quoted nicknames (Ale "Gengis" Penno) stay. Never strips to nothing.
 */
export function splitName(raw: string): { name: string; honorific?: string; alias?: string } {
  let s = raw.trim().replace(/\s+/g, " ");
  let honorific: string | undefined, alias: string | undefined;
  for (let m = s.match(LEAD_HONORIFIC); m && s.slice(m[0].length).trim(); m = s.match(LEAD_HONORIFIC)) {
    honorific ??= m[1][0].toUpperCase() + m[1].slice(1).toLowerCase().replace(/\.?$/, ".");
    s = s.slice(m[0].length).trim();
  }
  const bare = s.replace(/\s*[([]([^)\]]*)[)\]]\s*/g, (_, inner: string) => {
    const t = inner.trim();
    if (!alias && /^[\p{L}'’-]{2,}$/u.test(t) && !isCredential(t) && !PRONOUNS.test(t)) alias = titleCase(t.toLowerCase());
    return " ";
  }).replace(TRAILING_PRONOUNS, "").trim();
  if (bare) s = bare; else alias = undefined;
  let segs = s.split(",").map(x => x.trim()).filter(Boolean);
  while (segs.length > 1 && trailingCredential(segs.at(-1)!, segs.slice(0, -1))) segs = segs.slice(0, -1);
  const w = segs.join(", ").split(" ");
  while (w.length > 2 && isCredential(w.at(-1)!)) w.pop();
  const name = titleCase(w.join(" ").replace(/[,\s]+$/, ""));
  if (alias && words(name).includes(words(alias)[0])) alias = undefined;   // "Jane Roe (Jane)" adds nothing
  return { name: name || raw.trim(), ...(honorific ? { honorific } : {}), ...(alias ? { alias } : {}) };
}

// Live round 6: a LinkedIn title's headline, "Marketing Manager at Province Apothecary", was used
// as a name and became a person beside Claire Davidson (same profile url). A role word with
// "at" / "of" / "@", or more than five words, is a job title or a sentence, never a name.
const ROLE_WORD = /\b(manager|director|head|lead|founder|co-?founder|ceo|cto|vp|president|partner|officer|engineer|designer|specialist|coordinator|intern|assistant|professor|student)\b/i;
const ROLE_LINK = /\b(?:at|of)\b|@/i;
const MAX_NAME_WORDS = 5;
const roleWords = (name: string) => ROLE_WORD.test(name);
const titleOrSentence = (name: string) =>
  name.split(" ").filter(Boolean).length > MAX_NAME_WORDS || (roleWords(name) && ROLE_LINK.test(name));

/**
 * Could this be a person's name? Not a job title or role phrase ("Marketing Manager at Province
 * Apothecary", "Head of Growth @ Tiller"), at most five words, and shaped like a name: the first
 * word starts with a capital letter (after an all-lowercase name is title-cased). Handles
 * ("@kaybeauty") are not names; callers that accept a handle check it separately.
 */
export function isPersonName(raw: string): boolean {
  const name = splitName(raw).name;
  if (!name || titleOrSentence(name)) return false;
  return /^\p{Lu}/u.test(name.replace(/^["'“‘]+/, ""));
}

// How good a display name is, so a merge or absorb keeps the better one: two or more capitalised
// words with no role word (2), any other name (1), or not a name at all (0).
const nameScore = (n: string) => !isPersonName(n) ? 0 : splitName(n).name.split(" ").length >= 2 && !roleWords(n) ? 2 : 1;

// "Dr. Maya J. Lee PhD" -> "maya lee": no titles, suffixes, credentials, middle names or initials.
// A job title or sentence ("Marketing Manager at Province Apothecary") has no name: "", so
// hasFullName drops it everywhere and it never matches anyone.
export function normName(s: string): string {
  const name = splitName(s).name;
  if (titleOrSentence(name)) return "";
  const w = words(name).filter(x => !TITLES.has(x) && !SUFFIXES.has(x));
  const full = w.filter(x => x.length > 1);
  const keep = full.length ? full : w;
  return keep.length <= 2 ? keep.join(" ") : `${keep[0]} ${keep.at(-1)}`;
}

export function normOrg(s: string): string {
  return words(s).filter(x => !ORG_STOP.has(x)).join(" ");
}

// Two org strings name the same org when they're equal after normOrg, equal ignoring spaces
// ("TillerDigital" = "Tiller Digital"), or one's words start the other's ("Tiller" ⊂ "Tiller
// Digital"). A shared word elsewhere ("Digital" vs "Tiller Digital") is not enough.
export function sameOrg(a?: string, b?: string): boolean {
  const x = words(normOrg(a ?? "")), y = words(normOrg(b ?? ""));
  if (!x.length || !y.length) return false;
  if (x.join("") === y.join("")) return true;
  if (acronymOf(x, y) || acronymOf(y, x)) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.every((w, i) => long[i] === w);
}

// Live round 5 (goal d): "OICR and University of Toronto" and "Ontario Institute for Cancer
// Research" were two Jüri Reimands. One org's initials (3+, joining words skipped) as a whole word
// of the other, or all of it, name the same org.
const JOINERS = new Set(["of", "for", "and", "at", "in", "on", "de", "du", "la"]);
function acronymOf(full: string[], other: string[]): boolean {
  const sig = full.filter(w => !JOINERS.has(w));
  if (sig.length < 3) return false;
  const ac = sig.map(w => w[0]).join("");
  return other.includes(ac) || other.join("") === ac;
}

// Leading org words that don't identify an org on their own ("University of …", "Digital …").
const GENERIC_LEAD = new Set(["university", "universite", "institute", "national", "international", "american", "canadian",
  "global", "united", "royal", "city", "state", "first", "north", "south", "east", "west", "centre", "center", "school",
  "college", "hospital", "department", "ministry", "government", "bank", "digital", "media", "creative", "health"]);

// Two spellings of one brand: sameOrg, or the same distinctive leading word ("The MindSpa Podcast"
// and "MindSpa Mental Health Centre", live round 5). Only used to match a seed (a target or A).
function sameBrand(a?: string, b?: string): boolean {
  if (sameOrg(a, b)) return true;
  const x = words(normOrg(a ?? ""))[0], y = words(normOrg(b ?? ""))[0];
  return !!x && x === y && x.length >= 4 && !GENERIC_LEAD.has(x);
}

// Does this headline name the org as a whole phrase ("Head of Growth at Tiller Digital")?
const headlineNames = (headline?: string, org?: string) => {
  const o = normOrg(org ?? "");
  return !!o && !!headline && ` ${normOrg(headline)} `.includes(` ${o} `);
};

// The employer a headline names after "at" or "@" ("Host at In Good Company"), if any.
const AT_ORG = /(?:\bat\s+|@\s*)([A-Z0-9][\w&'.-]*(?:\s+(?:&\s+)?[A-Z0-9][\w&'.-]*){0,4})/g;
const headlineOrg = (headline?: string) => (headline ? [...headline.matchAll(AT_ORG)].at(-1)?.[1] : undefined);

// Of two spellings of one org, the fuller one ("Tiller Digital" over "Tiller"), so the org a
// person ends up with doesn't depend on which mention came first.
function betterOrg(a: string, b: string): string {
  const wa = words(normOrg(a)).length, wb = words(normOrg(b)).length;
  if (wa !== wb) return wa > wb ? a : b;
  if (a.length !== b.length) return a.length > b.length ? a : b;
  return a <= b ? a : b;
}

export function normHandle(s: string): string {
  return fold(s.trim()).replace(/^@/, "");
}

export function slug(s: string): string {
  return words(s).join("-");
}

// Live round 6: one LinkedIn profile (claire-davidson-3289b7297) was two people. A person's own
// profile url, canonical: a LinkedIn /in/ slug on any host (ca., www.), or a one-segment X,
// Instagram, TikTok or Threads profile. Any other url (a post, an article) is not a profile.
const SOCIAL = new Map([["x.com", "x.com"], ["twitter.com", "x.com"], ["instagram.com", "instagram.com"], ["tiktok.com", "tiktok.com"], ["threads.net", "threads.net"]]);
const NOT_A_PROFILE = new Set(["explore", "home", "search", "hashtag", "i", "p", "reel", "reels", "stories", "about", "login", "share", "intent"]);
export function profileKey(url: string): string | undefined {
  let u: URL;
  try { u = new URL(url); } catch { return undefined; }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const segs = u.pathname.split("/").filter(Boolean).map(x => { try { return decodeURIComponent(x).toLowerCase(); } catch { return x.toLowerCase(); } });
  if (host === "linkedin.com" || host.endsWith(".linkedin.com")) return segs[0] === "in" && segs[1] ? `linkedin.com/in/${segs[1]}` : undefined;
  const site = SOCIAL.get(host.replace(/^(?:m|mobile)\./, ""));
  const handle = segs.length === 1 ? segs[0].replace(/^@/, "") : "";
  return site && handle && !NOT_A_PROFILE.has(handle) ? `${site}/${handle}` : undefined;
}

// The profile is this person's: its slug is their first and last name joined (with anything after
// a hyphen: "claire-davidson-3289b7297", "rudrakshisheoran"), or one of their handles.
function ownsProfile(p: Person, key: string): boolean {
  const seg = key.slice(key.lastIndexOf("/") + 1);
  if (p.handles.some(h => normHandle(h) === seg)) return true;
  return [p.name, ...p.aliases].some(n => { const w = nameWords(n); return w.length >= 2 && slugOwnedBy(seg, w); });
}

/**
 * Same person by a shared profile url (live round 6): both list one profile (profileKey), it is
 * one of theirs (ownsProfile), and the other's name doesn't say it's someone else: it isn't a name
 * at all ("Marketing Manager at Province Apothecary"), it owns the slug too, or it has the owner's
 * last name and first initial ("Rudy Sheoran" on rudrakshisheoran). "Michelle Obama" named on
 * Michelle Massunken's own post is someone else.
 * A page url shared by two different people (Rachel Kimel quoted on Deena DelZotto's profile) is
 * no tie: Rachel's name shares nothing with the slug's owner.
 */
export function sameProfile(p: Person, q: Person): boolean {
  const keys = new Set(q.urls.map(profileKey).filter(Boolean));
  for (const key of new Set(p.urls.map(profileKey))) {
    if (!key || !keys.has(key)) continue;
    const pOwns = ownsProfile(p, key), qOwns = ownsProfile(q, key);
    if (!pOwns && !qOwns) continue;
    if (pOwns && qOwns) return true;
    const [owner, other] = pOwns ? [p, q] : [q, p];
    if (!isPersonName(other.name)) return true;
    const ow = nameWords(owner.name), xw = nameWords(other.name);
    if (ow.length < 2 || xw.length < 2) continue;
    if (ow.at(-1) === xw.at(-1) && ow[0][0] === xw[0][0]) return true;
  }
  return false;
}

// Evidence that decides which person survives a merge.
const evidence = (p: Person) => p.urls.length + p.handles.length + p.aliases.length + (p.orgEvidence ? 2 : 0) + (p.org ? 1 : 0);

export class PeopleIndex {
  private byHandle = new Map<string, string>();
  private byNameOrg = new Map<string, string>();
  private byName = new Map<string, Set<string>>();
  private byProfile = new Map<string, Set<string>>();
  private seeds = new Set<string>();

  // Uses snap.people as its storage. A ("a") and every target are seeds.
  constructor(private snap: RunSnapshot) {
    for (const p of Object.values(snap.people)) this.register(p);
    if (snap.people.a) this.seeds.add("a");
    for (const t of snap.targets) this.seeds.add(t.person.id);
  }

  seed(s: Seed): void {
    const p = this.snap.people[s.id] ?? { id: s.id, name: s.name, aliases: [], handles: [], urls: [] };
    addAll(p.aliases, s.aliases.filter(a => a !== p.name));
    addAll(p.handles, s.handles.map(h => "@" + normHandle(h)));
    p.org ??= s.org;
    this.snap.people[s.id] = p;
    this.seeds.add(s.id);
    this.register(p);
  }

  get(id: string): Person | undefined {
    return this.snap.people[id];
  }

  add(m: Mention): { id: string; isNew: boolean; merged?: Merge } {
    const r = this.withPhoto(this.resolve(m), m);
    if (r.isNew) return r;
    // What the mention added (an org, a headline, a url) may show the person was already known
    // under another id: fold every such namesake in (live run, Dec 5: "Tiller" and "Tiller Digital").
    const more = this.dedupe(r.id);
    if (!more) return r;
    const from = [...new Set([...(r.merged?.from ?? []), ...more.from])].filter(id => id !== more.into);
    return { id: more.into, isNew: false, merged: { into: more.into, from } };
  }

  // A person met through their own LinkedIn profile result gets that result's photo, if they
  // have none yet (profile-photos.ts: search metadata, never a LinkedIn fetch).
  private withPhoto<R extends { id: string }>(r: R, m: Mention): R {
    const p = this.snap.people[r.id];
    const photo = p && !p.photoUrl ? profilePhotoFor(m.url) : undefined;
    if (photo) p.photoUrl = photo;
    return r;
  }

  private resolve(m: Mention): { id: string; isNew: boolean; merged?: Merge } {
    const handle = m.handle ? normHandle(m.handle) : undefined;
    const byHandle = handle ? this.byHandle.get(handle) : undefined;
    const byProfile = this.matchProfile(m);
    const byName = this.matchName(m);
    const found = byHandle ?? byProfile ?? byName ?? this.pageAuthor(m);

    if (!found) {
      const { name, honorific, alias } = splitName(m.name);
      const p: Person = {
        id: this.newId(name, m.org), name, aliases: alias ? [alias] : [], ...(honorific ? { honorific } : {}),
        handles: handle ? ["@" + handle] : [], urls: m.url ? [m.url] : [],
        ...(m.role ? { headline: m.role } : {}), ...(m.org ? { org: m.org } : {}),
      };
      this.snap.people[p.id] = p;
      this.register(p);
      return { id: p.id, isNew: true };
    }

    this.absorb(found, m, handle);
    // The mention's handle (or own profile url) names one person and its name another: they're the
    // same person. A profile tie keeps the better name.
    const other = [byProfile, byName].find(id => id && id !== found);
    if (other && !(this.seeds.has(found) && this.seeds.has(other))) {
      const merged = byHandle ? this.merge(found, other) : this.mergeBetterName(found, other);
      return { id: merged.into, isNew: false, merged };
    }
    return { id: found, isNew: false };
  }

  // Rule 1b (live round 6): the mention's url is a profile (profileKey) and someone already listed
  // there is the same person by sameProfile, whatever the two names say.
  private matchProfile(m: Mention): string | undefined {
    const key = m.url ? profileKey(m.url) : undefined;
    if (!key) return undefined;
    const probe: Person = { id: "", name: m.name, aliases: [], handles: m.handle ? ["@" + normHandle(m.handle)] : [], urls: [m.url] };
    const fits = [...(this.byProfile.get(key) ?? [])].filter(id => this.snap.people[id] && sameProfile(this.snap.people[id], probe));
    // A seed first, then the best name, so a stored title is folded into the real person, not the reverse.
    const rank = (id: string) => (this.seeds.has(id) ? 3 : 0) + nameScore(this.snap.people[id].name);
    return fits.sort((x, y) => rank(y) - rank(x))[0];
  }

  // Live round 5: on Michelle Massunken's own post, "my co-host Tina Wilston and I" came back as
  // "Michelle Antwi" and became a new person. A first-person quote on a seed's own page (url or
  // slug spelled from their name) is that seed speaking: a mention with the seed's first name and
  // a surname the quote never says is the seed, never someone new.
  private pageAuthor(m: Mention): string | undefined {
    if (!FIRST_PERSON.test(m.quote ?? "")) return undefined;
    const w = nameWords(m.name);
    if (w.length < 2 || new RegExp(`\\b${w.at(-1)}`).test(fold(m.quote))) return undefined;
    for (const id of this.seeds) {
      const s = this.snap.people[id];
      const sw = s ? nameWords(s.name) : [];
      if (sw.length < 2 || sw[0] !== w[0] || sw.at(-1) === w.at(-1)) continue;
      if (s.urls.includes(m.url) || urlOwnedBy(m.url, sw)) return id;
    }
    return undefined;
  }

  // Rules 2b/2c over everyone, then "Maya L." merges into "Maya Lee" when the first name matches,
  // the initial matches the last name, the org matches, and exactly one person fits. Run once, in step 6.
  finalPass(): Merge[] {
    const out: Merge[] = [];
    // Rules 2b and 2c once more over everyone: two ids that no later mention tied still merge.
    for (const id of Object.keys(this.snap.people).sort()) {
      if (!this.snap.people[id]) continue;
      const m = this.dedupe(id);
      if (m) out.push(m);
    }
    for (const p of Object.values(this.snap.people)) {
      if (!this.snap.people[p.id]) continue;                // merged away earlier in this pass
      const w = words(p.name).filter(x => !TITLES.has(x) && !SUFFIXES.has(x));
      if (w.length < 2 || w.at(-1)!.length !== 1 || !p.org) continue;
      const [first, initial] = [w[0], w.at(-1)!];
      const org = normOrg(p.org);
      const fits = Object.values(this.snap.people).filter(q => {
        if (q.id === p.id || !q.org || normOrg(q.org) !== org) return false;
        const qn = normName(q.name).split(" ");
        return qn.length === 2 && qn[0] === first && qn[1].startsWith(initial) && qn[1].length > 1;
      });
      if (fits.length !== 1 || (this.seeds.has(p.id) && this.seeds.has(fits[0].id))) continue;
      out.push(this.merge(fits[0].id, p.id, true));   // the full name survives unless "Maya L." is a seed
    }
    return out;
  }

  // Rules 2-4 of add(): the person this mention's name (and org) points at, if any.
  private matchName(m: Mention): string | undefined {
    const nn = normName(m.name);
    const no = m.org ? normOrg(m.org) : "";
    if (!nn) return undefined;
    if (no) {
      const hit = this.byNameOrg.get(`${nn}|${no}`);
      if (hit) return hit;
    }
    const same = [...(this.byName.get(nn) ?? [])].filter(id => this.snap.people[id]);
    const probe: Person = { id: "", name: m.name, aliases: [], handles: [], urls: m.url ? [m.url] : [], ...(m.org ? { org: m.org } : {}), ...(m.role ? { headline: m.role } : {}) };
    const pick = (ids: string[]) => ids.find(id => this.seeds.has(id)) ?? ids[0];
    const fits = same.filter(id => samePerson(this.snap.people[id], probe));
    if (fits.length) return pick(fits);
    // Rule 2c: one side has no org. It's that person unless the org-less side's headline names
    // another org, or the name fits people at two different orgs (then only an org-less one).
    const loose = same.filter(id => compatible(this.snap.people[id], probe));
    if (loose.length) {
      const orgs = loose.map(id => this.snap.people[id].org).filter((o): o is string => !!o);
      if (orgs.every(o => sameOrg(o, orgs[0]))) return pick(loose);
      const orgless = loose.filter(id => !this.snap.people[id].org);
      if (orgless.length) return pick(orgless);
    }
    // Rule 3 for a one-word name, which rule 2c doesn't cover.
    if (same.length === 1 && !nn.includes(" ")) {
      const p = this.snap.people[same[0]];
      if (p && (!no || !p.org)) return p.id;
    }
    for (const id of this.seeds) {
      const s = this.snap.people[id];
      if (!s) continue;
      const names = [s.name, ...s.aliases].map(normName);
      const handles = s.handles.map(normHandle);
      const hit = names.includes(nn) || handles.includes(normHandle(m.name)) || (m.handle && handles.includes(normHandle(m.handle)));
      if (hit && !(s.org && no && !sameBrand(s.org, no))) return id;
    }
    return undefined;
  }

  // Folds what a mention adds into an existing person.
  private absorb(id: string, m: Mention, handle?: string) {
    const p = this.snap.people[id];
    const { name, honorific, alias } = splitName(m.name);
    p.honorific ??= honorific;
    // A title stored as a name (an older snapshot) gives way to the real name; the id stays.
    if (!this.seeds.has(id) && nameScore(p.name) === 0 && nameScore(name) > 0) p.name = name;
    const known = (n: string) => n.toLowerCase() === p.name.toLowerCase() || p.aliases.some(a => a.toLowerCase() === n.toLowerCase());
    if (name && !titleOrSentence(name) && !known(name)) p.aliases.push(name);
    if (alias && !known(alias)) p.aliases.push(alias);
    if (handle) addAll(p.handles, ["@" + handle]);
    if (m.url) addAll(p.urls, [m.url]);
    if (p.org && m.org && !this.seeds.has(id) && sameOrg(p.org, m.org)) p.org = betterOrg(p.org, m.org);
    p.org ??= m.org;
    p.headline ??= m.role;
    this.register(p);
  }

  // Merges every other person with this one's full name who is the same person: samePerson,
  // or one side has no org and the merge is unambiguous (orglessSame, rule 2c). Seeds never merge
  // with each other. Returns undefined when nothing merged.
  private dedupe(id: string): Merge | undefined {
    let into = id;
    const from: string[] = [];
    for (;;) {
      const p = this.snap.people[into];
      if (!p) break;
      const others = [...(this.byName.get(normName(p.name)) ?? [])].filter(q => q !== into && this.snap.people[q] && !(this.seeds.has(q) && this.seeds.has(into)));
      const other = others.find(q => samePerson(p, this.snap.people[q])) ?? others.find(q => this.orglessSame(p, this.snap.people[q]))
        ?? others.find(q => (this.seeds.has(q) || this.seeds.has(into)) && seedSame(p, this.snap.people[q]));
      const byUrl = other ? undefined : this.profileMate(p);
      if (!other && !byUrl) break;
      const m = other ? this.merge(into, other) : this.mergeBetterName(into, byUrl!);
      from.push(...m.from);
      into = m.into;
    }
    return from.length ? { into, from: from.filter(x => x !== into) } : undefined;
  }

  // Another person listed at one of this person's profile urls who is them (sameProfile).
  private profileMate(p: Person): string | undefined {
    for (const key of new Set(p.urls.map(profileKey))) {
      if (!key) continue;
      const hit = [...(this.byProfile.get(key) ?? [])].find(q => q !== p.id && this.snap.people[q]
        && !(this.seeds.has(q) && this.seeds.has(p.id)) && sameProfile(p, this.snap.people[q]));
      if (hit) return hit;
    }
    return undefined;
  }

  // A profile-url merge: the seed, else the better name ("Claire Davidson" over "Marketing Manager
  // at Province Apothecary"), else the usual evidence rule.
  private mergeBetterName(a: string, b: string): Merge {
    const [sa, sb] = [nameScore(this.snap.people[a].name), nameScore(this.snap.people[b].name)];
    return sa === sb ? this.merge(a, b) : sa > sb ? this.merge(a, b, true) : this.merge(b, a, true);
  }

  // Rule 2c for two existing ids where one has no org ("frank-spadafora@x" and
  // "frank-spadafora@in-good-company-podcast"): compatible, and the org-less one isn't also
  // compatible with a namesake at a different org (then it's ambiguous and both stay).
  private orglessSame(p: Person, q: Person): boolean {
    if (!!p.org === !!q.org || !compatible(p, q)) return false;
    const [orgless, withOrg] = p.org ? [q, p] : [p, q];
    return ![...(this.byName.get(normName(orgless.name)) ?? [])].some(id => {
      const r = this.snap.people[id];
      return r && id !== withOrg.id && id !== orgless.id && r.org && !sameOrg(r.org, withOrg.org) && compatible(orgless, r);
    });
  }

  // Keeps the seed, else `a` when preferred, else the person with more evidence; the caller remaps the rest of the
  // snapshot with applyMerge and emits people.merged.
  private merge(a: string, b: string, preferA = false): Merge {
    const pa = this.snap.people[a], pb = this.snap.people[b];
    const keepA = this.seeds.has(a) || (!this.seeds.has(b) && (preferA || evidence(pa) >= evidence(pb)));
    const [into, from] = keepA ? [a, b] : [b, a];
    const [oi, of] = [this.snap.people[into].org, this.snap.people[from].org];
    if (oi && of && !this.seeds.has(into) && sameOrg(oi, of)) this.snap.people[into].org = betterOrg(oi, of);
    mergePerson(this.snap, into, from);
    this.forget(from);
    this.register(this.snap.people[into]);
    return { into, from: [from] };
  }

  private register(p: Person) {
    for (const h of p.handles) this.byHandle.set(normHandle(h), p.id);
    for (const key of p.urls.map(profileKey)) {
      if (!key) continue;
      if (!this.byProfile.has(key)) this.byProfile.set(key, new Set());
      this.byProfile.get(key)!.add(p.id);
    }
    for (const n of [p.name, ...p.aliases]) {
      const nn = normName(n);
      if (!nn) continue;
      if (!this.byName.has(nn)) this.byName.set(nn, new Set());
      this.byName.get(nn)!.add(p.id);
      if (p.org && !this.byNameOrg.has(`${nn}|${normOrg(p.org)}`)) this.byNameOrg.set(`${nn}|${normOrg(p.org)}`, p.id);
    }
  }

  private forget(id: string) {
    for (const [k, v] of this.byHandle) if (v === id) this.byHandle.delete(k);
    for (const [k, v] of this.byNameOrg) if (v === id) this.byNameOrg.delete(k);
    for (const set of this.byName.values()) set.delete(id);
    for (const set of this.byProfile.values()) set.delete(id);
  }

  // slug(name) for the first person with that name, so the id doesn't depend on which mention
  // came first or whether it carried an org. A namesake (a second person with that name) gets
  // slug(name)@slug(org || "x"), then -2, -3 … on collisions. Never re-minted: an org found later
  // is recorded on the person, and only a people.merged remap changes an id.
  private newId(name: string, org?: string): string {
    const base = slug(name) || "person";
    if (!this.snap.people[base]) return base;
    const at = `${base}@${slug(org ?? "") || "x"}`;
    let id = at;
    for (let i = 2; this.snap.people[id]; i++) id = `${at}-${i}`;
    return id;
  }
}

/**
 * Same person under two ids (05 § People index, rule 2b): the same full name (two or more words
 * after normName) and one more tie: the same org (sameOrg), a shared url or handle, or one's
 * headline naming the other's org. A namesake at an unrelated org never matches.
 */
export function samePerson(p: Person, q: Person): boolean {
  const nn = normName(p.name);
  if (nn.split(" ").length < 2 || nn !== normName(q.name)) return false;
  if (sameOrg(p.org, q.org) || sameLongName(p.name, q.name)) return true;
  if (p.urls.some(u => u && q.urls.includes(u))) return true;
  const qh = q.handles.map(normHandle);
  if (p.handles.some(h => qh.includes(normHandle(h)))) return true;
  return headlineNames(p.headline, q.org) || headlineNames(q.headline, p.org);
}

/**
 * Rule 2c: the same full name (two or more words) where the orgs don't contradict: they match
 * (sameOrg) or another samePerson tie holds, or one side has no org and its headline doesn't
 * name a different org ("Host at Acme" vs In Good Company). Both org-less also counts.
 */
export function compatible(p: Person, q: Person): boolean {
  const nn = normName(p.name);
  if (nn.split(" ").length < 2 || nn !== normName(q.name)) return false;
  if (p.org && q.org) return samePerson(p, q);
  const [orgless, other] = p.org ? [q, p] : [p, q];
  if (!other.org) return true;
  const named = headlineOrg(orgless.headline);
  return !named || sameOrg(named, other.org) || headlineNames(orgless.headline, other.org);
}

// The same name in full, with three or more whole words ("Romeo Martin Rosales"): a tie on its
// own. Live round 5 (goal a): the intern at "Solvera Studio" and at "Higher Ground Studio", both
// around Armando Ascione, was two people because normName keeps only "romeo rosales".
function sameLongName(a: string, b: string): boolean {
  const x = nameWords(a), y = nameWords(b);
  return x.length >= 3 && x.every(w => w.length > 1) && x.join(" ") === y.join(" ");
}

// A mention and a seed are one person: the same full name and the same brand (sameBrand), or one
// side has no org. Two different seeds never get here.
function seedSame(p: Person, q: Person): boolean {
  const nn = normName(p.name);
  if (nn.split(" ").length < 2 || nn !== normName(q.name)) return false;
  return !p.org || !q.org || sameBrand(p.org, q.org) || samePerson(p, q);
}

const nameWords = (name: string) => words(splitName(name).name).filter(x => !TITLES.has(x) && !SUFFIXES.has(x));
const FIRST_PERSON = /\b(?:I|[Mm]e|[Mm]y|[Mm]yself)\b/;

// The page belongs to this person: a LinkedIn /in/ or post slug, or any path segment, that is
// their first and last name joined ("michelle-massunken-msw-rsw"), with anything after a hyphen.
function urlOwnedBy(url: string, nameW: string[]): boolean {
  let path = "";
  try { path = new URL(url).pathname.toLowerCase(); } catch { return false; }
  return path.split("/").map(seg => seg.split("_")[0]).some(seg => slugOwnedBy(seg, nameW));
}

function slugOwnedBy(seg: string, nameW: string[]): boolean {
  const [f, l] = [nameW[0], nameW.at(-1)!];
  return [`${f}-${l}`, `${f}${l}`].some(form => seg === form || seg.startsWith(form + "-"));
}

function addAll(list: string[], items: (string | undefined)[]) {
  for (const x of items) if (x && !list.includes(x)) list.push(x);
}

// Moves `from`'s names, handles, urls and evidence onto `into` and drops `from`.
function mergePerson(snap: RunSnapshot, into: string, from: string) {
  const a = snap.people[into], b = snap.people[from];
  if (!a || !b) return;
  // A title stored as a name never survives a real name (live round 6); the kept id stays.
  if (nameScore(a.name) === 0 && nameScore(b.name) > 0) [a.name, b.name] = [b.name, a.name];
  addAll(a.aliases, [b.name, ...b.aliases].filter(n => n.toLowerCase() !== a.name.toLowerCase() && !titleOrSentence(n)));
  addAll(a.handles, b.handles);
  addAll(a.urls, b.urls);
  a.org ??= b.org;
  a.headline ??= b.headline;
  a.orgEvidence ??= b.orgEvidence;
  a.photoUrl ??= b.photoUrl;
  a.honorific ??= b.honorific;
  delete snap.people[from];
}

const indexes = new WeakMap<RunHandle, PeopleIndex>();

// One index per run, rebuilt from the snapshot after a restart.
export function indexFor(h: RunHandle): PeopleIndex {
  let ix = indexes.get(h);
  if (!ix) { ix = new PeopleIndex(h.snap); indexes.set(h, ix); }
  return ix;
}

// Remaps everything in the snapshot that refers to a merged-away id (05 § People index).
export function applyMerge(snap: RunSnapshot, into: string, from: string[]): void {
  const drop = new Set(from.filter(id => id !== into));
  if (!drop.size) return;
  const re = (id: string) => (drop.has(id) ? into : id);
  for (const id of drop) mergePerson(snap, into, id);

  const seenEdges = new Set<string>();
  snap.edges = snap.edges
    .map(e => ({ ...e, from: re(e.from), to: re(e.to) }))
    .filter(e => e.from !== e.to && !seenEdges.has(e.id) && seenEdges.add(e.id));

  const near: Record<string, Near[]> = {};
  for (const [dId, list] of Object.entries(snap.near)) {
    const d = re(dId);
    const out = (near[d] ??= []);
    for (const n of list) {
      const pid = re(n.personId);
      if (pid === d) continue;
      const have = out.find(x => x.personId === pid);
      if (!have) out.push({ personId: pid, ring: n.ring });
      else if (n.ring === "linked") have.ring = "linked";     // linked beats org
    }
  }
  snap.near = near;

  snap.aLinked = remapKeys(snap.aLinked, re, (kept) => kept);
  const suggested: RunSnapshot["suggested"] = {};
  for (const [pid, list] of Object.entries(snap.suggested)) {
    const out = (suggested[re(pid)] ??= []);
    for (const s of list) {
      const dId = re(s.dId);
      if (!out.some(x => x.dId === dId && x.edgeId === s.edgeId)) out.push({ dId, edgeId: s.edgeId });
    }
  }
  snap.suggested = suggested;

  const knows: RunSnapshot["knows"] = {};
  for (const k of Object.values(snap.knows)) {
    const pid = re(k.personId);
    if (!knows[pid] || knows[pid].at < k.at) knows[pid] = { ...k, personId: pid };   // the latest tap wins
  }
  snap.knows = knows;

  snap.parsedNotes = remapKeys(snap.parsedNotes, re, kept => kept);
  snap.hooks = remapKeys(snap.hooks, re, (kept, extra) => [...kept, ...extra]);
  snap.dismissed = [...new Set(snap.dismissed.map(re))];
  if (snap.places) {
    const found = remapKeys(snap.places.found, re, (kept, extra) => [...kept, ...extra]);
    const shared = snap.places.shared.map(s => ({ ...s, personId: re(s.personId) }));
    snap.places = { found, shared: shared.filter((s, i) => shared.findIndex(x => x.personId === s.personId && x.urls.join() === s.urls.join() && x.place.name === s.place.name) === i) };
  }

  const seenTargets = new Set<string>();
  snap.targets = snap.targets
    .map(t => (drop.has(t.person.id) || t.person.id === into ? { ...t, person: snap.people[into] ?? t.person } : t))
    .filter(t => !seenTargets.has(t.person.id) && seenTargets.add(t.person.id));
  if (snap.focusD) snap.focusD = re(snap.focusD);
}

// Re-keys a record; when two keys collapse into one, `combine(kept, other)` decides the value.
function remapKeys<V>(rec: Record<string, V>, re: (id: string) => string, combine: (kept: V, other: V) => V): Record<string, V> {
  const out: Record<string, V> = {};
  for (const [k, v] of Object.entries(rec)) {
    const nk = re(k);
    out[nk] = nk in out ? (k === nk ? combine(v, out[nk]) : combine(out[nk], v)) : v;
  }
  return out;
}
