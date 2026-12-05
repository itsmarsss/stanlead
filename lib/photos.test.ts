import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHtml } from "./fetchPage";
import { attachPhoto, isDecorative, photoFor } from "./photos";
import type { Page, PageImage, Person } from "./types";

// Hand-written team page (#27), not a real one: see the comment at the top of the file.
const FIXTURE = readFileSync(new URL("../eval/fixtures/pages/team-photos.html", import.meta.url), "utf8");
const CDN = "https://cdn.glowrecipe.example/team/";

// name -> the only acceptable photo, or undefined where no photo is the right answer.
const EXPECTED: [string, string | undefined, string][] = [
  ["Jordan Park", `${CDN}jordan-park.jpg`, "alt is the full name"],
  ["Jordan Lee", `${CDN}jordan-lee.jpg`, "alt is a shared first name only; the card heading names them"],
  ["Jordan Parker", `${CDN}jparker.jpg`, "empty alt; name has Jordan Park as a prefix"],
  ["Priya Shah", `${CDN}p-shah.jpg`, "no alt attribute; card heading"],
  ["Riley Chen", `${CDN}riley.jpg`, "no alt; card bio also names someone else"],
  ["Taylor Brooks", `${CDN}taylor-brooks.jpg`, "lazy-loaded: data: placeholder in src, real URL in data-src"],
  ["Maya Lee", `${CDN}maya-lee-portrait.jpg`, "figcaption; also in a group photo, which must not win"],
  ["Chris Tan", `${CDN}chris-tan.jpg`, "alt 'Photo of Chris Tan, Social Lead'"],
  ["Morgan Diaz", undefined, "only named in Riley's bio"],
  ["Lena Ortiz", undefined, "her card's image is 'Our office in Austin'"],
  ["Kai Moreno", undefined, "SVG illustration, not a photo"],
  ["Ben Cho", undefined, "24 px thumbnail icon"],
  ["Ana Diaz", undefined, "aria-hidden image"],
  ["Alex Kim", undefined, "card with no image, next to cards with images"],
  ["Sam Rivera", undefined, "only in a group photo and a two-image gallery"],
  ["Omar Haddad", undefined, "only in a two-image gallery"],
  ["Nina Volkova", undefined, "an image alt names her but the page text never does"],
  ["Dana Wright", undefined, "named on the page; the image naming her is a logo"],
  ["Jordan", undefined, "a first name alone is never enough"],
  ["Maya", undefined, "a first name alone is never enough"],
  ["Lee Jordan", undefined, "reversed name is a different person"],
  ["Glow Recipe", undefined, "the org, alt of the header logo"],
];

async function fixturePage(): Promise<Pick<Page, "text" | "images">> {
  const p = await parseHtml(FIXTURE, "https://glowrecipe.example/about/team");
  return { text: p.text, images: p.images };
}

describe("photos on a hand-written team-page fixture (#27 acceptance: 0 wrong in 20 checks)", () => {
  it(`runs ${EXPECTED.length} checks with 0 wrong attachments`, async () => {
    const page = await fixturePage();
    const results = EXPECTED.map(([name, want, why]) => ({ name, want, got: photoFor(page, name), why }));
    const wrong = results.filter(r => r.got !== undefined && r.got !== r.want);
    const missed = results.filter(r => r.got === undefined && r.want !== undefined);
    expect(results.length).toBeGreaterThanOrEqual(20);
    expect(wrong).toEqual([]);
    expect(missed).toEqual([]);
  });

  it("never gives one image to two people", async () => {
    const page = await fixturePage();
    const srcs = EXPECTED.map(([name]) => photoFor(page, name)).filter(Boolean);
    expect(new Set(srcs).size).toBe(srcs.length);
  });
});

describe("page image extraction", () => {
  it("keeps src (absolute), alt and nearby text; drops hidden, tiny and data: images", async () => {
    const { images = [] } = await parseHtml(FIXTURE, "https://glowrecipe.example/about/team");
    const by = (end: string) => images.find(i => i.src.endsWith(end));
    expect(by("/static/glow-logo.png")?.src).toBe("https://glowrecipe.example/static/glow-logo.png");
    expect(by("jordan-lee.jpg")).toEqual({ src: `${CDN}jordan-lee.jpg`, alt: "Jordan", nearbyText: "Jordan Lee" });
    expect(by("maya-lee-portrait.jpg")?.nearbyText).toBe("Maya Lee, Creator Partnerships Manager");
    expect(by("taylor-brooks.jpg")?.alt).toBe("Taylor Brooks");
    expect(by("cw-1.jpg")?.nearbyText).toBe("");          // the gallery holds two images
    expect(by("ana.jpg")).toBeUndefined();                // aria-hidden
    expect(by("ben-cho-thumb.jpg")).toBeUndefined();      // 24 px
    expect(by("search-icon.png")).toBeUndefined();        // 16 px
    expect(by("p.gif")).toBeUndefined();                  // tracking pixel
    expect(images.some(i => i.src.startsWith("data:"))).toBe(false);
  });

  it("reads at most the first 100 <img>s", async () => {
    const imgs = Array.from({ length: 130 }, (_, i) => `<div><img src="/p/${i}.jpg" alt="Person ${i}"></div>`).join("");
    const { images = [] } = await parseHtml(`<html><body><p>${"Text. ".repeat(80)}</p>${imgs}</body></html>`, "https://x.example/");
    expect(images).toHaveLength(100);
    expect(images[99].src).toBe("https://x.example/p/99.jpg");
  });

  it("a page with no images has none", async () => {
    const p = await parseHtml(`<html><body><p>${"Words. ".repeat(80)}</p></body></html>`, "https://x.example/");
    expect(p.images).toEqual([]);
  });
});

