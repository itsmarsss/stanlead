"use client";
// The Input screen (dev/docs/06-frontend.md § Screens → Input).
import type { Profile } from "@/lib/types";
import { GoalInput } from "../GoalInput";
import { Logo } from "../Brand";

const STEPS = ["Say a goal", "Tap who you know", "Send the intro"];

export function InputScreen({ onSubmit, initial, mock }: {
  onSubmit: (profile: Profile, goal: string) => void;
  initial?: { profile?: Profile; goal?: string };
  mock: boolean;
}) {
  return (
    <div className="relative min-h-dvh overflow-hidden">
      {/* Soft colour behind the hero; decorative only. */}
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[920px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(214_31_105/.14),transparent)]" />
      <header className="relative flex items-center justify-between px-4 pt-4 sm:px-8">
        <Logo />
        {mock && <span className="rounded-full bg-ink px-3 py-1 text-[13px] font-semibold text-white">Mock data</span>}
      </header>
      <main className="relative mx-auto flex w-full max-w-2xl flex-col gap-7 px-4 pb-12 pt-10 sm:px-6 sm:pt-16">
        <div className="rise -mx-4 text-center sm:-mx-16">
          <h1 className="font-display text-[44px] font-extrabold leading-[1.02] sm:text-[64px]">
            Find your <span className="text-accent">warm intro</span>.
          </h1>
          <p className="mx-auto mt-4 max-w-md text-[18px] text-muted sm:text-[20px]">
            Say a goal. We find who can say yes, and who you know near them.
          </p>
        </div>
        <GoalInput onSubmit={onSubmit} initial={initial} />
        <ol className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-[15px] font-semibold text-muted" aria-label="How it works">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-2">
              <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full bg-surface text-[13px] text-ink shadow-card ring-1 ring-line">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
