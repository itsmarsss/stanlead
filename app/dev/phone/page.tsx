// Dev-only fake phone for Text Bridge (#58): text Bridge a goal and get the path back, over the
// sim transport. Served only when ALLOW_MOCK=1.
import { notFound } from "next/navigation";
import { getEnv } from "@/lib/env";
import { Phone } from "./Phone";

export const dynamic = "force-dynamic";

export default function PhonePage() {
  if (!getEnv().ALLOW_MOCK) notFound();
  return <Phone />;
}
