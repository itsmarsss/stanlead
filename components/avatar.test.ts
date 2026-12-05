// @vitest-environment jsdom
// Photos on orbit chips and the centre node (#27): rendered in jsdom so a broken image can fire onError.
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import type { Person } from "@/lib/types";
import { Avatar } from "./Avatar";
import { OrbitChip } from "./OrbitChip";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PHOTO = "https://cdn.glowrecipe.example/team/jordan-park.jpg";
const jordan: Person = { id: "jordan", name: "Jordan Park", aliases: [], handles: [], urls: [], photoUrl: PHOTO };
const noop = () => {};

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = undefined; host = undefined; });

function mount(el: ReturnType<typeof h>) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(el));
  return host;
}

describe("Avatar", () => {
  it("renders the photo with no-referrer and lazy loading, over the initials", () => {
    const html = renderToStaticMarkup(h(Avatar, { name: "Jordan Park", photoUrl: PHOTO, className: "h-8 w-8" }));
    expect(html).toContain(`src="${PHOTO}"`);
    expect(html).toContain('referrerPolicy="no-referrer"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain("JP");
  });

  it("falls back to initials when the image fails, in the same fixed-size box", () => {
    const el = mount(h(Avatar, { name: "Jordan Park", photoUrl: PHOTO, className: "h-[120px] w-[120px] rounded-full" }));
    const box = el.querySelector("[data-avatar]")!;
    const before = box.className;
    expect(box.getAttribute("data-avatar")).toBe("photo");
    act(() => { el.querySelector("img")!.dispatchEvent(new Event("error")); });
    expect(el.querySelector("img")).toBeNull();
    expect(box.getAttribute("data-avatar")).toBe("initials");
    expect(box.textContent).toBe("JP");
    // Same element, same classes: the size never depended on the image.
    expect(el.querySelector("[data-avatar]")).toBe(box);
    expect(box.className).toBe(before);
    expect(box.className).toContain("h-[120px] w-[120px]");
  });

  it("tries again when a different photo arrives (e.g. after a merge)", () => {
    const el = mount(h(Avatar, { name: "Jordan Park", photoUrl: PHOTO, className: "h-8 w-8" }));
    act(() => { el.querySelector("img")!.dispatchEvent(new Event("error")); });
    act(() => root!.render(h(Avatar, { name: "Jordan Park", photoUrl: "https://cdn.example/other.jpg", className: "h-8 w-8" })));
    expect(el.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/other.jpg");
  });

  it("no photo: initials only", () => {
    const html = renderToStaticMarkup(h(Avatar, { name: "Jordan Park", className: "h-8 w-8" }));
    expect(html).not.toContain("<img");
    expect(html).toContain("JP");
  });
});

describe("OrbitChip photos", () => {
  it("a chip shows the photo in its 32 px avatar", () => {
    const html = renderToStaticMarkup(h(OrbitChip, { person: jordan, state: "default", ring: "linked", label: "panel", onClick: noop }));
    expect(html).toContain(`src="${PHOTO}"`);
    expect(html).toMatch(/data-avatar="photo"[^>]*class="[^"]*h-8 w-8/);
  });

  it("a known chip keeps its check instead of the face", () => {
    const html = renderToStaticMarkup(h(OrbitChip, { person: jordan, state: "known", closeness: 2, ring: "linked", label: "panel", onClick: noop }));
    expect(html).not.toContain("<img");
    expect(html).toContain("<svg");
  });

  it("a broken chip photo falls back to initials without changing the chip's size", () => {
    const el = mount(h(OrbitChip, { person: jordan, state: "default", ring: "linked", label: "panel", onClick: noop }));
    const chip = el.querySelector("button")!.className;
    act(() => { el.querySelector("img")!.dispatchEvent(new Event("error")); });
    expect(el.querySelector("img")).toBeNull();
    expect(el.querySelector("[data-avatar]")!.textContent).toBe("JP");
    expect(el.querySelector("button")!.className).toBe(chip);
    expect(chip).toContain("h-11");
    expect(chip).toContain("w-[168px]");
  });
});
