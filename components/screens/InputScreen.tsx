"use client";
// The Input screen (06 § Screens → Input, D36): the whole screen is Bridge's talk scene. The
// guide asks for the goal, the name, a line about you and your links, one at a time.
import type { Profile } from "@/lib/types";
import { GoalInput } from "../GoalInput";
import { Logo } from "../Brand";

export function InputScreen({ onSubmit, initial, mock }: {
  onSubmit: (profile: Profile, goal: string) => void;
  initial?: { profile?: Profile; goal?: string };
  mock: boolean;
}) {
  return (
    <main className="min-h-dvh">
      <h1 className="sr-only">Bridge: find your warm intro</h1>
      <GoalInput onSubmit={onSubmit} initial={initial} top={
        <header className="talk-top">
          <Logo />
          {mock && <span className="rounded-full border-[3px] border-ink bg-cream px-3 py-0.5 text-[13px] font-extrabold">Mock data</span>}
        </header>
      } />
    </main>
  );
}
