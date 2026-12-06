// corepack pnpm tsx scripts/pingram-smoke.ts --to <your number> — sends ONE real text through
// Pingram (D64) with the .env.local key, to check the key, region and notification type. Prints
// the number's last 4 digits and the outcome, never the key.
import { loadDotEnv } from "./load-env";
import { createPingram, normalizePhone } from "../lib/messaging/pingram";
import { getEnv, requireEnv } from "../lib/env";
import { Pingram } from "pingram";

async function main() {
  loadDotEnv();
  const i = process.argv.indexOf("--to");
  const to = i > 0 ? normalizePhone(process.argv[i + 1] ?? "") : undefined;
  if (!to) {
    console.error("Usage: corepack pnpm tsx scripts/pingram-smoke.ts --to +1XXXXXXXXXX");
    process.exit(2);
  }
  const env = getEnv();
  const client = new Pingram({ apiKey: requireEnv("PINGRAM_API_KEY"), ...(env.PINGRAM_BASE_URL ? { baseUrl: env.PINGRAM_BASE_URL } : {}) });
  const t = createPingram({ client, type: env.PINGRAM_SMS_TYPE });
  const t0 = Date.now();
  await t.sendRaw(to, "StanLead test: texting works. Reply with a goal to try it, or STOP to opt out.");
  console.log(`sent to …${to.slice(-4)} (type ${env.PINGRAM_SMS_TYPE}, ${env.PINGRAM_BASE_URL ?? "US region"}) in ${Date.now() - t0} ms`);
}

main().catch((e: unknown) => {
  console.error(`pingram smoke failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
