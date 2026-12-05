// Scripts run outside Next, so .env.local isn't loaded for them. Env is read lazily
// (lib/env.ts), so loading it at the top of a script's main() is early enough.
import { existsSync } from "node:fs";

export function loadDotEnv() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
}
