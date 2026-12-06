"use client";
// The Input screen (06 § Screens → Input, D34): the question flow, one question at a time,
// centred. Under it, a colour block says what Bridge does.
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
        <header className="flow-top">
          <Logo />
          <span className="flex items-center gap-3">
            {mock && <span className="rounded-full border border-ink px-3 py-0.5 text-[12px] font-bold uppercase tracking-[.12em]">Mock data</span>}
            <span className="eyebrow hidden sm:inline">Warm intros</span>
          </span>
        </header>
      } />
      <section aria-label="What Bridge does" className="block-accent">
        <div className="page grid gap-8 py-16 sm:py-24 md:grid-cols-3">
          {[
            ["Who can say yes", "Say a goal. We find the person who decides."],
            ["Who you know", "Tap the people you know near them. Every link has a source."],
            ["What to say", "A warm intro in your voice, and a card your friend can vouch on."],
          ].map(([t, d], i) => (
            <div key={t} className="flex flex-col gap-3">
              <span className="font-serif text-[28px] italic text-white/85">{String(i + 1).padStart(2, "0")}</span>
              <h2 className="font-display text-[40px] leading-[.95] sm:text-[52px]">{t}</h2>
              <p className="max-w-[32ch] text-[17px] text-white/90">{d}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
