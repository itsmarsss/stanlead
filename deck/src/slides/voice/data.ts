// The "In her voice" slide's content. Real generated output from the mock run (fictional people):
// eval/fixtures/demo-phase2.jsonl, messages.ready for p_jordan_maya (style "mine"), and the
// evidence quotes from eval/fixtures/demo-card.json path.edges.

const host = (u: string) => u.replace(/^https?:\/\//, "");

// talkingPoints.withD, the two with a source (lib/messages.lint.ts sourcedPoints drops unsourced
// withD points), each with the quote its page gave the link (demo-card.json path.edges).
export const POINTS = [
  {
    point: "Her Creator Week 2025 panel on brand-creator trust",
    url: host("https://creatorweek.example/2025/panels"),
    quote: "Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park",
  },
  {
    point: "The Dew Drops creator launch she ran",
    url: host("https://glowrecipe.example/blog/dew-drops-creators"),
    quote: "Maya Lee brought Jordan Park on as one of the first creators for the Dew Drops launch campaign",
  },
];

// toB, "Your voice" (style "mine"). The greeting word comes from her style card (lib/messages.ts
// greetWord: "Hey" only if her samples greet that way; else "Hi"), and there is no sign-off.
export const ASK_GREETING = "Hey Jordan,";
export const ASK_BODY =
  "your Creator Week panel with Maya Lee on brand-creator trust keeps coming up when I pitch brands. " +
  "Could you introduce me to her? I want to pitch Glow Recipe a routine-led skincare series for my channel, " +
  "and I've written a short blurb you can forward. If now's a bad time, no worries.";

// Generic keeps "Hi Jordan, … Thanks, Kay" (DEVLOG, D38 "Your voice vs Generic"). Its body isn't in
// a fixture, so the slide shows it as placeholder bars, never invented text.

// toD as shipped, split around an illustrative invented audience detail (the kind of phrase
// lib/messages.lint.ts inventedAudience flags as invented_fact; seen live: "8k followers, mostly
// indie developers and game fans"). Kay's real audience (demo-card.json creator.audience) is
// people with oily, acne-prone skin, so "mostly college students in Toronto" is on none of her pages.
export const OPENER = {
  before: "Hi Maya, the Dew Drops creator launch you ran is the model I'd follow. I make routine-led skincare videos for 40k YouTube subscribers,",
  invented: " mostly college students in Toronto,",
  after: " and I'd like to pitch Glow Recipe a routine series. Could I send you a one-page brief?",
};

// dev/demo/pitch.md, "Numbers we can say": D38, 11 live calls on two test fixtures.
export const MEASURED = {
  openersBefore: "91–114", openersAfter: "49–58",
  passBefore: "0 of 4", passAfter: "4 of 4",
};
