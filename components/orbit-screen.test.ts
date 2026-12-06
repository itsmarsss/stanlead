// Component tests for the orbit screen pieces (#18, #19): rendered to static HTML, no DOM.
import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initial } from "@/app/state";
import type { UIState } from "@/app/state";
import type { Edge, Person, Target } from "@/lib/types";
import { SourceChip, sourceOf } from "./SourceChip";
import { OrbitChip } from "./OrbitChip";
import { TargetTabs } from "./TargetTabs";
import { ResearchFeed } from "./ResearchFeed";
import { KnowPopover } from "./KnowPopover";
import { OrbitList, chipState } from "./OrbitView";
import { Boosters } from "./Boosters";
import { findLabel, knowsByTarget } from "./screens/OrbitScreen";
import { chipLabel } from "@/lib/client/labels";

const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({ id, name, aliases: [], handles: [], urls: [], ...extra });
const maya = person("maya", "Maya Lee", { org: "Glow Recipe", headline: "Creator Partnerships" });
const jordan = person("jordan", "Jordan Park", { handles: ["@jordanpark"] });
const edge: Edge = { id: "e1", from: "maya", to: "jordan", relation: "collaborated", evidenceUrl: "https://www.creatorweek.example/2025/panels#top",
  evidenceQuote: "Panel: brand-creator trust, with Maya Lee and Jordan Park", evidenceVia: "page", pageDate: "2025-06-02", confidence: 0.8, foundVia: [] };
const snippet: Edge = { ...edge, id: "e2", evidenceVia: "snippet", evidenceUrl: "https://www.linkedin.com/in/example-maya" };
const target: Target = { person: maya, fit: 0.94, fitReason: "Runs creator deals", sourceUrl: "https://x.example", sourceQuote: "q", named: true };
const noop = () => {};

describe("SourceChip", () => {
  it("links to the page scrolled to the quote", () => {
    const s = sourceOf({ edge });
    expect(s.label).toBe("creatorweek.example · collab");
    expect(s.href).toBe("https://www.creatorweek.example/2025/panels#:~:text=Panel%3A%20brand%2Dcreator%20trust%2C%20with%20Maya%20Lee%20and%20Jordan");
    const html = renderToStaticMarkup(h(SourceChip, { edge }));
    expect(html).toContain('target="_blank"');
    expect(html).toContain("Panel: brand-creator trust");
  });
  it("snippet evidence reads LinkedIn · search result and opens the URL as-is", () => {
    expect(sourceOf({ edge: snippet })).toMatchObject({ label: "LinkedIn · search result", href: "https://www.linkedin.com/in/example-maya" });
  });
  it("org evidence", () => {
    expect(sourceOf({ orgEvidence: { url: "https://glow.example/about", quote: "Chris Tan, Social" }, org: "Glow Recipe" }).label)
      .toBe("glow.example · works at Glow Recipe");
  });
});

describe("OrbitChip", () => {
  it("known chips show a check and closeness, suggested ones the label", () => {
    const known = renderToStaticMarkup(h(OrbitChip, { person: jordan, state: "known", ring: "linked", label: "collab · x", closeness: 3, onClick: noop }));
    expect(known).toContain("bg-accent");
    expect(known).toContain("you know them well");
    const sug = renderToStaticMarkup(h(OrbitChip, { person: jordan, state: "suggested", ring: "linked", label: "collab · x", onClick: noop }));
    expect(sug).toContain("We think you know them");
  });
  it("chipState: a dismissed suggestion loses its glow; known wins", () => {
    const suggested = { jordan: [{ dId: "maya", edgeId: "e_a1" }] };
    expect(chipState("jordan", { knows: {}, suggested, dismissed: {} })).toBe("suggested");
    expect(chipState("jordan", { knows: {}, suggested, dismissed: { jordan: true } })).toBe("default");
    expect(chipState("jordan", { knows: { jordan: { personId: "jordan", closeness: 2, at: 1 } }, suggested, dismissed: {} })).toBe("known");
  });
  it("sub-line: relation, domain, else role, else handle", () => {
    expect(chipLabel(jordan, "maya", { e1: edge })).toBe("collab · creatorweek.example");
    expect(chipLabel(jordan, "maya", { e2: snippet })).toBe("collab · LinkedIn");
    expect(chipLabel(jordan, "maya", {})).toBe("@jordanpark");
  });
});

describe("TargetTabs", () => {
  it("shows name, org, fit, the named badge and the connection degree", () => {
    const html = renderToStaticMarkup(h(TargetTabs, { targets: [target], focusD: "maya", knowsByD: { maya: 1 }, onFocus: noop }));
    expect(html).toContain("Maya Lee");
    expect(html).toContain("94% match");
    expect(html).toContain("named");
    expect(html).toContain(">2nd<");
    expect(html).toContain("2nd: you know 1 person close to Maya who could introduce you.");
    const first = renderToStaticMarkup(h(TargetTabs, { targets: [target], focusD: "maya", knowsByD: { maya: 2 }, direct: { maya: true }, onFocus: noop }));
    expect(first).toContain(">1st<");
    expect(first).toContain("1st: you know Maya yourself.");
    const none = renderToStaticMarkup(h(TargetTabs, { targets: [target], focusD: "maya", knowsByD: {}, onFocus: noop }));
    expect(none).not.toContain("degree");
    expect(html).toContain('aria-selected="true"');
  });
});

