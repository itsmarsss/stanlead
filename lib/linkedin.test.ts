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

describe("parseLinkedInTitle cleans names (live run, Dec 5)", () => {
  const li = "https://www.linkedin.com/in/x";
  it.each([
    ["marcello gortana, mba - Partner - Acme | LinkedIn", "Marcello Gortana"],
    ["Greg Allen, ICD.D - Board Director - Acme | LinkedIn", "Greg Allen"],
    ["Douglas Lui, CPA, CA - Controller - Acme | LinkedIn", "Douglas Lui"],
    ["walter wardrop, p.eng, fec - Principal - Acme | LinkedIn", "Walter Wardrop"],
    ["Ana Ruiz, PhD - Research Lead - Acme | LinkedIn", "Ana Ruiz"],
    ["Sam Ode, PEng, PMP - Engineer - Acme | LinkedIn", "Sam Ode"],
    ["Lee Park MBA - Partner - Acme | LinkedIn", "Lee Park"],
  ])("%s → %s", (title, name) => {
    expect(parseLinkedInTitle(title, li)?.name).toBe(name);
  });
  it("keeps generational suffixes and the source casing of mixed-case names", () => {
    expect(parseLinkedInTitle("John Smith, Jr., MBA - Partner - Acme | LinkedIn", li)?.name).toBe("John Smith, Jr.");
    expect(parseLinkedInTitle("Henry Ford III - Chair - Acme | LinkedIn", li)?.name).toBe("Henry Ford III");
    expect(parseLinkedInTitle("Mary McAdams - Chair - Acme | LinkedIn", li)?.name).toBe("Mary McAdams");
  });
  it("title-cases hyphens and apostrophes in all-lowercase names", () => {
    expect(parseLinkedInTitle("anne-marie o'neil - Partner - Acme | LinkedIn", li)?.name).toBe("Anne-Marie O'Neil");
  });
  it("a name that is only one word after cleaning is still rejected", () => {
    expect(parseLinkedInTitle("Marcello, MBA - Partner - Acme | LinkedIn", li)).toBeNull();
  });
});

describe("parseLinkedInTitle caps the org (live run, Dec 6)", () => {
  const long = "University of Toronto (Donnelly Centre for Cellular and Biomedical Research; Department of Molecular Genetics)";
  it("keeps an over-long org out of org and in the headline", () => {
    expect(parseLinkedInTitle(`John Morris - Professor - ${long} | LinkedIn`))
      .toEqual({ name: "John Morris", headline: `Professor - ${long}` });
    expect(parseLinkedInTitle(`John Morris - Professor at ${long} | LinkedIn`))
      .toEqual({ name: "John Morris", headline: `Professor at ${long}` });
    expect(parseLinkedInTitle(`John Morris - ${long} | LinkedIn`))
      .toEqual({ name: "John Morris", headline: long });
  });
  it("still returns an org of normal length", () => {
    expect(parseLinkedInTitle("John Morris - Professor at University of Toronto | LinkedIn"))
      .toEqual({ name: "John Morris", headline: "Professor", org: "University of Toronto" });
  });
});

describe("parseLinkedInTitle rejects taglines as the org (live run, Dec 6)", () => {
  it("keeps a sentence after 'at' in the headline", () => {
    expect(parseLinkedInTitle("Jane Doe - Account Executive at Building relationships to grow with Vena. | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Account Executive at Building relationships to grow with Vena." });
    expect(parseLinkedInTitle("Jane Doe - Partner at Helping founders raise their first round | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Partner at Helping founders raise their first round" });
    expect(parseLinkedInTitle("Jane Doe - Advisor at the place where good ideas grow up fast | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Advisor at the place where good ideas grow up fast" });
    expect(parseLinkedInTitle("Jane Doe - Builder at Let's go! | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Builder at Let's go!" });
  });
  it("never makes a bare sentence the org", () => {
    expect(parseLinkedInTitle("Jane Doe - Building relationships to grow with Vena. | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Building relationships to grow with Vena." });
  });
  it("takes the first segment when a tagline follows the org", () => {
    expect(parseLinkedInTitle("Jane Doe - Account Executive at Acme | Building the future | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Account Executive", org: "Acme" });
    expect(parseLinkedInTitle("Jane Doe - Acme | Building the future | LinkedIn")).toEqual({ name: "Jane Doe", org: "Acme" });
    expect(parseLinkedInTitle("Jane Doe - Account Executive at Acme – Building the future | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Account Executive", org: "Acme" });
    expect(parseLinkedInTitle("Jane Doe - Account Executive - Acme – Making payroll simple. | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Account Executive", org: "Acme" });
  });
  it("still accepts real orgs, including ones ending in an abbreviation", () => {
    expect(parseLinkedInTitle("Jane Doe - Director at Living Proof, Inc. | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Director", org: "Living Proof, Inc." });
    expect(parseLinkedInTitle("Jane Doe - Analyst at Goldman Sachs & Co. | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Analyst", org: "Goldman Sachs & Co." });
    expect(parseLinkedInTitle("Jane Doe - Engineer at Boeing Commercial Airplanes | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Engineer", org: "Boeing Commercial Airplanes" });
    expect(parseLinkedInTitle("Jane Doe - Student at University of California, Los Angeles | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Student", org: "University of California, Los Angeles" });
    expect(parseLinkedInTitle("Jane Doe - Acme | Prev. Globex | LinkedIn")).toEqual({ name: "Jane Doe", headline: "Acme" });
  });
});
