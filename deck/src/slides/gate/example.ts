// The gate slide's worked example. Mock data (fictional people), so the slide says so.
// The passing link is the real fixture from the mock run (content/mock.ts → near[]: Jordan Park,
// creatorweek.example/2025/panels). The failing one is an illustrative namesake case of the rule
// in lib/verify.ts nameForms() (D35): a bare surname near the quote is never a name match.
import { near, targets } from "../../content/mock";

const target = targets.find(t => t.person.name === "Maya Lee")!.person;
const ok = near.find(n => n.person.name === "Jordan Park" && n.ring === "linked")!;

export const TARGET = { name: target.name, org: target.org ?? "Glow Recipe" };

const host = (u: string) => u.replace(/^https?:\/\//, "");

export const PROPOSAL_OK = { a: ok.person.name, rel: "collaborated with", b: target.name, url: host(ok.url) };
export const PAGE_OK = { url: host(ok.url), site: "Creator Week 2025", title: "Panels · Day one", before: "Main Stage, 2:30 pm",
  quote: ok.quote };

export const PROPOSAL_BAD = { a: "Alex Chen", rel: "worked with", b: target.name, url: "beautynightly.example/launch-recap" };
export const PAGE_BAD = { url: "beautynightly.example/launch-recap", site: "Beauty Nightly", title: "Launch recap: the spring drop",
  before: "Posted after the event", quote: "Maya Lee (Glow Recipe) thanked Chen and the crew for a packed launch night" };

// The gate, as the code runs it. First a page-level identity check on a target's pages (D30,
// lib/steps/extract.ts processResult: aboutFocal / pageNamesOrg): the page names her company, so it
// is about this Maya Lee. Then per link, lib/verify.ts acceptEdge: the quote is on the page, and both
// full names are within 600 characters of it (MAX_DISTANCE; a bare surname never counts, D35).
export const PAGE_CHECK = (name: string, org: string) => ({ q: `Is this page about this ${name}?`, a: `It names ${org}` });
export const LINK_CHECKS = [
  "The quote is really on the page",
  "Both full names within 600 characters of it",
];
export const REASON_BAD = "full name not near the quote";
