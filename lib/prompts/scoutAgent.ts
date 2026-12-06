// Smart Scout's step prompt (D53): one page the user's own browser is showing → exactly one next
// action. Fast model, temperature 0. The model only chooses; the server verifies every finding
// against this page's text (rule 1) and the extension refuses any link that acts on the world.
import { z } from "zod";

export type Mission = "enrich" | "leads" | "connections";

export type ScoutAgentInput = {
  mission: Mission;
  goal?: string;
  person?: { name: string; org?: string; headline?: string };
  page: { url: string; title: string; text: string; links: { i: number; text: string; href: string }[] };
  history: string[];
  stepsLeft: number;
};

const say = z.string().max(300).nullish();

export const finding = z.object({
  kind: z.enum(["role", "post", "lead", "connection"]),
  name: z.string(),
  otherName: z.string().nullish(),
  org: z.string().nullish(),
  title: z.string().nullish(),
  quote: z.string(),
  url: z.string().nullish(),
});
export type AgentFinding = z.infer<typeof finding>;

export const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open_link"), index: z.number().int().min(0), say }),
  z.object({ action: z.literal("search"), query: z.string().min(2).max(200), say }),
  z.object({ action: z.literal("scroll"), say }),
  z.object({ action: z.literal("back"), say }),
  z.object({ action: z.literal("record"), findings: z.array(finding).min(1).max(8), say }),
  z.object({ action: z.literal("done"), reason: z.string().max(300), say }),
]);
export type AgentAction = z.infer<typeof schema>;

const GOALS: Record<Mission, (i: ScoutAgentInput) => string> = {
  enrich: i => `Update what the user knows about ${i.person!.name}${i.person!.org ? ` (last known at ${i.person!.org}` : " ("}${i.person!.headline ? `, "${i.person!.headline}")` : ")"}: their CURRENT role and organisation, and ONE recent specific thing they made, said or did (a post, talk, episode, launch).
Record kind "role" (name = ${i.person!.name}, org, title) and kind "post" (name = ${i.person!.name}).`,
  leads: i => `Find named people who can say yes to this goal: "${i.goal}". A lead is a real, named person whose own role (as the page states it) puts them in charge of that decision: head of, director, producer, founder, partnerships lead, etc. Not a company, not a generic inbox.
Record kind "lead" (name, org, title).`,
  connections: i => `Find other people PUBLICLY connected to ${i.person!.name}${i.person!.org ? ` (${i.person!.org})` : ""}: co-authors, co-hosts, podcast guests or hosts, co-founders, teammates listed on the same team page, co-speakers on the same panel.
Record kind "connection": name = the other person, otherName = "${i.person!.name}", org/title of the other person if stated. The quote must name BOTH people (or sit right next to both names), and say how they are connected.`,
};

export function build(i: ScoutAgentInput): string {
  const links = i.page.links.map(l => `[${l.i}] ${l.text.slice(0, 120)} → ${l.href.slice(0, 200)}`).join("\n");
  return `You are Smart Scout, a careful research agent browsing the public web in the user's own Chrome, one action at a time.
MISSION: ${GOALS[i.mission](i)}

RULES
- Choose exactly ONE action. You have ${i.stepsLeft} action${i.stepsLeft === 1 ? "" : "s"} left for this task.
- Only read public pages. Never log in, never type into forms, never submit, buy, follow, connect, message, like or share anything. Links that do those are already hidden from you.
- Skip LinkedIn, Instagram, X/Twitter, TikTok and Facebook pages unless no other source exists; the user's browser may refuse them.
- "record" only facts THIS PAGE states. Each finding's "quote" is copied character for character from PAGE TEXT below (one or two sentences, 20-300 characters) and contains the person's full name or sits right beside it. Never paraphrase, never combine text from different places, never use the history or your own knowledge. Findings that fail this check are thrown away.
- A full name is first and last name as the page writes it. Never a bare surname or a handle alone.
- Do not record a person already listed in HISTORY as recorded.
- Prefer people's own pages, company team or about pages, podcast and event pages, press releases, and articles. A search results page lists numbered results, each a title, its url and a snippet: open the most promising result with open_link (its number is the result's number) rather than recording from snippets, unless a snippet itself states the fact verbatim; then quote that one snippet only.
- "search" runs a web search for your query (use quotes around full names) and shows you its results page. Do not repeat a search from HISTORY.
- When the mission is met for this task, or nothing useful is left to try, choose "done".
- "say": one short line, present tense, for the user's live log (e.g. "Opening the team page on getsubmarine.com").

ACTIONS (JSON, one of)
{"action":"open_link","index":<number from LINKS>,"say":"…"}
{"action":"search","query":"…","say":"…"}
{"action":"scroll","say":"…"}   (shows the next part of this page)
{"action":"back","say":"…"}
{"action":"record","findings":[{"kind":"role|post|lead|connection","name":"…","otherName":"…|null","org":"…|null","title":"…|null","quote":"verbatim from PAGE TEXT"}],"say":"…"}
{"action":"done","reason":"…","say":"…"}

HISTORY (oldest first)
${i.history.length ? i.history.map(h => `- ${h}`).join("\n") : "- (nothing yet)"}

PAGE
URL: ${i.page.url}
TITLE: ${i.page.title}
LINKS:
${links || "(none)"}
PAGE TEXT:
${i.page.text}`;
}

export const scoutAgentPrompt = { build, schema };
