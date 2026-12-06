// The example Text StanLead thread. StanLead's lines use the real reply copy from lib/messaging
// (text.ts ASK_PROFILE / ASK_KNOWS / listText / resultTexts, conversation.ts LOOKING / "Got it:
// … Finding your best path…" / "Prefer tapping?"). The example is the deck's one
// fictional world (content/mock.ts,
// eval/fixtures/demo-card.json: Kay → Jordan → Maya at Glow Recipe). `at` is the measured second (content/numbers.ts live.textTimeline) a StanLead reply
// landed in the sim run; the knows question came after that run, so it carries no time.
import { live } from "../../content/numbers";

export type Msg = {
  who: "me" | "bridge";
  text: string;
  at?: number;          // real seconds after the first text (measured), shown under the bubble
  typing?: boolean;     // StanLead shows the typing dots before this one
  step: 0 | 1;          // build step it lands in
  noStamp?: boolean;    // drives the clock but shows no time under it (the hero stat says it)
  approx?: boolean;     // the measured time is approximate ("~30 s")
  card?: boolean;       // the Path Card link preview
  row?: number;         // which "you text" row lights up when this one is sent
};

const T = live.textTimeline.map(x => x.t);   // 0, 3, 23.5, 30, 43.3

export const thread: Msg[] = [
  { who: "me", text: "I want a skincare brand deal", step: 0, row: 0 },
  { who: "bridge", typing: true, at: T[0], step: 0,
    text: "On it. Send your Stan Store or link-in-bio, or tell me who you are in one line." },
  { who: "me", text: "Kay Brooks, beauty creator stan.store/kaybeauty", step: 0, row: 1 },
  { who: "bridge", typing: true, step: 0, text: "Anyone you already know in this world? Send names, or 'skip'." },
  { who: "me", text: "skip", step: 0, row: 2 },
  { who: "bridge", typing: true, at: T[1], step: 0, text: "Looking for who can say yes…" },
  { who: "bridge", typing: true, at: T[2], step: 0,
    text: "Best person to say yes: Maya Lee, Creator Partnerships Manager.\n\nPeople around them:\n1. Jordan Park: collab (creatorweek.example)\n2. Nina Cho: collab (creatorweek.example)\n\nReply with the numbers of anyone you know (e.g. 1, 4 or 1 we did two collabs). Add \"know well\" if you're close." },
  { who: "me", text: "1 know well", step: 0, row: 3 },
  { who: "bridge", typing: true, at: T[3], approx: true, step: 0, text: "Got it: Jordan Park (know well). Finding your best path…" },
  { who: "bridge", typing: true, step: 1,
    text: "You → Jordan Park → Maya Lee\n\nYou know Jordan well, and Jordan has worked with Maya twice: a Creator Week panel and the Dew Drops campaign." },
  { who: "bridge", step: 1,
    text: "Things to talk about with Maya:\n1. Her Creator Week 2025 panel on brand-creator trust\n2. The Dew Drops creator launch she ran\n3. What your audience asks about Glow Recipe products" },
  { who: "bridge", step: 1,
    text: "Your ask to Jordan (ready to forward):\n\nWanted to introduce Kay Brooks: she makes honest, routine-led skincare videos for 40k YouTube subscribers. After the Dew Drops creator launch, she'd like to pitch Glow Recipe a routine series built the same way. Can I send you her email?" },
  { who: "bridge", at: T[4], noStamp: true, step: 1, card: true,
    text: "Path Card (send it to Jordan to vouch for you):" },
];

export const rows = [
  "a goal",
  "your link or name",
  "who you know, or “skip”",
  "the numbers of people you know",
];
