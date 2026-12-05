import { describe, expect, it } from "vitest";
import { parseLinkedInTitle } from "./linkedin";

describe("parseLinkedInTitle", () => {
  it("parses name - headline - org", () => {
    expect(parseLinkedInTitle("Maya Lee - Creator Partnerships Manager - Glow Recipe | LinkedIn"))
      .toEqual({ name: "Maya Lee", headline: "Creator Partnerships Manager", org: "Glow Recipe" });
  });
  it("parses name – org with an en dash", () => {
    expect(parseLinkedInTitle("Maya Lee – Glow Recipe | LinkedIn")).toEqual({ name: "Maya Lee", org: "Glow Recipe" });
  });
  it("parses name - headline at org", () => {
    expect(parseLinkedInTitle("Maya Lee - Creator Partnerships at Glow Recipe | LinkedIn"))
      .toEqual({ name: "Maya Lee", headline: "Creator Partnerships", org: "Glow Recipe" });
  });
  it("keeps a name with no org when the URL is a profile", () => {
    expect(parseLinkedInTitle("Maya Lee | LinkedIn", "https://www.linkedin.com/in/example-maya")).toEqual({ name: "Maya Lee" });
    expect(parseLinkedInTitle("Maya Lee | LinkedIn")).toBeNull();   // could be a company page
  });
  it("joins a multi-part headline", () => {
    expect(parseLinkedInTitle("Dev Rao - Head of Growth - Creators - Topicals | LinkedIn"))
      .toEqual({ name: "Dev Rao", headline: "Head of Growth - Creators", org: "Topicals" });
  });
  // Titles seen in the first live run (Dec 5): each of these produced a wrong org before.
  it("never takes a job title, a truncation, a Prev. chain or LinkedIn as the org", () => {
    expect(parseLinkedInTitle("Brian Carpenter - Senior Global Brand & Product Marketing ..."))
      .toEqual({ name: "Brian Carpenter", headline: "Senior Global Brand & Product Marketing" });
    expect(parseLinkedInTitle("Lilian Westhafer - Influencer Marketing Coordinator | Prev. poppi | Prev. Glow Recipe"))
      .toEqual({ name: "Lilian Westhafer", headline: "Influencer Marketing Coordinator" });
    expect(parseLinkedInTitle("Olivia Hoffner - Digital & Influencer Marketing Manager at ... - LinkedIn"))
      .toEqual({ name: "Olivia Hoffner", headline: "Digital & Influencer Marketing Manager" });
    expect(parseLinkedInTitle("Lexi Vowels (Underberger) - Influencer Marketing Consultant"))
      .toEqual({ name: "Lexi Vowels (Underberger)", headline: "Influencer Marketing Consultant" });
  });
  it("cuts the org at a Prev. chain and keeps real orgs", () => {
    expect(parseLinkedInTitle("Adriana Autie - Director of Influencer Marketing at Living Proof, Inc. | Prev. Milk Makeup, Glow Recipe"))
      .toEqual({ name: "Adriana Autie", headline: "Director of Influencer Marketing", org: "Living Proof, Inc." });
    expect(parseLinkedInTitle("Rachel Aaker - Influencer & Creator Manager at BYOMA | LinkedIn"))
      .toEqual({ name: "Rachel Aaker", headline: "Influencer & Creator Manager", org: "BYOMA" });
    expect(parseLinkedInTitle("Zhara Mason - cocokind | LinkedIn")).toEqual({ name: "Zhara Mason", org: "cocokind" });
  });
  it("returns null for a company page and a single name", () => {
    expect(parseLinkedInTitle("Glow Recipe | LinkedIn")).toBeNull();
    expect(parseLinkedInTitle("Maya - Glow Recipe | LinkedIn")).toBeNull();
    expect(parseLinkedInTitle("")).toBeNull();
    expect(parseLinkedInTitle("Glow Recipe - Skincare | LinkedIn", "https://www.linkedin.com/company/glow-recipe")).toBeNull();
  });
});
