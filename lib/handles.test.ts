import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHtml } from "./fetchPage";
import {
  handleFromUrl, handlesFromUrls, isLinkInBio, isStorefront, offerKind, offersOnPages, parseStorefront, pickBookingUrl,
  productUrlFor, storefrontUrl,
} from "./handles";

describe("handleFromUrl", () => {
  it.each([
    ["https://www.instagram.com/kaybeauty/", "@kaybeauty"],
    ["https://www.tiktok.com/@kay.beauty?lang=en", "@kay.beauty"],
    ["https://youtube.com/@KayBeauty/videos", "@kaybeauty"],
    ["https://x.com/kay_b", "@kay_b"],
    ["https://mobile.twitter.com/kay_b?s=20", "@kay_b"],
    ["https://www.threads.net/@kaybeauty", "@kaybeauty"],
    ["https://twitch.tv/kaystreams", "@kaystreams"],
    ["https://github.com/kaybrooks", "@kaybrooks"],
    ["https://kaybrooks.substack.com/p/my-routine", "@kaybrooks"],
    ["https://stan.store/kaybeauty/p/routine-call", "@kaybeauty"],
    ["https://linktr.ee/kaybeauty", "@kaybeauty"],
    ["linktr.ee/kaybeauty/", "@kaybeauty"],
  ])("%s -> %s", (url, h) => {
    expect(handleFromUrl(url)).toBe(h);
  });

  it.each([
    "https://www.instagram.com/p/Cx123/", "https://www.instagram.com/reel/abc", "https://instagram.com/explore/tags/x",
    "https://www.youtube.com/watch?v=abc", "https://www.youtube.com/channel/UC123", "https://www.youtube.com/c/kay",
    "https://www.youtube.com/user/kay", "https://youtube.com/kaybeauty", "https://www.tiktok.com/kaybeauty",
    "https://x.com/home", "https://twitter.com/intent/tweet?text=hi", "https://twitter.com/hashtag/skincare",
    "https://x.com/share", "https://www.substack.com/", "https://www.instagram.com/", "https://example.com/kay",
    "https://www.threads.net/kaybeauty", "not a url at all",
  ])("skips %s", url => {
    expect(handleFromUrl(url)).toBeNull();
  });

  it("dedupes across platforms", () => {
    expect(handlesFromUrls(["https://instagram.com/kaybeauty", "https://www.tiktok.com/@kaybeauty", "https://x.com/kay_b"])).toEqual(["@kaybeauty", "@kay_b"]);
  });
});

describe("link-in-bio and booking", () => {
  it("knows the link-in-bio domains", () => {
    for (const u of ["https://stan.store/k", "https://linktr.ee/k", "https://beacons.ai/k", "https://bio.link/k", "https://lnk.bio/k", "https://solo.to/k", "https://hoo.be/k"]) expect(isLinkInBio(u)).toBe(true);
    expect(isLinkInBio("https://instagram.com/k")).toBe(false);
  });

  it("prefers A's stan.store, then calendly or cal.com", () => {
    expect(pickBookingUrl(["https://calendly.com/kay/15min", "https://stan.store/kaybeauty/p/call?x=1"])).toBe("https://stan.store/kaybeauty");
    expect(pickBookingUrl(["https://instagram.com/kay", "https://cal.com/kay/intro/"])).toBe("https://cal.com/kay/intro");
    expect(pickBookingUrl(["https://instagram.com/kay", "https://calendly.com/"])).toBeUndefined();
  });
});

// A Stan Store page built in the real storefront's shape (D43): cards with no whitespace between
// tags, so fetchPage's text runs them together.
const STAN_HTML = readFileSync(new URL("../eval/fixtures/pages/stan-store.html", import.meta.url), "utf8");
const STORE = "https://stan.store/kaybeauty";

