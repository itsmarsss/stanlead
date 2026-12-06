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

  it("target view: the media kit (D45) shows offers, prices, store and proof chips; absent creator renders none", async () => {
    const card = await loadCard();
    expect(card.creator).toBeDefined();
    const html = render(card);
    expect(html).toContain("data-media-kit");
    expect(html).toContain("@kaybeauty");
    expect(html).toContain("Oily Skin Routine Course");
    expect(html).toContain("$49");
    expect(html).toContain(">Course</span>");
    expect(html).toContain('href="https://stan.example/kaybeauty"');
    expect(html).toContain("Maya Lee and Jordan Park: collab (creatorweek.example)");
    expect(html).toContain('href="https://glowrecipe.example/blog/dew-drops-creators" target="_blank" rel="noopener noreferrer"');
    expect(html).not.toContain(">Booking page</a>");   // same as the Book a call button
    const kit = html.slice(html.indexOf("data-media-kit"), html.indexOf("</section>", html.indexOf("data-media-kit")));
    expect(kit).not.toContain("·");

    const { creator: _c, ...bare } = card;
    const none = render(bare);
    expect(none).not.toContain("data-media-kit");
    expect(none).not.toContain("Oily Skin Routine Course");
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
