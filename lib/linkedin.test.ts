import { describe, expect, it } from "vitest";
import { knownOrgIn, linkedInEvidenceText, linkedInTitle, parseLinkedInTitle, snippetHeadline, stripOrgNoise } from "./linkedin";
import { verifyQuote } from "./verify";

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

  it("reads '@' like 'at' and cuts the org at a spaced slash (live round 3: Cossette)", () => {
    expect(parseLinkedInTitle("Becca Lucas Lord - Vice President, Managing Director @ Cossette / Executive Leader / Digital Marketing & Transformation | LinkedIn"))
      .toEqual({ name: "Becca Lucas Lord", headline: "Vice President, Managing Director", org: "Cossette" });
    expect(parseLinkedInTitle("Spencer Koroll - Host & Co-Creator @ Indie Innovators | LinkedIn"))
      .toEqual({ name: "Spencer Koroll", headline: "Host & Co-Creator", org: "Indie Innovators" });
    expect(parseLinkedInTitle("Jane Doe - Designer @Acme | LinkedIn")).toEqual({ name: "Jane Doe", headline: "Designer", org: "Acme" });
  });
  it("keeps a place out of the org and returns it as location", () => {
    const u = "https://www.linkedin.com/in/rochelle-jacobs";
    expect(parseLinkedInTitle("Rochelle Jacobs - New York City Metropolitan Area | LinkedIn", u))
      .toEqual({ name: "Rochelle Jacobs", location: "New York City Metropolitan Area" });
    expect(parseLinkedInTitle("Jane Doe - Marketing Manager at Greater Toronto Area | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Marketing Manager", location: "Greater Toronto Area" });
    expect(parseLinkedInTitle("Jane Doe - Toronto, Ontario, Canada | LinkedIn")).toEqual({ name: "Jane Doe", location: "Toronto, Ontario, Canada" });
    expect(parseLinkedInTitle("Jane Doe - Vancouver, BC | LinkedIn")).toEqual({ name: "Jane Doe", location: "Vancouver, BC" });
    expect(parseLinkedInTitle("Jane Doe - United States | LinkedIn")).toEqual({ name: "Jane Doe", location: "United States" });
    expect(parseLinkedInTitle("Jane Doe - Marketing Manager @ Acme - Toronto, ON | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Marketing Manager", org: "Acme", location: "Toronto, ON" });
    // Orgs that merely contain a place stay orgs.
    expect(parseLinkedInTitle("Jane Doe - Government of Ontario | LinkedIn")).toEqual({ name: "Jane Doe", org: "Government of Ontario" });
    expect(parseLinkedInTitle("Jane Doe - Analyst at Bank of Canada | LinkedIn")).toEqual({ name: "Jane Doe", headline: "Analyst", org: "Bank of Canada" });
  });
  it("keeps the 60-character cap, the tagline guard and credential stripping with '@'", () => {
    expect(parseLinkedInTitle("marcello gortana, mba - Founder @ Studio Gortana | LinkedIn"))
      .toEqual({ name: "Marcello Gortana", headline: "Founder", org: "Studio Gortana" });
    expect(parseLinkedInTitle("Jane Doe - Lead @ Building relationships to grow with Vena. | LinkedIn"))
      .toEqual({ name: "Jane Doe", headline: "Lead @ Building relationships to grow with Vena." });
    const long = "The Very Long Name Of An Organisation That Goes On And On Forever";
    expect(parseLinkedInTitle(`Jane Doe - Director @ ${long} | LinkedIn`)?.org).toBeUndefined();
  });
  // Live round 4 (goal c): both at the spec's example orgs, both rejected as target_no_org.
  it("reads 'Role, Org' and a known org leading the role", () => {
    const known = ["Cocokind", "Naturium", "Province Apothecary"];
    expect(parseLinkedInTitle("Maggie Rummel - Director of Brand Marketing, cocokind | LinkedIn"))
      .toEqual({ name: "Maggie Rummel", headline: "Director of Brand Marketing", org: "cocokind" });
    expect(parseLinkedInTitle("Karren Nguyen - Naturium Influencer Marketing Manager", "https://www.linkedin.com/in/karren-nguyen", known))
      .toEqual({ name: "Karren Nguyen", headline: "Influencer Marketing Manager", org: "Naturium" });
    expect(parseLinkedInTitle("Jane Doe - Province Apothecary Brand Manager | LinkedIn", undefined, known)?.org).toBe("Province Apothecary");
    // Without the known org, a leading word is never guessed to be one.
    expect(parseLinkedInTitle("Karren Nguyen - Naturium Influencer Marketing Manager")?.org).toBeUndefined();
    expect(parseLinkedInTitle("Jane Doe - VP Marketing, Acme, Inc. | LinkedIn")?.org).toBe("Acme, Inc.");
    expect(parseLinkedInTitle("Jane Doe - Founder, Acme | Building calm skincare | LinkedIn")?.org).toBe("Acme");
  });
  it("never reads a place, a credential or a job area after the comma as the org", () => {
    expect(parseLinkedInTitle("Jane Doe - Marketing Manager, Toronto, ON | LinkedIn")?.org).toBeUndefined();
    expect(parseLinkedInTitle("Jane Doe - Marketing Manager, Canada | LinkedIn")?.org).toBeUndefined();
    expect(parseLinkedInTitle("Jane Doe - Brand Director, MBA | LinkedIn")?.org).toBeUndefined();
    expect(parseLinkedInTitle("Jane Doe - VP, Product | LinkedIn")?.org).toBeUndefined();
    expect(parseLinkedInTitle("Jane Doe - Senior Manager, Influencer Marketing | LinkedIn")?.org).toBeUndefined();
    expect(parseLinkedInTitle("Jane Doe - Toronto, Ontario, Canada | LinkedIn")).toEqual({ name: "Jane Doe", location: "Toronto, Ontario, Canada" });
  });
  it("keeps a bare-title profile with no org, and finds a known org in its snippet headline", () => {
    expect(parseLinkedInTitle("Benjamin Haibe‐Kains", "https://linkedin.com/in/benhaibekains")).toEqual({ name: "Benjamin Haibe‐Kains" });
    const snippet = "# Benjamin Haibe‐Kains\n\nSenior Scientist at Princess Margaret Cancer Centre, University Health Network\n\nToronto, Ontario, Canada (CA)\n\n## About\n\nPreviously at the Broad Institute.";
    const head = snippetHeadline(snippet);
    expect(head).not.toMatch(/Broad|Haibe/);
    expect(knownOrgIn(head, ["Broad Institute", "Princess Margaret Cancer Centre"])).toBe("Princess Margaret Cancer Centre");
    expect(snippetHeadline("# Maggie Rummel\n\nDirector of Brand Marketing, cocokind | Creative Brand Marketing Expert, ex- E.L.F., CASH APP")).toBe("Director of Brand Marketing, cocokind\nCreative Brand Marketing Expert");
  });
  it("matches a known org as a whole phrase, earliest first, and a one-word org only when capitalised", () => {
    expect(knownOrgIn("Marketing at Tower 28 Beauty and Versed", ["Versed", "Tower 28 Beauty"])).toBe("Tower 28 Beauty");
    expect(knownOrgIn("well-versed in skincare", ["Versed"])).toBeUndefined();
    expect(knownOrgIn("well versed in skincare", ["Versed"])).toBeUndefined();
    expect(knownOrgIn("Partnerships at cocokind", ["cocokind"])).toBe("cocokind");
    expect(knownOrgIn("Partnerships at Tower 28", ["Tower 28 Beauty"])).toBeUndefined();
  });
});

