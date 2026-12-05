import { describe, expect, it } from "vitest";
import { handleFromUrl, handlesFromUrls, isLinkInBio, pickBookingUrl } from "./handles";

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
