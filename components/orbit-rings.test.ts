import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OrbitRings, ringCap, ringSpots } from "./OrbitRings";
import type { Person, Target } from "@/lib/types";

const person = (id: string, name = id): Person => ({ id, name, aliases: [], handles: [], urls: [] });

describe("OrbitRings", () => {
  it("spaces dots evenly from the top, and caps a ring", () => {
    const [top] = ringSpots(4, 50);
    expect(Math.round(top.y)).toBe(116 - 50);
    expect(ringCap(62)).toBeGreaterThan(8);
  });
  it("linked people on the inner ring, same-company people dashed on the outer, faces only", () => {
    const t: Target = { person: person("john", "John Hu"), fit: 0.9, fitReason: "", sourceUrl: "u", sourceQuote: "q", named: true };
    const people = { john: t.person, ricky: person("ricky", "Ricky Patel"), amy: person("amy", "Amy Li") };
    const html = renderToStaticMarkup(h(OrbitRings, {
      targets: [t], people, knows: { ricky: { personId: "ricky", closeness: 2, at: 1 } }, onPerson: () => {},
      near: { john: [{ personId: "ricky", ring: "org" }, { personId: "amy", ring: "linked" }] },
    }));
    expect(html).toMatch(/orb-dot org on/);          // Ricky: same company, tapped
    expect(html).toMatch(/orb-dot linked /);         // Amy: linked
    expect(html).toContain("Same company as John, not a confirmed link");
    expect(html).not.toContain(">Ricky Patel<span");  // no name label beside the face
  });
});