describe("ResearchFeed", () => {
  it("styles lead lines apart and uses favicons", () => {
    const html = renderToStaticMarkup(h(ResearchFeed, { done: false, status: "Mapping", lines: [
      { seq: 1, step: "orbit", message: "Following lead: a panel", kind: "lead" },
      { seq: 2, step: "orbit", message: "Jordan and Maya: collab", kind: "edge", domain: "creatorweek.com" },
      { seq: 3, step: "orbit", message: "Fixture page", kind: "info", domain: "creatorweek.example" },
    ] }));
    expect(html).toContain('data-kind="lead"');
    expect(html).toContain("https://creatorweek.com/favicon.ico");
    expect(html).not.toContain("https://creatorweek.example/favicon.ico");   // reserved test domains get a letter
  });
});

describe("KnowPopover", () => {
  it("offers the 0-5 scale from Strangers to Close friends, the note, evidence and Dismiss for a suggestion", () => {
    const html = renderToStaticMarkup(h(KnowPopover, { person: jordan, evidence: [edge], suggestion: { dismissed: false },
      onKnow: noop, onRemove: noop, onDismiss: noop, onClose: noop }));
    for (const t of ["How well do you know Jordan?", "0: Strangers", "5: Close friends", "How you know Jordan", "We think you know Jordan", "Not someone I know", "creatorweek.example · collab"]) expect(html).toContain(t);
    expect(html).not.toContain("Remove");
  });
  it("a known person shows Remove and their saved note", () => {
    const html = renderToStaticMarkup(h(KnowPopover, { person: jordan, evidence: [], know: { personId: "jordan", closeness: 3, voiceNote: "two collabs", at: 1 },
      onKnow: noop, onRemove: noop, onDismiss: noop, onClose: noop }));
    expect(html).toContain("Remove");
    expect(html).toContain("two collabs");
  });
});

describe("Find my path label", () => {
  const s: UIState = { ...initial, screen: "orbit", targets: [target], near: { maya: [{ personId: "jordan", ring: "linked" }] } };
  it("follows your taps: a way in with none, then your path or paths", () => {
    expect(findLabel(s)).toBe("Show me a way in");
    const tapped = { ...s, knows: { jordan: { personId: "jordan", closeness: 3 as const, at: 1 } } };
    expect(findLabel(tapped)).toBe("Show me my path");
    expect(findLabel({ ...tapped, knows: { ...tapped.knows, sam: { personId: "sam", closeness: 2 as const, at: 2 } } })).toBe("Show me my paths");
    expect(knowsByTarget(tapped)).toEqual({ maya: 1 });
  });
});

describe("Restyle (D32)", () => {
  it("the narrow-screen list shows a person once, on the closer ring", () => {
    const html = renderToStaticMarkup(h(OrbitList, { target, people: { maya, jordan }, edges: { e1: edge },
      near: [{ personId: "jordan", ring: "org" }, { personId: "jordan", ring: "linked" }, { personId: "jordan", ring: "linked" }],
      knows: {}, suggested: {}, dismissed: {}, onChip: noop, onCentre: noop }));
    expect(html.match(/data-person="jordan"/g)).toHaveLength(1);
    expect(html).toMatch(/Linked to Maya<span class="count"[^>]*>1<\/span>/);
    expect(html).not.toContain("At Glow Recipe");
    expect(html).toContain("94% match");
  });
  it("user-provided receipts are labelled as the user's and not styled as checked sources", () => {
    const own = renderToStaticMarkup(h(SourceChip, { edge: { ...edge, evidenceVia: "screenshot", evidenceUrl: "" } }));
    expect(own).toContain("mutual connection, from your screenshot");
    expect(own).not.toContain("bg-ok-soft");
    expect(own).not.toContain("Opens the source");
    expect(renderToStaticMarkup(h(SourceChip, { edge }))).toContain("bg-ok-soft");
  });
  it("boosters are one row of tabs, quickest first; Name someone at {org} only when asked for", () => {
    const all = renderToStaticMarkup(h(Boosters, { targetName: "Maya Lee", org: "Glow Recipe", showKnowAnyone: true,
      onKnowName: async () => null, onMutuals: async () => "", onConnections: async () => "" }));
    for (const t of ["Name someone at Glow Recipe", "Add Maya&#x27;s mutuals", "Import your LinkedIn connections", "your target at Glow Recipe"]) expect(all).toContain(t);
    expect(all.indexOf("Name someone")).toBeLessThan(all.indexOf("Add Maya"));
    expect(all.indexOf("Add Maya")).toBeLessThan(all.indexOf("Import your"));
    expect(all).toMatch(/aria-selected="true"[^>]*><span class="boosters-title">Name someone/);   // the name check starts open
    const some = renderToStaticMarkup(h(Boosters, { targetName: "Maya Lee", org: "Glow Recipe", showKnowAnyone: false, onMutuals: async () => "" }));
    expect(some).not.toContain("Name someone at");
    expect(renderToStaticMarkup(h(Boosters, { targetName: "Maya Lee", showKnowAnyone: false }))).toBe("");
  });
});
