"use client";
// The Input screen (06 § Screens → Input, D34): one question, a step counter and one field. The
// guide asks for the goal, the name, a line about you and your links, one at a time.
import type { Profile } from "@/lib/types";
import { GoalInput } from "../GoalInput";
import { ThemeToggle } from "../ThemeToggle";

export function InputScreen({ onSubmit, initial, mock }: {
  onSubmit: (profile: Profile, goal: string, knows?: string[]) => void;
  initial?: { profile?: Profile; goal?: string };
  mock: boolean;
}) {
  return (
    <main className="min-h-dvh">
      <h1 className="sr-only">StanLead: find your warm intro</h1>
      <GoalInput onSubmit={onSubmit} initial={initial} />
      <div className="mini-corner">
        {mock && <span className="mini-mock">Mock data</span>}
        <ThemeToggle />
      </div>
    </main>
  );
}
