"use client";
// The Input screen (dev/docs/06-frontend.md § Screens → Input).
import type { Profile } from "@/lib/types";
import { GoalInput } from "../GoalInput";

export function InputScreen({ onSubmit, initial, mock }: {
  onSubmit: (profile: Profile, goal: string) => void;
  initial?: { profile?: Profile; goal?: string };
  mock: boolean;
}) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center gap-6 px-4 py-8 sm:px-6">
      <header>
        <h1 className="text-4xl font-semibold">Bridge</h1>
        <p className="mt-2 text-lg text-muted">
          Say a goal. Bridge finds the person who can say yes and the people around them. You tap the ones you know.
        </p>
        {mock && <p className="mt-1 font-mono text-sm text-muted">Mock mode: recorded event streams, no keys.</p>}
      </header>
      <GoalInput onSubmit={onSubmit} initial={initial} />
    </main>
  );
}
