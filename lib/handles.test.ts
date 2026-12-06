import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanText, parseHtml } from "./fetchPage";
import {
  deriveAudience, isPlaceholderName, isStoreOf, looksLikePersonName, nameFromPages, nameFromTitle, storeOwner, verifiedName,
  firstPersonPassages, handleFromUrl, handlesFromUrls, isFirstPerson, isLinkInBio, isStorefront, newsletterIndex, offerKind,
  offersOnPages, parseStorefront, pickBookingUrl, pickStyleSamples, postLinks, productUrlFor, storeSamples, storefrontUrl,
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

describe("writing samples (D38 follow-up)", () => {
  const src = { url: "https://kay.example/about", kind: "page" as const };

  it("the store's bio and product descriptions, from the text fetchPage keeps with keepShort", async () => {
    const p = await parseHtml(STAN_HTML, STORE);
    const text = cleanText(p.bodyText!, [], true);
    expect(storeSamples({ ...p, text }, STORE)).toEqual([
      { url: STORE, kind: "bio", text: "Honest skincare for oily and acne-prone skin, filmed in a tiny Toronto bathroom." },
      { url: STORE, kind: "offer", text: "A 4-week video course: build a routine for oily, acne-prone skin that you can keep." },
      { url: STORE, kind: "offer", text: "30 minutes on Zoom: we go through your shelf and build your routine together." },
    ]);   // no titles, prices, display name, or the template card's stock line
  });

  it("a real store's shape: buttons written twice, a block without a price, Stan's footer", () => {
    const text = [
      "Jo Coach", "Start improving your mobility with me today", "Mobility Plan", "Twelve weeks of joint work you can do from your living room.",
      "$99", "Get My Guide", "Get My Guide", "Book a call with me and we will build your plan together", "Book a call with me and we will build your plan together",
      "Privacy Policy", "EnglishFrançaisEspañol", "Try 14 Days Free",
    ].join("\n");
    const out = storeSamples({ title: "Jo Coach (@jo) | Stan", text, links: ["https://stan.store/jo/p/mobility-plan"] }, "https://stan.store/jo");
    expect(out.map(c => [c.kind, c.text])).toEqual([
      ["bio", "Start improving your mobility with me today"],
      ["offer", "Twelve weeks of joint work you can do from your living room."],
    ]);
  });

  it("first-person passages only: whole sentences, 40-400 characters, no boilerplate, links or other voices", () => {
    const text = [
      "Kay Brooks makes honest skincare reviews for oily skin from Toronto.",              // third person
      "I film every review in my tiny bathroom. Then I tell you what broke me out. Short.",
      "We use cookies to improve your experience on our site, as described in our policy.",
      "© 2026 Kay Brooks. All rights reserved and we mean it, every single one of them.",
      "\"Kay changed my whole routine and I am so grateful for her help,\" says a client.", // a testimonial
      "Follow my journey at https://instagram.com/kaybeauty for daily routines and more.",
      "Home | About | Shop | Contact | My Blog | Our Story",
      "I'm short.",
    ].join("\n");
    expect(firstPersonPassages(text, src).map(c => c.text)).toEqual(["I film every review in my tiny bathroom. Then I tell you what broke me out. Short."]);
    expect(isFirstPerson("The US market is big")).toBe(false);
    expect(isFirstPerson("We ship to the US")).toBe(true);
  });

  it("picks at most 8, first-person first, at most 4 per page, without duplicates", () => {
    const fp = (i: number, url = src.url) => ({ url, kind: "page" as const, text: `I wrote passage number ${i} about my oily skin routine this week.` });
    const bio = { url: STORE, kind: "bio" as const, text: "Honest skincare for oily and acne-prone skin, filmed in Toronto." };
    const { samples, sources } = pickStyleSamples([
      bio, fp(1), fp(2), fp(3), fp(4), fp(5),                                  // the fifth from one page is over the cap
      { ...fp(1), text: "  I wrote passage number 1 about my oily skin routine this week. " },   // a duplicate
      { url: "https://kay.example/b", kind: "page", text: "I wrote passage number 6 about my oily skin routine" },  // inside fp(6)
      fp(6, "https://kay.example/b"), fp(7, "https://kay.example/b"), fp(8, "https://kay.example/c"), fp(9, "https://kay.example/c"),
      { url: src.url, kind: "page", text: "Cookie settings: I accept that my data is used to improve the site." },
      { url: src.url, kind: "page", text: "I model it.", model: true },
    ]);
    expect(samples).toHaveLength(8);
    expect(samples.slice(0, 4)).toEqual([1, 2, 3, 4].map(i => fp(i).text));
    expect(samples).not.toContain(fp(5).text);
    expect(samples.filter(s => s.includes("number 6"))).toHaveLength(1);
    expect(samples).not.toContain(bio.text);                                  // first-person ones filled the 8
    expect(sources[0]).toEqual({ url: src.url, kind: "page" });
    expect(pickStyleSamples([bio]).sources).toEqual([{ url: STORE, kind: "bio" }]);
    expect(pickStyleSamples([])).toEqual({ samples: [], sources: [] });
  });

  it("A's newsletter: the post list from A's own URLs, and only that publication's posts", () => {
    expect(newsletterIndex(["https://instagram.com/kay", "https://kaywrites.substack.com/"])).toBe("https://kaywrites.substack.com/archive");
    expect(newsletterIndex(["https://www.substack.com/home"])).toBeUndefined();
    expect(newsletterIndex(["https://kay.beehiiv.com/p/x"])).toBe("https://kay.beehiiv.com/");
    expect(newsletterIndex(["https://medium.com/@kay?source=x"])).toBe("https://medium.com/@kay");
    expect(newsletterIndex(["https://instagram.com/kay"])).toBeUndefined();
    const index = "https://kaywrites.substack.com/archive";
    expect(postLinks([
      "https://kaywrites.substack.com/about", "https://otherwriter.substack.com/p/their-post",   // a recommended publication
      "https://kaywrites.substack.com/p/my-first-post?utm_source=x", "https://kaywrites.substack.com/p/my-first-post",
      "https://kaywrites.substack.com/p/second", "https://kaywrites.substack.com/p/third",
    ], index)).toEqual(["https://kaywrites.substack.com/p/my-first-post", "https://kaywrites.substack.com/p/second"]);
    expect(postLinks(["https://medium.com/@kay/my-routine-3f9a2b1c4d5e", "https://medium.com/@other/x-3f9a2b1c4d5e", "https://medium.com/@kay/followers"], "https://medium.com/@kay"))
      .toEqual(["https://medium.com/@kay/my-routine-3f9a2b1c4d5e"]);
  });
});

describe("whose store it is (live round 4)", () => {
  const store = "https://stan.store/expansivecoach";
  const o = (name: string, storeName?: string, about = "", otherUrls: string[] = []) => storeOwner({ name, storeName, store, about, otherUrls });

  it("the same name, or A's whole name inside the store's, is A's", () => {
    expect(o("Erin Treloar", "Erin Treloar")).toEqual({ own: true, why: "name" });
    expect(o("Dr. Erin J. Treloar", "Erin Treloar")).toEqual({ own: true, why: "name" });
    expect(o("Erin", "Erin Treloar Coaching")).toEqual({ own: true, why: "name" });
    expect(o("Kay Brooks", "Erin Treloar")).toEqual({ own: false, why: "mismatch" });
    expect(o("Kay Brooks", "Kay")).toEqual({ own: false, why: "mismatch" });
  });

  it("A's about line or other links naming the handle, or the handle spelled from A's name, make it A's", () => {
    expect(o("Kay Brooks", "Expansive", "coach, @expansivecoach on IG")).toEqual({ own: true, why: "handle" });
    expect(o("Kay Brooks", "Expansive", "", ["https://www.instagram.com/expansivecoach/"])).toEqual({ own: true, why: "handle" });
    expect(o("Kay Brooks", "Expansive", "", ["https://linktr.ee/expansivecoach"])).toEqual({ own: false, why: "mismatch" });   // a link-in-bio page proves nothing
    expect(o("Kay Brooks", "Expansive", "my friend expansivecoachx")).toEqual({ own: false, why: "mismatch" });
    expect(storeOwner({ name: "Erin Treloar", storeName: "Expansive", store: "https://stan.store/erin_treloar", otherUrls: [] })).toEqual({ own: true, why: "handle" });
  });

  it("with no name for A, or none on the store, there is nothing to contradict", () => {
    expect(o("You", "Erin Treloar")).toEqual({ own: true, why: "unknown" });
    expect(o("Kay Brooks", undefined)).toEqual({ own: true, why: "unknown" });
  });

  it("isStoreOf matches the store and its products only", () => {
    expect(isStoreOf("https://stan.store/erintreloar/p/x", "@erintreloar")).toBe(true);
    expect(isStoreOf("https://www.instagram.com/erintreloar", "@erintreloar")).toBe(false);
  });
});

describe("deriveAudience (live round 4)", () => {
  it("names the kinds A sells and the topic words in the titles", () => {
    expect(deriveAudience([
      { title: "1:1 Coaching Call (90 mins)", kind: "coaching", price: "$450" },
      { title: "21-Day Nervous System Reset (Self-led)", kind: "digital product" },
    ])).toBe("people who buy coaching and digital products on nervous system reset");
    expect(deriveAudience([{ title: "Free Guide", kind: "freebie" }])).toBe("people who want free resources from them");
    expect(deriveAudience([{ title: "Free Oily Skin Guide", kind: "freebie" }])).toBe("people who want free resources on oily skin");
    expect(deriveAudience([{ title: "Free Oily Skin Guide", kind: "freebie" }, { title: "Book a Call", kind: "coaching" }])).toBe("people who buy coaching on oily skin");
    expect(deriveAudience([])).toBe("");
  });
});

describe("A's name from A's pages (D48)", () => {
  it("reads the display name from Stan, link-in-bio and platform profile titles", () => {
    expect(nameFromTitle("Erin Treloar (@erintreloar) | Stan", "https://stan.store/erintreloar")).toBe("Erin Treloar");
    expect(nameFromTitle("Kay Brooks | Linktree", "https://linktr.ee/kaybeauty")).toBe("Kay Brooks");
    expect(nameFromTitle("Kay Brooks - Beacons", "https://beacons.ai/kaybeauty")).toBe("Kay Brooks");
    // Live, Dec 6: Linktree adds the top links' kinds after the name.
    expect(nameFromTitle("Selena Gomez Songs, Instagram & Twitter Links | Linktree", "https://linktr.ee/selenagomez")).toBe("Selena Gomez");
    expect(nameFromTitle("Kay Brooks (@kaybeauty) • Instagram photos and videos", "https://www.instagram.com/kaybeauty/")).toBe("Kay Brooks");
    expect(nameFromTitle("Kay Brooks (@kaybeauty) Official | TikTok", "https://www.tiktok.com/@kaybeauty")).toBe("Kay Brooks");
    expect(nameFromTitle("Kay Brooks - YouTube", "https://www.youtube.com/@kaybeauty")).toBe("Kay Brooks");
  });

  it("a personal site counts only when the name is in its host; brands, handles and videos never do", () => {
    expect(nameFromTitle("Home | Erin Treloar", "https://erintreloar.com/")).toBe("Erin Treloar");
    expect(nameFromTitle("Jane Doe — Writer", "https://janedoe.net/about")).toBe("Jane Doe");
    expect(nameFromTitle("Paul Graham Essays", "http://paulgraham.com/")).toBe("Paul Graham");
    expect(nameFromTitle("Welcome to Kay Brooks", "https://kaybrooks.com/")).toBe("Kay Brooks");
    expect(nameFromTitle("Morning Light", "https://acme.example/")).toBeUndefined();
    expect(nameFromTitle("Morning Routine - YouTube", "https://www.youtube.com/watch?v=abc")).toBeUndefined();
    expect(nameFromTitle("Glow Skin Co | Linktree", "https://linktr.ee/glowskin")).toBeUndefined();
    expect(nameFromTitle("Kay Beauty | Linktree", "https://linktr.ee/kaybeauty")).toBeUndefined();
    expect(nameFromTitle("Morning Brew | Linktree", "https://linktr.ee/mbdaily")).toBeUndefined();
    expect(nameFromTitle("@kaybeauty | Linktree", "https://linktr.ee/kaybeauty")).toBeUndefined();
    expect(nameFromTitle("", "https://linktr.ee/kaybeauty")).toBeUndefined();
  });

  it("takes the Stan title first, then link-in-bio, platform profiles and own sites", () => {
    expect(nameFromPages([
      { url: "https://janedoe.net/", title: "Jane Doe" },
      { url: "https://linktr.ee/jd", title: "Jane D Doe | Linktree" },
      { url: "https://stan.store/jd", title: "Jane Doe Smith (@jd) | Stan" },
    ])).toBe("Jane Doe Smith");
    expect(nameFromPages([{ url: "https://janedoe.net/", title: "Jane Doe" }, { url: "https://linktr.ee/jd", title: "@jd | Linktree" }])).toBe("Jane Doe");
    expect(nameFromPages([])).toBeUndefined();
  });

  it("the model's name is kept only when it is written on one of A's pages", () => {
    const pages = [{ title: "Welcome", text: "Hi, I'm Kay  Brooks. I review skincare." }];
    expect(verifiedName("Kay Brooks", pages)).toBe("Kay Brooks");
    expect(verifiedName("Kay Brookes", pages)).toBeUndefined();
    expect(verifiedName("You", pages)).toBeUndefined();
    expect(verifiedName(null, pages)).toBeUndefined();
    expect(verifiedName("@kaybeauty", [{ title: "", text: "@kaybeauty" }])).toBeUndefined();
  });

  it("names and placeholders", () => {
    expect(isPlaceholderName("You")).toBe(true);
    expect(isPlaceholderName(" you ")).toBe(true);
    expect(isPlaceholderName(undefined)).toBe(true);
    expect(isPlaceholderName("Kay Brooks")).toBe(false);
    expect(looksLikePersonName("Mary-Kate O'Neil")).toBe(true);
    expect(looksLikePersonName("ERIN TRELOAR")).toBe(false);
    expect(looksLikePersonName("The Skincare Podcast")).toBe(false);
    expect(looksLikePersonName("Erin")).toBe(false);
  });
});
