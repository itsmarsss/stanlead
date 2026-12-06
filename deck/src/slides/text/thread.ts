// The example Text Bridge thread. Bridge's lines use the real reply copy from lib/messaging
// (text.ts ASK_PROFILE / ASK_KNOWS / listText / resultTexts, conversation.ts LOOKING / "Got it:
// … Finding your best path…" / "Prefer tapping?"). The goal, the creator and every name are
// fictional. `at` is the measured second (content/numbers.ts live.textTimeline) a Bridge reply
// landed in the sim run; the knows question came after that run, so it carries no time.
import { live } from "../../content/numbers";

export type Msg = {
  who: "me" | "bridge";
  text: string;
  at?: number;          // real seconds after the first text (measured), shown under the bubble
  typing?: boolean;     // Bridge shows the typing dots before this one
  step: 0 | 1;          // build step it lands in
  approx?: boolean;     // the measured time is approximate ("~30 s")
  card?: boolean;       // the Path Card link preview
  row?: number;         // which "you text" row lights up when this one is sent
};

const T = live.textTimeline.map(x => x.t);   // 0, 3, 23.5, 30, 43.3

export const thread: Msg[] = [
  { who: "me", text: "I want to get my band on a local festival lineup", step: 0, row: 0 },
  { who: "bridge", typing: true, at: T[0], step: 0,
    text: "On it. Send your Stan Store or link-in-bio, or tell me who you are in one line." },
  { who: "me", text: "Riley Moss, singer in The Latecomers stan.store/rileymoss", step: 0, row: 1 },
  { who: "bridge", typing: true, step: 0, text: "Anyone you already know in this world? Send names, or 'skip'." },
  { who: "me", text: "skip", step: 0, row: 2 },
  { who: "bridge", typing: true, at: T[1], step: 0, text: "Looking for who can say yes…" },
  { who: "bridge", typing: true, at: T[2], step: 0,
    text: "Best person to say yes: Dana Ortiz, talent buyer at Riverside Sound Fest.\n\nPeople around them:\n1. Sam Okafor: worked together (riversidesound.org)\n2. Lena Park: hosted Dana (wrsf.fm)\n3. Theo Grant: same team\n\nReply with the numbers of anyone you know (e.g. 1, 4 or 1 we did two collabs). Add \"know well\" if you're close." },
  { who: "bridge", step: 0, text: "Prefer tapping? …/?run=r_…" },
  { who: "me", text: "2 know well", step: 0, row: 3 },
  { who: "bridge", typing: true, at: T[3], approx: true, step: 0, text: "Got it: Lena Park (know well). Finding your best path…" },
  { who: "bridge", typing: true, step: 1,
    text: "You → Lena Park → Dana Ortiz\n\nLena hosted Dana on her station's live sessions and books local acts." },
  { who: "bridge", step: 1,
    text: "Things to talk about with Dana:\n1. The live sessions Lena hosted\n2. Riverside's local-stage slot\n3. Your sold-out EP show" },
  { who: "bridge", step: 1,
    text: "Your ask to Lena (ready to forward):\n\nCould you intro me to Dana? We'd love a shot at the local stage this summer." },
  { who: "bridge", at: T[4], step: 1, card: true,
    text: "Path Card (send it to Lena to vouch for you):" },
];

export const rows = [
  "a goal",
  "your link or name",
  "who you know, or “skip”",
  "the numbers of people you know",
];
