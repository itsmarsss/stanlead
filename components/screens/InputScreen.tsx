"use client";
// The Input screen (06 § Screens → Input, D34): one question, a step counter and one field. The
// guide asks for the goal, the name, a line about you and your links, one at a time.
import type { Profile } from "@/lib/types";
import { AppNav } from "../Brand";
import { GoalInput } from "../GoalInput";
import { MOCK_INPUTS } from "@/lib/client/mock-inputs";
import { ThemeToggle } from "../ThemeToggle";

export function InputScreen({ onSubmit, initial, mock, onMock }: {
  onSubmit: (profile: Profile, goal: string, knows?: string[]) => void;
  initial?: { profile?: Profile; goal?: string };
  mock: boolean;
  onMock?: (on: boolean) => void;                    // the Mock data switch; off by default
}) {
  return (
    <main className="min-h-dvh">
      <h1 className="sr-only">StanLead: find your warm intro</h1>
      <GoalInput onSubmit={onSubmit} initial={initial} />
      <div className="mini-corner mini-corner-start"><AppNav /></div>
      {/* Mock data on: every field takes the recorded run's own inputs, ready to submit. */}
      <GoalInput onSubmit={onSubmit} initial={initial} fill={mock ? MOCK_INPUTS : undefined} />
      <div className="mini-corner">
        {onMock
          ? <button type="button" role="switch" aria-checked={mock} onClick={() => onMock(!mock)} className={`mini-mock-toggle ${mock ? "on" : ""}`}>
              <span aria-hidden className="mini-mock-dot" />Mock data
            </button>
          : mock && <span className="mini-mock">Mock data</span>}
        <ThemeToggle />
      </div>
    </main>
  );
}
