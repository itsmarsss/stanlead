// Small helpers shared by the API routes.
import type { z } from "zod";

// Parses a JSON body with a zod schema; a bad body is a 400 naming the fields. An empty body
// is read as {} so routes whose fields are all optional accept a bare POST.
export async function parseBody<S extends z.ZodTypeAny>(req: Request, schema: S): Promise<{ data: z.output<S> } | { res: Response }> {
  let raw: unknown;
  try {
    const text = await req.text();
    raw = text.trim() ? JSON.parse(text) : {};
  } catch {
    return { res: Response.json({ error: "Body must be JSON" }, { status: 400 }) };
  }
  const v = schema.safeParse(raw);
  if (!v.success) {
    return { res: Response.json({ error: "Invalid body", issues: v.error.issues.map(i => ({ path: i.path.join("."), message: i.message })) }, { status: 400 }) };
  }
  return { data: v.data };
}

export const notFound = (what: string) => Response.json({ error: `${what} not found` }, { status: 404 });
