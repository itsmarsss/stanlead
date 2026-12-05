// Mutuals screenshot prompt (#30), vision model through llm({ images }). The user pasted a
// screenshot of {D}'s "Followed by…" line or mutual connections list.
import { z } from "zod";

export type MutualsInput = { targetName: string };

export const schema = z.object({
  platform: z.string(),
  people: z.array(z.object({
    name: z.string(),
    handle: z.string().nullish(),
  })).max(100),
});

export type MutualsOut = z.infer<typeof schema>;

export function build(i: MutualsInput): string {
  return `The image is a screenshot the user took of ${i.targetName}'s profile or of the list of
people they and ${i.targetName} have in common ("Followed by …", "N mutual connections", a mutuals list).
List every person shown as a mutual connection / follower in common, exactly as written.
Return JSON {"platform":"instagram|linkedin|x|tiktok|other","people":[{"name","handle"}]}
- "name": the display name as shown; if only a handle is shown, put the handle in both fields.
- "handle": the @handle if one is shown, else null.
- Do not include ${i.targetName}, the user, or anyone only mentioned as "and N others".
- Do not guess names that are cut off or unreadable. Return {"platform":"other","people":[]} if none.`;
}

export const mutualsPrompt = { build, schema };
