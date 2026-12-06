"use client";
// The Input screen (dev/docs/06-frontend.md § Screens → Input): a calm centred hero and the
// goal form, with example goals as a row of equal cards.
import type { Profile } from "@/lib/types";
import { GoalInput } from "../GoalInput";
import { Logo } from "../Brand";

export function InputScreen({ onSubmit, initial, mock }: {
  onSubmit: (profile: Profile, goal: string) => void;
  initial?: { profile?: Profile; goal?: string };
  mock: boolean;
}) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="page flex h-16 items-center justify-between md:h-20">
          <Logo />
          {mock && <span className="rounded-ctl border border-line px-3 py-1 text-[13px] font-medium text-muted">Mock data</span>}
        </div>
      </header>
      <main className="page relative isolate flex flex-col items-center pb-16 pt-10 sm:pt-16">
        {/* Texture only: absolutely placed, so it never moves the form. */}
        <div aria-hidden className="dot-grid pointer-events-none absolute inset-x-0 top-0 -z-10 h-[460px]" />
        <div className="rise max-w-xl text-center">
          <h1 className="text-[28px] font-semibold leading-tight sm:text-[36px]">Find your warm intro</h1>
          <p className="mt-3 text-[17px] text-muted">Say a goal. We find who can say yes, and who you know near them.</p>
        </div>
        <div className="mt-8 w-full max-w-3xl sm:mt-10">
          <GoalInput onSubmit={onSubmit} initial={initial} />
        </div>
      </main>
    </div>
  );
}
