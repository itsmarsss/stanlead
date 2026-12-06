// The chat's DOM (D55): one element per conversation row, built with textContent and checked hrefs
// only (never innerHTML with server text). Pure of state: the panel passes callbacks.
import { formatText, safeHref, workLabel } from "./model";
import type { Card, Item, MessagesCard, NudgeCard, PathCard, PersonAction, PersonCard } from "./types";

export interface Handlers {
  onPerson(item: Extract<Item, { kind: "card" }>, card: PersonCard, a: PersonAction): void;
  onWrite(item: Extract<Item, { kind: "card" }>, card: PathCard): void;
  onCopy(item: Extract<Item, { kind: "card" }>, index: number, text: string): void;
  onSuggest(text: string): void;
  onAllow(item: Extract<Item, { kind: "perm" }>): void;
  isOpen(id: string): boolean;
  setOpen(id: string, open: boolean): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const MARK = "M74 100.66A38 38 0 1 0 54 100.66V66a10 10 0 0 1 20 0Z";
export function mark(cls = "mark"): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 128 128"); svg.setAttribute("class", cls); svg.setAttribute("aria-hidden", "true");
  const r = document.createElementNS(ns, "rect"); r.setAttribute("width", "128"); r.setAttribute("height", "128"); r.setAttribute("rx", "30");
  const p = document.createElementNS(ns, "path"); p.setAttribute("d", MARK);
  svg.append(r, p);
  return svg;
}

/** Server text as DOM: text nodes, <strong>, <br>, and <a> for http(s) links. */
export function richText(text: string): DocumentFragment {
  const f = document.createDocumentFragment();
  for (const t of formatText(text)) {
    if (t.t === "br") f.append(el("br"));
    else if (t.t === "bold") f.append(el("strong", undefined, t.s));
    else if (t.t === "link") {
      const href = safeHref(t.href);
      if (!href) { f.append(t.s); continue; }
      const a = el("a", undefined, t.s.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""));
      a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer";
      f.append(a);
    } else f.append(t.s);
  }
  return f;
}

const hostOf = (u?: string) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };

function sourceLink(url: string | undefined, label?: string): HTMLElement | null {
  const href = safeHref(url);
  if (!href) return label ? el("span", "src", label) : null;
  const a = el("a", "src", label || hostOf(href));
  a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer";
  a.prepend(linkIcon());
  return a;
}

function linkIcon(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "ico");
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", "M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1");
  p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", "1.5"); p.setAttribute("stroke-linecap", "round");
  svg.append(p);
  return svg;
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("");

const ACTION_LABEL: Record<PersonAction, string> = { save: "Save", know_well: "Know well", know_bit: "Know a bit", dismiss: "Dismiss" };
const STATUS_LABEL: Record<NonNullable<PersonCard["status"]>, string> = { lead: "Lead", target: "Target", near: "Near them", known: "You know them", saved: "In your network" };

function personCard(item: Extract<Item, { kind: "card" }>, c: PersonCard, h: Handlers): HTMLElement {
  const box = el("article", "pcard");
  box.setAttribute("aria-label", c.name);
  const top = el("div", "pc-top");
  const av = el("span", "avatar", initials(c.name)); av.setAttribute("aria-hidden", "true");
  if (c.photoUrl && /^https:\/\//.test(c.photoUrl)) {
    // D62: the face over the initials; a photo that fails (an expired LinkedIn url) leaves the initials.
    const img = document.createElement("img");
    img.alt = ""; img.referrerPolicy = "no-referrer"; img.loading = "lazy"; img.decoding = "async";
    img.addEventListener("error", () => img.remove());
    img.src = c.photoUrl;
    av.append(img);
  }
  const who = el("div", "pc-who");
  const name = el("h3", "pc-name", c.name);
  const role = [c.role, c.org].filter(Boolean).join(" · ");
  who.append(name);
  if (role) who.append(el("p", "pc-role", role));
  top.append(av, who);
  if (c.status) top.append(el("span", `tag tag-${c.status}`, STATUS_LABEL[c.status]));
  box.append(top);
  if (c.why) box.append(el("p", "pc-why", c.why));
  if (c.quote) { const q = el("blockquote", "pc-quote"); q.textContent = `“${c.quote}”`; box.append(q); }
  const src = sourceLink(c.sourceUrl, c.sourceLabel);
  if (src) box.append(src);
  if (c.actions.length) {
    const row = el("div", "pc-actions");
    for (const a of c.actions) {
      const b = el("button", a === "save" ? "btn btn-primary btn-sm" : a === "dismiss" ? "btn btn-ghost btn-sm" : "btn btn-outline btn-sm", ACTION_LABEL[a]);
      b.type = "button"; b.disabled = !!item.done;
      b.setAttribute("aria-label", `${ACTION_LABEL[a]}: ${c.name}`);
      b.addEventListener("click", () => { for (const x of Array.from(row.querySelectorAll("button"))) x.disabled = true; h.onPerson(item, c, a); });
      row.append(b);
    }
    box.append(row);
  }
  outcome(box, item);
  return box;
}

function outcome(box: HTMLElement, item: Extract<Item, { kind: "card" }>) {
  if (item.done) { const p = el("p", "pc-done", item.done); p.setAttribute("role", "status"); box.append(p); }
  if (item.error) { const p = el("p", "pc-error", item.error); p.setAttribute("role", "alert"); box.append(p); }
}

