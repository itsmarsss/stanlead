// The People tab: the web app's /people (D57) in the side panel. Leads (want to meet, suggested)
// and Network (search, closeness, note, tags, receipts), with the same quick edits, and the
// LinkedIn graph counts. DOM built with textContent and checked hrefs only (never innerHTML).
import { deletePerson, listPeople, liStatus, patchPerson } from "./api";
import {
  ago, CLOSENESS_LABEL, filterNetwork, host, initials, isLead, parseTags, photoOf, receiptUrl, roleLine, sortLeads,
  SOURCE_LABEL, sourceOf, stats, viaLabel, type CloseFilter, type Closeness, type CrmPerson, type LiStatus, type Patch,
} from "./model";
import { safeHref } from "../chat/model";
import { $ } from "../dom";

const PAGE = 40;
const POLL_MS = 15_000;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const btn = (text: string, cls: string, on: () => void) => {
  const b = el("button", `btn btn-sm ${cls}`, text); b.type = "button"; b.addEventListener("click", on); return b;
};
const link = (text: string, href: string, cls: string) => {
  const a = el("a", cls, text); a.href = href; a.target = "_blank"; a.rel = "noreferrer"; return a;
};

/** The initials circle; her photo on top when there is one (falls back to the initials if it won't load). */
export function avatar(p: Pick<CrmPerson, "name"> & Partial<CrmPerson>): HTMLElement {
  const av = el("span", "avatar pe-avatar", initials(p.name));
  av.setAttribute("aria-hidden", "true");
  const src = photoOf(p as CrmPerson);
  if (src) {
    const img = el("img");
    img.alt = ""; img.loading = "lazy"; img.decoding = "async"; img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => img.remove(), { once: true });
    img.src = src;
    av.append(img);
  }
  return av;
}

export interface PeopleCtx { base(): string; token(): string }

type Section = "leads" | "network";

