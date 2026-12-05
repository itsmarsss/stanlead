// LinkedIn search results (dev/docs/05-pipeline.md § LinkedIn search results, D17).
// Pure: we read the search result's title and snippet only, never a linkedin.com page.

// "Maya Lee - Creator Partnerships Manager - Glow Recipe | LinkedIn"
// "Maya Lee – Glow Recipe | LinkedIn"
// "Maya Lee - Creator Partnerships at Glow Recipe | LinkedIn"
//
// Deviation from the 05 code: a bare "Name | LinkedIn" title can't be told apart from a company
// page ("Glow Recipe | LinkedIn" must be null), so it's accepted only when the optional result
// URL shows a profile (/in/). Any URL that isn't a profile returns null.
export function parseLinkedInTitle(title: string, url?: string): { name: string; headline?: string; org?: string } | null {
  if (url !== undefined && !/linkedin\.com\/in\//i.test(url)) return null;
  const t = title.replace(/\s*\|\s*LinkedIn.*$/i, "").trim();
  const parts = t.split(/\s+[-–—]\s+/);
  const name = parts[0]?.trim() ?? "";
  if (!/^\S+\s+\S+/.test(name) || name.length > 60) return null;      // need at least first + last name
  if (parts.length === 1) return url !== undefined ? { name } : null;
  if (parts.length === 2) {
    const m = parts[1].match(/^(.*)\s+at\s+(.*)$/i);
    return m ? { name, headline: m[1].trim(), org: m[2].trim() } : { name, org: parts[1].trim() };
  }
  return { name, headline: parts.slice(1, -1).join(" - ").trim(), org: parts.at(-1)!.trim() };
}

// The text a LinkedIn mention's quote (its title) is verified against.
export const linkedInEvidenceText = (title: string, snippet: string) => title + "\n" + snippet;
