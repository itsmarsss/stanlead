// How a login code reaches her phone (D65). Pingram SMS (lib/messaging/pingram.ts, `sendSms`) when
// that module is in the build; until then the Text StanLead transport: BlueBubbles iMessage when
// MESSAGING=bluebubbles, else the in-memory /dev/phone sim (only readable with ALLOW_MOCK=1). The
// code itself is never logged.
import { getEnv } from "../env";
import { getTransport } from "../messaging/transport";
import { maskPhone } from "./phone";

export type SmsSender = (to: string, text: string) => Promise<void>;
export type Sent = { via: "pingram" | "bluebubbles" | "sim" | "test" };

let testSender: SmsSender | undefined;
export function setSmsForTests(f: SmsSender | undefined) { testSender = f; }

// The pingram module, if this build has it. A template import makes webpack bundle whatever
// matches (nothing before the pingram-sms branch merges), so a missing file is a catch, not a build error.
async function pingram(): Promise<SmsSender | undefined> {
  const name = "pingram";
  try {
    const mod = (await import(/* webpackInclude: /pingram\.ts$/ */ `../messaging/${name}`)) as { sendSms?: SmsSender };
    return typeof mod.sendSms === "function" ? mod.sendSms : undefined;
  } catch {
    return undefined;
  }
}

export const codeText = (code: string) => `Your StanLead code is ${code}. Reply STOP to opt out.`;

export async function sendCode(phone: string, code: string): Promise<Sent> {
  const text = codeText(code);
  if (testSender) { await testSender(phone, text); return { via: "test" }; }
  const p = await pingram();
  if (p) { await p(phone, text); return { via: "pingram" }; }
  const kind = getEnv().MESSAGING;
  await getTransport().send(phone, text);
  if (kind === "sim") console.info(`[auth] code sent (dev) to ${maskPhone(phone)}: no SMS provider, see /dev/phone`);
  return { via: kind };
}