describe("attachment rule", () => {
  const img = (src: string, alt = "", nearbyText = ""): PageImage => ({ src, alt, nearbyText });
  const page = (text: string, images: PageImage[]) => ({ text, images });

  it("needs the page text to name the person in full", () => {
    const images = [img("https://c.example/a.jpg", "Ana Diaz")];
    expect(photoFor(page("Ana Diaz leads content.", images), "Ana Diaz")).toBe("https://c.example/a.jpg");
    expect(photoFor(page("Ana leads content.", images), "Ana Diaz")).toBeUndefined();
    expect(photoFor(page("Ana Diaz leads content.", images), "Ana")).toBeUndefined();
  });

  it("rejects group photos and texts that name someone else too", () => {
    const text = "Ana Diaz and Ben Cho work here.";
    expect(photoFor(page(text, [img("https://c.example/g.jpg", "Ana Diaz with Ben Cho")]), "Ana Diaz")).toBeUndefined();
    expect(photoFor(page(text, [img("https://c.example/g.jpg", "Ben Cho, Ana Diaz")]), "Ana Diaz")).toBeUndefined();
    expect(photoFor(page(text, [img("https://c.example/g.jpg", "", "Ana Diaz & Ben Cho")]), "Ana Diaz")).toBeUndefined();
  });

  it("keeps job titles next to the name", () => {
    const text = "Ana Diaz is our Head of Content.";
    expect(photoFor(page(text, [img("https://c.example/a.jpg", "", "Ana Diaz · Content Strategy Lead")]), "Ana Diaz")).toBe("https://c.example/a.jpg");
  });

  it("card text must point at exactly one image", () => {
    const text = "Ana Diaz leads content.";
    const two = [img("https://c.example/1.jpg", "", "Ana Diaz"), img("https://c.example/2.jpg", "", "Ana Diaz")];
    expect(photoFor(page(text, two), "Ana Diaz")).toBeUndefined();
  });

  it("an alt describing something else beats the card text", () => {
    const text = "Ana Diaz leads content.";
    expect(photoFor(page(text, [img("https://c.example/o.jpg", "Our Austin office", "Ana Diaz")]), "Ana Diaz")).toBeUndefined();
    expect(photoFor(page(text, [img("https://c.example/o.jpg", "Ana", "Ana Diaz")]), "Ana Diaz")).toBe("https://c.example/o.jpg");
  });

  it("matches whole names only, ignoring case and accents", () => {
    const text = "José Núñez and Jordan Parker are on the team.";
    const images = [img("https://c.example/j.jpg", "Jordan Parker"), img("https://c.example/n.jpg", "jose nunez")];
    expect(photoFor(page(text, images), "Jordan Park")).toBeUndefined();
    expect(photoFor(page(text, images), "José Núñez")).toBe("https://c.example/n.jpg");
  });

  it("decorative sources are never photos", () => {
    expect(isDecorative("https://c.example/brand/logo-dark.png")).toBe(true);
    expect(isDecorative("https://c.example/team/face.svg")).toBe(true);
    expect(isDecorative("not a url")).toBe(true);
    expect(isDecorative("https://c.example/team/ana-diaz.jpg")).toBe(false);
  });

  it("attachPhoto keeps an existing photo and ignores pages without one", () => {
    const p: Person = { id: "ana", name: "Ana Diaz", aliases: [], handles: [], urls: [] };
    attachPhoto(p, page("Ana Diaz leads content.", []), "Ana Diaz");
    expect(p.photoUrl).toBeUndefined();
    attachPhoto(p, page("Ana Diaz leads content.", [img("https://c.example/1.jpg", "Ana Diaz")]), "Ana Diaz");
    expect(p.photoUrl).toBe("https://c.example/1.jpg");
    attachPhoto(p, page("Ana Diaz leads content.", [img("https://c.example/2.jpg", "Ana Diaz")]), "Ana Diaz");
    expect(p.photoUrl).toBe("https://c.example/1.jpg");
    attachPhoto(undefined, page("Ana Diaz.", []), "Ana Diaz");
  });
});