describe("org decoration and Exa's bare-name titles (D61)", () => {
  it("strips emoji and hiring taglines from the org (Tim's runs, Dec 6)", () => {
    const url = "https://www.linkedin.com/in/x";
    expect(parseLinkedInTitle("Roksana Rozek - Datadog 🐶 | LinkedIn", url)).toEqual({ name: "Roksana Rozek", org: "Datadog" });
    expect(parseLinkedInTitle("Roksana Rozek - University Recruiter at Datadog 🐶 | LinkedIn", url)).toEqual({ name: "Roksana Rozek", headline: "University Recruiter", org: "Datadog" });
    for (const t of ["Vlada Smith - Senior Technical Recruiter @ Datadog - We're Hiring! | LinkedIn", "Vlada Smith - Senior Technical Recruiter @ Datadog - We're Hiring | LinkedIn"]) {
      expect(parseLinkedInTitle(t, url)).toEqual({ name: "Vlada Smith", headline: "Senior Technical Recruiter", org: "Datadog" });
    }
    expect(parseLinkedInTitle("Ann Lee - 🚀 Recruiter at HubSpot ✨ | LinkedIn", url)).toEqual({ name: "Ann Lee", headline: "Recruiter", org: "HubSpot" });
    expect(parseLinkedInTitle("Ann Lee - Recruiting @HubSpot (we're hiring!) | LinkedIn", url)?.org).toBe("HubSpot");
  });
  it("only removes decoration, never the org's own words", () => {
    expect(stripOrgNoise("Datadog 🐶")).toBe("Datadog");
    expect(stripOrgNoise("🇨🇦 Shopify")).toBe("Shopify");
    expect(stripOrgNoise("Datadog - We're Hiring!")).toBe("Datadog");
    expect(stripOrgNoise("Datadog | Now hiring")).toBe("Datadog");
    expect(stripOrgNoise("Ernst & Young")).toBe("Ernst & Young");
    expect(stripOrgNoise("Tower 28 Beauty")).toBe("Tower 28 Beauty");
    expect(stripOrgNoise("Smith - Jones Law")).toBe("Smith - Jones Law");
  });
  it("reads a bare-name title with the snippet's headline, and the quote is verbatim from the snippet", () => {
    const snippet = "# Edna Delgado\n\nRecruitment Lead @Shopify 🚀\n\nToronto, Ontario, Canada (CA)\n\n500 connections • 9,892 followers\n\n## About\n\nMaking Commerce Better";
    const t = linkedInTitle("Edna Delgado", snippet);
    expect(t.quote).toBe("Edna Delgado\nRecruitment Lead @Shopify 🚀");
    expect(verifyQuote(t.quote, linkedInEvidenceText("Edna Delgado", snippet)).how).toBe("exact");
    expect(parseLinkedInTitle(t.title, "https://linkedin.com/in/ednadelgado")).toEqual({ name: "Edna Delgado", headline: "Recruitment Lead", org: "Shopify" });
    // A lowercase title and a capitalised heading are the same person.
    expect(linkedInTitle("alison evans adnani", "# Alison Evans Adnani\n\nEarly Talent Leader | Program Management").title).toBe("Alison Evans Adnani - Early Talent Leader | Program Management");
    // The headline's own " - " is a segment break, not the title's separator.
    const clio = linkedInTitle("Lindsey Cavanagh", "# Lindsey Cavanagh\n\n🔎 Recruiting @ Clio - RnD 🚀\n\nHalifax, Nova Scotia, Canada (CA)");
    expect(parseLinkedInTitle(clio.title, "https://linkedin.com/in/lindsey-cavanagh")?.org).toBe("Clio");
  });
  it("leaves every other title as it is", () => {
    const full = "Maya Lee - Creator Partnerships at Glow Recipe | LinkedIn";
    expect(linkedInTitle(full, "# Maya Lee\n\nSomething else")).toEqual({ title: full, quote: full });
    expect(linkedInTitle("Maya Lee", "# Someone Else\n\nRecruiter at Acme").title).toBe("Maya Lee");   // another name
    expect(linkedInTitle("Maya Lee", "# Maya Lee\n\nToronto, Ontario, Canada").title).toBe("Maya Lee");   // a place, not a headline
    expect(linkedInTitle("Maya Lee", "# Maya Lee\n\n500 connections • 1,690 followers").title).toBe("Maya Lee");
    expect(linkedInTitle("Maya Lee", "Recruiter at Acme").title).toBe("Maya Lee");   // no heading
  });
});
