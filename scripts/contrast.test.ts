// The palette (dev/brand/palette.md) meets WCAG AA in both themes, and app/globals.css uses it.
import { describe, expect, it } from "vitest";
import { check, load, parseColor, ratio } from "./contrast";

describe("palette contrast", () => {
  const { palette, css } = load();

  it("reads both themes from palette.md", () => {
    expect(palette.light["--accent"]).toBe("#594DE5");
    expect(Object.keys(palette.dark).length).toBeGreaterThanOrEqual(16);
  });

  it("computes WCAG ratios", () => {
    expect(ratio(parseColor("#000000"), parseColor("#FFFFFF"))).toBeCloseTo(21, 5);
  });

  it("passes AA for every text/background pair", () => {
    expect(check(palette).filter(r => !r.ok)).toEqual([]);
  });

  it("globals.css defines the same values", () => {
    for (const theme of ["light", "dark"] as const)
      for (const [n, v] of Object.entries(palette[theme])) expect(`${theme} ${n} ${css[theme][n]}`).toBe(`${theme} ${n} ${v}`);
  });
});