describe("Stan Store offers (D43)", () => {
  it("parses the fixture page as fetchPage reads it: name, two offers, the template card skipped", async () => {
    const page = await parseHtml(STAN_HTML, STORE);
    expect(page.text).toMatch(/Oily Skin Routine Course\s+A 4-week video course[^$]+\$49\$79\s+1:1 Routine Call/);
    expect(parseStorefront(page, STORE)).toEqual({
      name: "Kay Brooks",
      offers: [
        { title: "Oily Skin Routine Course", kind: "course", price: "$49", url: "https://stan.store/kaybeauty/p/oily-skin-routine-course" },
        { title: "1:1 Routine Call", kind: "coaching", price: "$35", url: "https://stan.store/kaybeauty/p/11-routine-call" },
      ],
    });
  });

  it("finds titles by slug: random suffixes, a dropped bracket, a price inside the description, a renamed product skipped", () => {
    const text = "Shop14-Day Glow Challenge (Live!)Daily calls that make $1,000 easy to plan$97$150Starter GuideFree download$0Night Routine PresetsMy presets$19";
    const links = [
      "https://stan.store/Kay/p/14day-glow-challenge-live-fx59873h?lang=en", "https://stan.store/Kay/p/starter-guide",
      "https://stan.store/Kay/p/old-name-for-presets", "https://stan.store/someoneelse/p/night-routine-presets",
    ];
    expect(parseStorefront({ title: "Kay B (@Kay) | Stan", text, links }, "https://stan.store/Kay")).toEqual({
      name: "Kay B",
      offers: [
        { title: "14-Day Glow Challenge (Live!)", kind: "event", price: "$97", url: "https://stan.store/Kay/p/14day-glow-challenge-live-fx59873h" },
        { title: "Starter Guide", kind: "freebie", price: "$0", url: "https://stan.store/Kay/p/starter-guide" },
      ],
    });
  });

  it("finds a card whose slug was renamed by its layout: a line of prices under its title and description", () => {
    const text = "Kay B\nWork With Me\nGlow Plan\nA plan$19\nMonthly Glow Coaching\nWe meet every week on Zoom.\n$500$900\nNew Section\nPresets\n$9\n";
    const links = ["https://stan.store/kay/p/glow-plan", "https://stan.store/kay/p/old-name-x1y2z"];
    expect(parseStorefront({ title: "", text, links }, "https://stan.store/kay").offers).toEqual([
      { title: "Glow Plan", kind: "digital product", price: "$19", url: "https://stan.store/kay/p/glow-plan" },
      { title: "Monthly Glow Coaching", kind: "coaching", price: "$500" },
      { title: "Presets", kind: "digital product", price: "$9" },
    ]);
  });

  it("keeps the first offer of each kind when a store has more than 8", () => {
    const titles = Array.from({ length: 10 }, (_, i) => `Skin Guide Number ${"abcdefghij"[i]}`);
    const text = titles.map(t => `${t}A guide$17`).join("") + "Monthly Coaching CallWe meet$500";
    const links = [...titles, "Monthly Coaching Call"].map(t => `https://stan.store/kay/p/${t.toLowerCase().replace(/ /g, "-")}`);
    const offers = parseStorefront({ title: "", text, links }, STORE.replace("kaybeauty", "kay")).offers;
    expect(offers).toHaveLength(8);
    expect(offers.at(-1)).toMatchObject({ title: "Monthly Coaching Call", kind: "coaching", price: "$500" });
  });

  it("the substring guard drops an offer that isn't on the page, and a price the page doesn't show", () => {
    const texts = ["Oily Skin Routine CourseA 4-week course$49$79"];
    expect(offersOnPages([
      { title: "oily skin  routine course", kind: "course", price: "$59" },
      { title: "Glass Skin Masterclass in Seoul", kind: "event", price: "$299" },
      { title: "Oily Skin Routine Course", kind: "course", price: "$49" },
    ], texts)).toEqual([{ title: "oily skin routine course", kind: "course" }]);
  });

  it("offer kinds from the title, then the description", () => {
    expect(offerKind("3-Week 1:1 Private Coaching")).toBe("coaching");
    expect(offerKind("Sam's Career Coaching Course")).toBe("course");
    expect(offerKind("Inner Circle")).toBe("community");
    expect(offerKind("VIP Membership")).toBe("membership");
    expect(offerKind("Pricing Webinar")).toBe("event");
    expect(offerKind("FREE Oily Skin Starter Guide")).toBe("freebie");
    expect(offerKind("Preset Pack", "Book a call after you buy")).toBe("coaching");
    expect(offerKind("The Midlife Reset Journal")).toBe("digital product");
  });

  it("storefront URLs: the store page, not a product page or the Stan home page", () => {
    expect(isStorefront("https://stan.store/kaybeauty")).toBe(true);
    expect(isStorefront("https://stan.store/kaybeauty/p/routine-call")).toBe(false);
    expect(isStorefront("https://stan.store/?ref=kaybeauty")).toBe(false);
    expect(isStorefront("https://linktr.ee/kaybeauty")).toBe(false);
    expect(storefrontUrl(["https://instagram.com/kay", "https://stan.store/KayBeauty/p/call?x=1"])).toBe(STORE);
    expect(storefrontUrl(["https://instagram.com/kay"])).toBeUndefined();
    expect(productUrlFor("1:1 Routine Call", ["https://stan.store/kaybeauty/p/11-routine-call?lang=en"], STORE)).toBe("https://stan.store/kaybeauty/p/11-routine-call");
    expect(productUrlFor("Something Else", ["https://stan.store/kaybeauty/p/11-routine-call"], STORE)).toBeUndefined();
  });
});