export function createPeople(ctx: PeopleCtx) {
  const root = $("people"), list = $("pe-list"), statsEl = $("pe-stats"), errEl = $("pe-error"), toastEl = $("pe-toast");
  const search = $<HTMLInputElement>("pe-q"), closeSel = $<HTMLSelectElement>("pe-close"), filters = $("pe-filters"), more = $<HTMLButtonElement>("pe-more");
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>(".pe-seg button"));

  let people: CrmPerson[] | null = null;
  let li: LiStatus | null = null;
  let section: Section = "leads";
  let shown = PAGE;
  let shownSig = "";
  const editing = new Set<string>();
  const openReceipts = new Set<string>();
  const arming = new Map<string, ReturnType<typeof setTimeout>>();
  let poll: ReturnType<typeof setInterval> | undefined;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  function toast(text: string): void {
    clearTimeout(toastTimer);
    toastEl.textContent = text; toastEl.hidden = !text;
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 4_000);
  }

  async function load(quiet = false): Promise<void> {
    const base = ctx.base(), token = ctx.token();
    if (!token) return;
    try {
      const [ps, l] = await Promise.all([listPeople(base, token), liStatus(base, token).catch(() => li)]);
      const sig = JSON.stringify([ps, l]);
      people = ps; li = l;
      errEl.hidden = true;
      // A quiet refresh doesn't rebuild what she's looking at unless something changed (and never mid-edit).
      if (!quiet || (sig !== shownSig && !editing.size)) { shownSig = sig; render(); }
    } catch (err) {
      if (!quiet || !people) { errEl.textContent = (err as Error).message; errEl.hidden = false; if (!people) list.replaceChildren(); }
    }
  }

  async function patch(p: CrmPerson, body: Patch, done: string): Promise<void> {
    try {
      const next = await patchPerson(ctx.base(), ctx.token(), p.personKey, body);
      people = people?.map(x => (x.personKey === p.personKey ? next : x)) ?? people;
      toast(done);
    } catch (err) { toast(`Couldn't save that: ${(err as Error).message}`); }
    render();
  }

  async function remove(p: CrmPerson): Promise<void> {
    try {
      await deletePerson(ctx.base(), ctx.token(), p.personKey);
      people = people?.filter(x => x.personKey !== p.personKey) ?? people;
      toast(`Forgot ${p.name}`);
    } catch (err) { toast(`Couldn't forget them: ${(err as Error).message}`); }
    render();
  }

  /** Delete asks twice, in place: the button turns into "Sure? Delete" for 4 s. */
  function removeBtn(p: CrmPerson, label: string): HTMLButtonElement {
    const b = btn(label, "btn-ghost", () => {
      if (arming.has(p.personKey)) { clearTimeout(arming.get(p.personKey)); arming.delete(p.personKey); void remove(p); return; }
      b.textContent = `Sure? ${label}`; b.className = "btn btn-sm btn-danger";
      b.setAttribute("aria-label", `Confirm: ${label.toLowerCase()} ${p.name}. Their notes and receipts go too.`);
      arming.set(p.personKey, setTimeout(() => { arming.delete(p.personKey); b.textContent = label; b.className = "btn btn-sm btn-ghost"; b.removeAttribute("aria-label"); }, 4_000));
    });
    return b;
  }

  function top(p: CrmPerson, tag?: string): HTMLElement {
    const t = el("div", "pe-top");
    const who = el("div", "pe-who");
    who.append(el("h3", "pe-name", p.name));
    const role = roleLine(p);
    if (role) who.append(el("p", "pe-role", role));
    t.append(avatar(p), who);
    if (tag) t.append(el("span", `tag${tag === "Suggested" ? "" : " tag-saved"}`, tag));
    return t;
  }

  function receipts(p: CrmPerson, max: number): HTMLElement | null {
    const ev = p.evidence.filter(e => safeHref(e.url)).slice(0, max);
    if (!ev.length) return null;
    const ul = el("ul", "pe-receipts"); ul.setAttribute("aria-label", `Where StanLead saw ${p.name}`);
    for (const e of ev) {
      const li = el("li");
      if (e.quote) li.append(el("q", undefined, e.quote));
      const line = el("span", "pe-src");
      line.append(link(host(e.url), receiptUrl(e.url, e.quote), "pe-a"), document.createTextNode(` · ${viaLabel(e.via)} · ${ago(e.at)}`));
      li.append(line);
      ul.append(li);
    }
    return ul;
  }

  function leadCard(p: CrmPerson): HTMLElement {
    const c = el("article", "pe-card");
    c.append(top(p, p.suggested ? "Suggested" : "Want to meet"));
    const r = receipts(p, 1);
    if (r) c.append(r);
    if (p.lastContact) c.append(el("p", "pe-done", `Met or contacted ${ago(p.lastContact)}`));
    const acts = el("div", "pe-actions");
    acts.append(btn("Met them", "btn-outline", () => void patch(p, { contacted: true, ...(p.closeness ? {} : { closeness: 1 }) }, `Marked ${p.name} as met`)));
    acts.append(p.suggested
      ? btn("Keep", "btn-ghost", () => void patch(p, { wantToMeet: true }, `Kept ${p.name}`))
      : btn("Not anymore", "btn-ghost", () => void patch(p, { wantToMeet: false }, `${p.name} moved to your network`)));
    const src = sourceOf(p);
    if (src) acts.append(link("Open", src, "btn btn-sm btn-ghost"));
    acts.append(removeBtn(p, p.suggested ? "Dismiss" : "Delete"));
    c.append(acts);
    return c;
  }

  function editForm(p: CrmPerson): HTMLFormElement {
    const f = el("form", "pe-edit");
    const id = p.personKey.replace(/[^\w-]/g, "_");
    const nl = el("label", "label", "Note"); nl.htmlFor = `pe-n-${id}`;
    const note = el("textarea", "field"); note.id = `pe-n-${id}`; note.rows = 2; note.maxLength = 1000; note.value = p.note ?? ""; note.placeholder = "How you know them, what you talked about";
    const tl = el("label", "label", "Tags"); tl.htmlFor = `pe-t-${id}`;
    const tags = el("input", "field"); tags.id = `pe-t-${id}`; tags.value = p.tags.join(", "); tags.placeholder = "Comma separated, like investor, mentor";
    const save = el("button", "btn btn-primary btn-sm", "Save"); save.type = "submit";
    const acts = el("div", "pe-actions");
    acts.append(save, btn("Cancel", "btn-ghost", () => { editing.delete(p.personKey); render(); }));
    f.append(nl, note, tl, tags, acts);
    f.addEventListener("submit", e => {
      e.preventDefault(); save.disabled = true; save.textContent = "Saving…";
      editing.delete(p.personKey);
      void patch(p, { note: note.value.trim() || null, tags: parseTags(tags.value) }, `Saved ${p.name}`);
    });
    f.addEventListener("keydown", e => { if (e.key === "Escape") { editing.delete(p.personKey); render(); } });
    return f;
  }

  function networkCard(p: CrmPerson): HTMLElement {
    const c = el("article", "pe-card");
    c.append(top(p, p.wantToMeet ? "Want to meet" : p.suggested ? "Suggested" : undefined));
    const meta = el("div", "pe-meta");
    const sel = el("select", "pe-closesel");
    sel.setAttribute("aria-label", `How well you know ${p.name}`);
    for (const v of [0, 1, 2, 3] as const) {
      const o = el("option", undefined, v ? CLOSENESS_LABEL[v] : "Don't know yet"); o.value = String(v);
      if ((p.closeness ?? 0) === v) o.selected = true;
      sel.append(o);
    }
    sel.addEventListener("change", () => {
      const v = Number(sel.value) as 0 | Closeness;
      void patch(p, { closeness: v || null }, v ? `${p.name}: ${CLOSENESS_LABEL[v]}` : `${p.name}: don't know yet`);
    });
    meta.append(sel, el("span", "pe-muted", `${SOURCE_LABEL[p.source] ?? p.source} · ${p.lastContact ? `contacted ${ago(p.lastContact)}` : `added ${ago(p.firstSeen)}`}`));
    c.append(meta);
    if (p.tags.length) { const t = el("div", "pe-tags"); for (const x of p.tags) t.append(el("span", "pe-tag", x)); c.append(t); }
    const editingThis = editing.has(p.personKey);
    if (p.note && !editingThis) c.append(el("p", "pe-note", p.note));
    if (editingThis) c.append(editForm(p));
    else {
      const acts = el("div", "pe-actions");
      const edit = btn(p.note || p.tags.length ? "Edit note" : "Add note", "btn-ghost", () => {
        editing.add(p.personKey); render();
        document.getElementById(`pe-n-${p.personKey.replace(/[^\w-]/g, "_")}`)?.focus();
      });
      edit.setAttribute("aria-label", `${edit.textContent} and tags for ${p.name}`);
      const contacted = btn("Contacted", "btn-ghost", () => void patch(p, { contacted: true }, `Marked ${p.name} as contacted`));
      contacted.setAttribute("aria-label", `Mark ${p.name} as contacted today`);
      acts.append(edit, contacted);
      const src = sourceOf(p);
      if (src) acts.append(link("Open", src, "btn btn-sm btn-ghost"));
      acts.append(removeBtn(p, "Delete"));
      c.append(acts);
    }
    if (p.evidence.some(e => safeHref(e.url))) {
      const d = el("details", "pe-more-receipts");
      d.open = openReceipts.has(p.personKey);
      d.append(el("summary", undefined, `Receipts (${p.evidence.length})`));
      d.addEventListener("toggle", () => { if (d.open) openReceipts.add(p.personKey); else openReceipts.delete(p.personKey); });
      const r = receipts(p, 10);
      if (r) d.append(r);
      c.append(d);
    }
    return c;
  }

  function empty(title: string, body: string): HTMLElement {
    const d = el("div", "pe-empty");
    d.append(el("p", "pe-empty-h", title), el("p", "pe-muted", body));
    return d;
  }

  function render(): void {
    const leads = people ? sortLeads(people.filter(isLead)) : null;
    for (const t of tabs) {
      const on = t.dataset.section === section;
      t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1;
      const n = t.querySelector(".pe-count");
      if (n) n.textContent = !people ? "" : String(t.dataset.section === "leads" ? leads!.length : people.length);
    }
    statsEl.textContent = people ? stats(people, li).join(" · ") : "";
    filters.hidden = section !== "network" || !people?.length;
    more.hidden = true;
    if (!people) { list.replaceChildren(el("p", "pe-muted pe-loading", "Loading your people…")); return; }
    if (section === "leads") {
      list.replaceChildren(...(leads!.length ? leads!.map(leadCard)
        : [empty("No leads yet", "Ask the chat to find people for a goal, or save someone you want to meet from any profile. They land here with where StanLead found them.")]));
      return;
    }
    if (!people.length) { list.replaceChildren(empty("Nobody here yet", "Tap who you know in a run, or save people from any profile with the extension.")); return; }
    const found = filterNetwork(people, search.value, closeSel.value as CloseFilter);
    if (!found.length) {
      const p = el("p", "pe-muted pe-none", "Nobody matches. ");
      p.append(btn("Clear filters", "btn-ghost pe-clear", () => { search.value = ""; closeSel.value = "any"; shown = PAGE; render(); }));
      list.replaceChildren(p); return;
    }
    list.replaceChildren(...found.slice(0, shown).map(networkCard));
    more.hidden = found.length <= shown;
    more.textContent = `Show more (${found.length - shown} left)`;
  }

  // ---- Wiring ----

  function select(s: Section, focus = false): void {
    section = s; shown = PAGE; render();
    if (focus) tabs.find(t => t.dataset.section === s)?.focus();
  }
  for (const t of tabs) t.addEventListener("click", () => select(t.dataset.section as Section));
  root.querySelector(".pe-seg")!.addEventListener("keydown", e => {
    const k = (e as KeyboardEvent).key;
    if (k === "ArrowLeft" || k === "ArrowRight") { e.preventDefault(); select(section === "leads" ? "network" : "leads", true); }
  });
  search.addEventListener("input", () => { shown = PAGE; render(); });
  closeSel.addEventListener("change", () => { shown = PAGE; render(); });
  more.addEventListener("click", () => { shown += PAGE; render(); });

  const tick = () => { if (document.visibilityState === "visible" && !root.hidden) void load(true); };
  document.addEventListener("visibilitychange", tick);

  return {
    show(): void {
      $<HTMLAnchorElement>("pe-full").href = `${ctx.base()}/people`;
      root.hidden = false;
      render();
      void load(!!people);
      clearInterval(poll);
      poll = setInterval(tick, POLL_MS);
    },
    hide(): void { root.hidden = true; clearInterval(poll); },
    /** The account or server changed: forget what was loaded. */
    reset(): void { people = null; li = null; shownSig = ""; editing.clear(); openReceipts.clear(); },
  };
}
