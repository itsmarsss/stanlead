// Text StanLead transports (#58): how texts reach StanLead and how its replies go out. StanLead only
// ever replies to the handle that texted it (AGENTS rule 3: it never messages B or D).
import { getEnv } from "../env";
import { blueBubblesTransport } from "./bluebubbles";
import { pingramTransport } from "./pingram";
import { simTransport } from "./sim";

export type InboundHandler = (from: string, text: string) => Promise<void>;

export interface Transport {
  send(to: string, text: string): Promise<void>;
  onInbound(handler: InboundHandler): void;
}

// MESSAGING=sim (the default) is the /dev/phone fake phone; bluebubbles is real iMessage (#59);
// pingram is real SMS (D64).
export function getTransport(): Transport {
  const kind = getEnv().MESSAGING;
  if (kind === "bluebubbles") return blueBubblesTransport();
  if (kind === "pingram") return pingramTransport();
  return simTransport();
}
