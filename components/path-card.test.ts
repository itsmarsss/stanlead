// Component tests for the Path Card pages (#22): rendered to static HTML, no DOM.
import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadCard } from "@/lib/mock/fixtures";
import type { PublicCard } from "@/lib/types";
import { PathCardView } from "./PathCardView";
import { pickMime } from "./VouchRecorder";

const TO_B = "Hey Jordan, could you introduce me to Maya?";
const render = (card: PublicCard, token?: string) => renderToStaticMarkup(h(PathCardView, { initial: card, token }));

describe("PathCardView", () => {
  it("target view: the ladder, the ask, the chain with receipts, the voice, the opener, talking points and Book a call", async () => {
    const card = { ...(await loadCard()), vouch: { level: "intro" as const, hasAudio: true, at: Date.UTC(2026, 11, 5, 15) } };
    const html = render(card);
    expect(html).toContain('aria-label="Path Card progress"');
    expect(html).toContain("Kay Brooks would like to talk with you");
    expect(html).toContain("How you&#x27;re connected");
    expect(html).toContain("creatorweek.example · collab");
    expect(html).toContain("Jordan&#x27;s voice");
    expect(html).toContain(`/api/cards/demo/audio`);
    expect(html).toContain("Jordan Park vouched for Kay on");
    expect(html).toContain("Things to talk about");
    expect(html).toContain('href="https://stan.example/kaybeauty/call"');
    expect(html).toContain("Book a call with Kay");
    expect(html).not.toContain("Intro</span>");
  });

  it("target view: what A sells (up to 3 offers with prices) and who it's for, from the card's creator", async () => {
    const card = await loadCard();
    const html = render(card);
    expect(html).toContain("What Kay sells");
    expect(html).toContain("Oily Skin Routine Course");
    expect(html).toContain("$49");
    expect(html).toContain("Who it&#x27;s for: people with oily, acne-prone skin");
    const many = [1, 2, 3, 4].map(i => ({ title: `Offer ${i}`, kind: "course" as const }));
    const capped = render({ ...card, creator: { ...card.creator!, offers: many } });
    expect(capped).toContain("Offer 3");
    expect(capped).not.toContain("Offer 4");
    const { creator: _c, ...bare } = card;
    expect(render(bare)).not.toContain("sells");
  });

  it("booking: a stan.store link reads 'Book on Kay's Stan page'; accepted never claims a booking", async () => {
    const card = await loadCard();
    const stan = { ...card, a: { ...card.a, bookingUrl: "https://stan.store/kaybeauty" } };
    expect(render(stan)).toContain("Book on Kay&#x27;s Stan page");
    const html = render({ ...stan, rung: "accepted", acceptedAt: 1 });
    expect(html).toContain("Opened ✓ · Open Kay&#x27;s page again");
    expect(html).not.toContain("Booked");
  });

  it("target view never shows toB, even if a card carried it without the bridge flag", async () => {
    const card = { ...(await loadCard()), toB: TO_B, bridge: false };
    const html = render(card, "secret-token");
    expect(html).not.toContain(TO_B);
    expect(html).not.toContain("secret-token");
    expect(html).not.toContain("Mention me");
  });

  it("without a booking URL, says A will reach out once accepted", async () => {
    const { bookingUrl: _b, ...a } = (await loadCard()).a;
    const html = render({ ...(await loadCard()), a, rung: "accepted", acceptedAt: 1 });
    expect(html).toContain("Kay will reach out. Reply to Jordan&#x27;s message to say yes.");
  });

  it("bridge view: the ask, the path and the four levels; no audio player before a vouch", async () => {
    const { vouch: _v, ...card } = await loadCard();
    const html = render({ ...card, rung: "confirmed", bridge: true, toB: TO_B }, "tok");
    expect(html).toContain("Kay Brooks is asking you for an intro to");
    expect(html).toContain("Maya Lee");
    expect(html).toContain(TO_B.replace(/'/g, "&#x27;"));
    for (const l of ["Intro", "Mention me", "Advice only", "Not now"]) expect(html).toContain(`>${l}</span>`);
    expect(html).toContain(">You</p>");                 // the bridge reads themselves as "You"
    expect(html).not.toContain("/audio");
  });

  it("bridge view after a vouch: the share step with the target link, never the token", async () => {
    const card = { ...(await loadCard()), bridge: true, toB: TO_B };
    const html = render(card, "tok123");
    expect(html).toContain("Now send Maya this link");
    expect(html).toContain('value="/c/demo"');
    expect(html).not.toContain("tok123");
  });
});

describe("pickMime", () => {
  it("prefers webm/opus, then mp4 (iOS), then ogg", () => {
    expect(pickMime(() => true)).toBe("audio/webm;codecs=opus");
    expect(pickMime(t => t === "audio/mp4" || t === "audio/ogg")).toBe("audio/mp4");
    expect(pickMime(t => t === "audio/ogg")).toBe("audio/ogg");
    expect(pickMime(() => false)).toBeUndefined();
    expect(pickMime(() => { throw new Error("old Safari"); })).toBeUndefined();
  });
});
