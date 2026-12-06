// What the chat slide shows, in the deck's example world (Kay Brooks, beauty creator; Glow Recipe).
// The shapes follow the real chat (D55): each chip is a real tool name from lib/chat-tools.ts with a
// progress line like the ones that tool emits; each lead card is what leadCard() builds from a
// web_leads finding (name, role · org, the page's quote, the page's host). Names are illustrative.
import { D } from "../card/data";

export const ask = "Who runs creator partnerships at Glow Recipe?";

// One chip per move, in order: her own saved people first, then the web.
export const calls = [
  { tool: "crm_people", say: "No one saved at Glow Recipe yet" },
  { tool: "web_leads", say: "Searching creator partnerships at Glow Recipe" },
  { tool: "web_leads", say: "Reading creatorweek.example" },
  { tool: "web_leads", say: "Reading glowrecipe.example" },
];

// The cards web_leads returned. The first is the deck's Maya Lee (the mock Path Card's target).
const role = D.headline ?? "Creator Partnerships Manager", org = D.org ?? "Glow Recipe";
export const leads = [
  { name: D.name, role, org, quote: `${D.name}, ${role}, ${org}`, host: "creatorweek.example" },
  { name: "Hana Mori", role: "Community Manager", org: "Glow Recipe",
    quote: "Hana Mori, Community Manager at Glow Recipe", host: "glowrecipe.example" },
];

export const initials = (n: string) => n.split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