function pathCard(item: Extract<Item, { kind: "card" }>, c: PathCard, h: Handlers): HTMLElement {
  const box = el("article", "pathcard");
  box.setAttribute("aria-label", `Path: ${c.nodes.join(" to ")}`);
  const head = el("p", "eyebrow", "Warm path");
  const chain = el("ol", "chain");
  c.nodes.forEach((n, i) => {
    if (i > 0) { const arrow = el("li", "arrow", "→"); arrow.setAttribute("aria-hidden", "true"); chain.append(arrow); }
    chain.append(el("li", i === 0 ? "node me" : i === c.nodes.length - 1 ? "node goal" : "node", n));
  });
  box.append(head, chain);
  if (c.why) box.append(el("p", "pc-why", c.why));
  const rec = el("p", "receipt");
  rec.append(el("span", "receipt-k", "Receipt"));
  const t = el("span", "receipt-t", c.receipt);
  rec.append(t);
  box.append(rec);
  const src = c.own ? el("span", "src own", "from your LinkedIn") : sourceLink(c.receiptUrl);
  if (src) box.append(src);
  const row = el("div", "pc-actions");
  const b = el("button", "btn btn-primary btn-sm", item.done ? "Messages below" : "Write the messages");
  b.type = "button"; b.disabled = !!item.done;
  b.addEventListener("click", () => { b.disabled = true; b.textContent = "Writing…"; h.onWrite(item, c); });
  row.append(b);
  box.append(row);
  if (item.error) outcome(box, { ...item, done: undefined });
  return box;
}

function messagesCard(item: Extract<Item, { kind: "card" }>, c: MessagesCard, h: Handlers): HTMLElement {
  const box = el("article", "msgcard");
  box.setAttribute("aria-label", "Messages");
  box.append(el("p", "eyebrow", "Messages"));
  c.items.forEach((m, i) => {
    const one = el("section", "msg");
    const top = el("div", "msg-top");
    top.append(el("h3", "msg-label", m.label));
    const copy = el("button", "btn btn-ghost btn-sm copy", item.copied === i ? "Copied" : "Copy");
    copy.type = "button"; copy.setAttribute("aria-label", `Copy: ${m.label}`);
    copy.addEventListener("click", () => h.onCopy(item, i, m.text));
    top.append(copy);
    const body = el("p", "msg-text"); body.append(richText(m.text));
    one.append(top, body);
    box.append(one);
  });
  return box;
}

function nudgeCard(c: NudgeCard): HTMLElement {
  const box = el("article", "nudge");
  const dot = el("span", "nudge-dot"); dot.setAttribute("aria-hidden", "true");
  const body = el("div", "nudge-body");
  body.append(el("p", "nudge-text", c.text));
  const src = sourceLink(c.url);
  if (src) body.append(src);
  box.append(dot, body);
  return box;
}

function card(item: Extract<Item, { kind: "card" }>, h: Handlers): HTMLElement {
  const c: Card = item.card;
  if (c.kind === "person") return personCard(item, c, h);
  if (c.kind === "path") return pathCard(item, c, h);
  if (c.kind === "messages") return messagesCard(item, c, h);
  return nudgeCard(c);
}

function work(item: Extract<Item, { kind: "work" }>, h: Handlers): HTMLElement {
  const d = el("details", `work work-${item.state}`);
  d.open = h.isOpen(item.id);
  d.addEventListener("toggle", () => h.setOpen(item.id, d.open));
  const s = el("summary");
  const ind = el("span", item.state === "working" ? "spinner" : "work-dot"); ind.setAttribute("aria-hidden", "true");
  const label = el("span", "work-label", workLabel(item));
  s.append(ind, label);
  if (item.state === "working") s.setAttribute("aria-label", `Working: ${workLabel(item)}`);
  d.append(s);
  const ol = el("ol", "work-steps");
  for (const st of item.steps) ol.append(el("li", undefined, st));
  d.append(ol);
  return d;
}

/** One conversation row. */
export function renderItem(item: Item, h: Handlers): HTMLElement {
  const row = el("div", `row row-${item.kind}`);
  row.dataset.id = item.id;
  if (item.kind === "user") { const b = el("div", "bubble"); b.append(richText(item.text)); row.append(b); return row; }
  if (item.kind === "assistant") {
    const av = mark("avatar-mark");
    const body = el("div", "say");
    const t = el("div", "say-text"); t.append(richText(item.text));
    body.append(t);
    if (item.suggestions?.length) {
      const chips = el("div", "chips-row");
      for (const s of item.suggestions) {
        const b = el("button", "chip-btn", s); b.type = "button";
        b.addEventListener("click", () => h.onSuggest(s));
        chips.append(b);
      }
      body.append(chips);
    }
    row.append(av, body);
    return row;
  }
  if (item.kind === "work") { row.append(work(item, h)); return row; }
  if (item.kind === "card") { row.append(card(item, h)); return row; }
  if (item.kind === "perm") {
    const box = el("div", "perm");
    box.append(el("p", undefined, item.text));
    const b = el("button", "btn btn-primary btn-sm", item.granted ? "Allowed" : "Allow StanLead to browse");
    b.type = "button"; b.disabled = !!item.granted;
    b.addEventListener("click", () => h.onAllow(item));
    box.append(b);
    row.append(box);
    return row;
  }
  const e = el("p", "chat-error", item.text); e.setAttribute("role", "alert"); row.append(e);
  return row;
}
