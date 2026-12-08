// corepack pnpm tsx scripts/pingram-webhook.ts --base https://<app>.up.railway.app [--write-env]
// Registers (or updates) StanLead's Pingram webhook at <base>/api/sms/pingram for SMS_INBOUND,
// SMS_UNSUBSCRIBE and SMS_SUBSCRIBE (D64). Pingram only accepts a public https url. With
// --write-env it stores the signing secret as PINGRAM_WEBHOOK_SECRET in .env.local; it never
// prints the secret or the API key, only whether it was saved.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { Pingram } from "pingram";
import { loadDotEnv } from "./load-env";
import { getEnv, requireEnv } from "../lib/env";

const EVENTS = ["SMS_INBOUND", "SMS_UNSUBSCRIBE", "SMS_SUBSCRIBE"];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  loadDotEnv();
  const base = arg("--base")?.replace(/\/+$/, "");
  if (!base || !/^https:\/\//.test(base)) {
    console.error("Usage: corepack pnpm tsx scripts/pingram-webhook.ts --base https://<public host> [--write-env]");
    process.exit(1);
  }
  const url = `${base}/api/sms/pingram`;
  const env = getEnv();
  const client = new Pingram({ apiKey: requireEnv("PINGRAM_API_KEY"), ...(env.PINGRAM_BASE_URL ? { baseUrl: env.PINGRAM_BASE_URL } : {}) });
  // The SDK's webhook types aren't exported by name; the shapes below follow its docs.
  const hooks = client.webhooks as unknown as {
    listWebhooks(): Promise<unknown>;
    createWebhook(b: { webhook: string; events: string[] }): Promise<unknown>;
    updateWebhook(id: string, b: { webhook: string; events: string[] }): Promise<unknown>;
  };
  const listed = await hooks.listWebhooks();
  const all = (Array.isArray(listed) ? listed : ((listed as { webhooks?: unknown[]; items?: unknown[] }).webhooks ?? (listed as { items?: unknown[] }).items ?? [])) as Record<string, unknown>[];
  const ours = all.find(h => typeof h.webhook === "string" && (h.webhook as string).endsWith("/api/sms/pingram"));
  const res = (ours
    ? await hooks.updateWebhook(String(ours.id), { webhook: url, events: EVENTS })
    : await hooks.createWebhook({ webhook: url, events: EVENTS })) as Record<string, unknown>;
  const secret = [res.secret, res.signingSecret, ours?.secret, ours?.signingSecret].find(s => typeof s === "string" && s) as string | undefined;
  console.log(`${ours ? "updated" : "created"} webhook → ${url} (${EVENTS.join(", ")})`);
  if (!secret) { console.log("No signing secret in the reply: copy it from the Pingram dashboard into PINGRAM_WEBHOOK_SECRET."); return; }
  if (!process.argv.includes("--write-env")) { console.log("Signing secret received; rerun with --write-env to save it to .env.local, or copy it from the dashboard."); return; }
  const path = ".env.local";
  const text = readFileSync(path, "utf8");
  if (/^PINGRAM_WEBHOOK_SECRET=/m.test(text)) writeFileSync(path, text.replace(/^PINGRAM_WEBHOOK_SECRET=.*$/m, `PINGRAM_WEBHOOK_SECRET=${secret}`));
  else appendFileSync(path, `${text.endsWith("\n") ? "" : "\n"}PINGRAM_WEBHOOK_SECRET=${secret}\n`);
  console.log("Saved PINGRAM_WEBHOOK_SECRET to .env.local (set the same value on Railway).");
}

main().catch(err => { console.error(`Pingram webhook setup failed: ${(err as Error).message.replace(/pingram_sk_\S+/g, "pingram_sk_…")}`); process.exit(1); });
