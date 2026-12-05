// Dev-only phone mic check (#9): proves MediaRecorder works on the hosted HTTPS URL.
// Served only when ALLOW_MOCK=1.
import { notFound } from "next/navigation";
import { getEnv } from "@/lib/env";
import { MicCheck } from "@/components/MicCheck";

export const dynamic = "force-dynamic";

export default function MicPage() {
  if (!getEnv().ALLOW_MOCK) notFound();
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-4 px-4 py-8">
      <h1 className="text-2xl font-semibold">Mic check</h1>
      <p className="text-muted">Records 3 seconds and plays it back. Phones only allow the mic on HTTPS (or localhost).</p>
      <MicCheck />
    </main>
  );
}
