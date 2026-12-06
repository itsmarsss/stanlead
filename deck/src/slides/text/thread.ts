// The example Text StanLead thread. StanLead's lines are the real reply copy from lib/messaging
// (text.ts ASK_PROFILE / ASK_KNOWS / listText / resultTexts, conversation.ts LOOKING / "Got it: …
// Finding your best path…"), trimmed to their first lines ("…" marks a cut; the list drops its
// header and the how-to-reply line). The knows question (D49) came after the measured run, so
// it carries no timeline mark; the slide labels the times as measured on a test run. The example is
// the deck's one fictional world (content/mock.ts, eval/fixtures/demo-card.json: Kay → Jordan
// → Maya at Glow Recipe). `mark` is the timeline marker the reply lands on; its measured second
// is live.textTimeline[mark] (content/numbers.ts).
import { live } from "../../content/numbers";

export type Msg = {
  who: "me" | "lead";
  text: string;
  step: 0 | 1;           // build step it lands in
  mark?: number;         // index into live.textTimeline: this reply lands at that measured second
};

export const thread: Msg[] = [
  { who: "me", step: 0, text: "I want a skincare brand deal" },
  { who: "lead", step: 0, mark: 0, text: "On it. Send your Stan Store or link-in-bio…" },
  { who: "me", step: 0, text: "Kay Brooks, beauty creator\nstan.store/kaybeauty" },
  { who: "lead", step: 0, text: "Anyone you already know in this world? Send names, or 'skip'." },
  { who: "me", step: 0, text: "skip" },
  { who: "lead", step: 0, mark: 1, text: "Looking for who can say yes…" },
  { who: "lead", step: 0, mark: 2,
    text: "Best person to say yes: Maya Lee…\n1. Jordan Park: collab\n2. Nina Cho: collab" },
  { who: "me", step: 0, text: "1 know well" },
  { who: "lead", step: 0, mark: 3, text: "Got it: Jordan Park (know well). Finding your best path…" },
  // The result's path, talking points and forward-ready ask land in the same second; the deck
  // shows the last of them, the Path Card link, which then opens.
  { who: "lead", step: 1, mark: 4, text: "Path Card (send it to Jordan to vouch for you):" },
];

// The left-hand timeline: one row per measured reply.
const T = live.textTimeline.map(x => x.t);   // 0, 3, 23.5, 30, 43.3
export const marks = [
  { t: T[0], time: `${T[0]} s`, label: "Asks who you are" },
  { t: T[1], time: `${T[1]} s`, label: "Looking for who can say yes" },
  { t: T[2], time: `${T[2]} s`, label: "The people around Maya" },
  { t: T[3], time: `~${Math.round(T[3])} s`, label: "Finding your best path" },
  { t: T[4], time: `${T[4]} s`, label: "Path Card link" },
];
