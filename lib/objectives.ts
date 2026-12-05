// Exa `objective` text for each pipeline search: the goal the search serves, which pages should
// rank first, which to exclude, and what to pull (build-with-exa guidance; 05 § Web search).
// Pure string builders, so every call site words its goal the same way.
import type { Person, TargetSpec } from "./types";

const list = (xs: string[], n = 4) => xs.filter(Boolean).slice(0, n).join(", ");
const at = (p: Pick<Person, "org">) => (p.org ? ` (${p.org})` : "");

export function targetsObjective(spec: TargetSpec, goal: string): string {
  const roles = list(spec.roles) || "people who decide on this";
  const orgs = list(spec.exampleOrgs, 6);
  return `Find named people who can say yes to this goal: ${goal}. ` +
    `Rank first: team pages, LinkedIn profiles, interviews or press that name a specific person in one of these roles (${roles})` +
    (orgs ? ` at organisations like ${orgs}` : "") + ". " +
    "Exclude job postings, directories and listicles. Pull each person's full name, role and organisation.";
}

export function orbitObjective(d: Pick<Person, "name" | "org">): string {
  return `Find pages that name people directly connected to ${d.name}${at(d)}: panels or events they spoke at, ` +
    "podcast episodes, campaigns, collaborations, and their team page. " +
    "Rank first pages that list the other people by full name; exclude job postings and generic company pages. " +
    `Pull each person's name, role and how they're connected to ${d.name}.`;
}

export function leadObjective(d: Pick<Person, "name" | "org">, lead: string): string {
  return `${orbitObjective(d)} This search follows up a specific lead: ${lead}.`;
}

export function asideObjective(a: Pick<Person, "name" | "handles">): string {
  const handles = list(a.handles ?? [], 3);
  return `Find pages showing who ${a.name}${handles ? ` (${handles})` : ""} has worked with: collaborations, videos, ` +
    "podcast episodes, co-authored or co-hosted work. Rank first pages that name the other people; " +
    "pull their names and how they're connected.";
}

export function hooksObjective(d: Pick<Person, "name" | "org">): string {
  return `Find recent, specific things ${d.name}${at(d)} said or did: interviews, podcast appearances, posts, ` +
    "launches or campaigns. Rank the newest first; exclude job postings and profile pages; pull what they said or did and when.";
}

export function knowNameObjective(name: string, org: string): string {
  return `Confirm whether ${name} works at ${org}. Rank first a LinkedIn profile or team page that names ${name} ` +
    `with their role at ${org}; pull their title.`;
}
