"use client";
// Example goals for the input screen: a typing suggestion in the empty goal field (an
// iMessage-style typing bubble, then the example typed out, held, deleted, next) and a row of
// example cards that rotate through the same pool. Bridge finds people for any goal, so the
// examples span work, care, money, media, research and creators, from the person's side.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { gsap, useGSAP, reducedMotion, useTilt, EASE } from "./motion";
import type { SuggestPhase } from "@/lib/client/suggest";

type Cat = "web" | "build" | "invest" | "media" | "research" | "brand" | "job" | "legal";
export type Example = { goal: string; cat: Cat; label: string };

export const EXAMPLES: Example[] = [
  { goal: "Find a small web design agency to rebuild our website", cat: "web", label: "Agencies" },
  { goal: "Hire a contractor to renovate my kitchen", cat: "build", label: "Contractors" },
  { goal: "Meet a seed investor who backs consumer apps", cat: "invest", label: "Investors" },
  { goal: "Get a guest spot on a small-business podcast", cat: "media", label: "Podcasts" },
  { goal: "Find a research mentor in computational biology", cat: "research", label: "Mentors" },
  { goal: "Get my first paid brand deal with an indie skincare brand", cat: "brand", label: "Brand deals" },
  { goal: "Get an intro to a recruiter at a design studio", cat: "job", label: "Job intros" },
  { goal: "Find a lawyer who handles small-business leases", cat: "legal", label: "Lawyers" },
];

// Kept for callers that only need the strings.
export const EXAMPLE_GOALS = EXAMPLES.map(e => e.goal);

const ICON: Record<Cat, ReactNode> = {
  web: <><rect x="3" y="4.5" width="18" height="15" rx="2.5" /><path d="M3 9h18M6.5 6.8h.01M9 6.8h.01" /></>,
  build: <><path d="M4 20h16M6 20V10l6-5 6 5v10" /><path d="M10 20v-5h4v5" /></>,
  invest: <><path d="M4 18l5-5 4 3 7-8" /><path d="M15 8h5v5" /></>,
  media: <><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>,
  research: <><path d="M9 3.5h6M10 3.5v6.2L5 18.5a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2l-5-8.8V3.5" /><path d="M7.5 14h9" /></>,
  brand: <><path d="M12 3.5l2.4 5 5.4.6-4 3.7 1.1 5.4L12 15.5l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z" /></>,
  job: <><rect x="3.5" y="7.5" width="17" height="12" rx="2.5" /><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3.5 13h17" /></>,
  legal: <><path d="M12 4v16M8 20h8M5 7h14" /><path d="M5 7l-2.5 6a2.5 2 0 0 0 5 0zM19 7l-2.5 6a2.5 2 0 0 0 5 0z" /></>,
};

export function CatIcon({ cat, className = "h-5 w-5" }: { cat: Cat; className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICON[cat]}</svg>;
}

// "pause" is a short blank beat before each example types out (the typing dots were removed:
// the user found them forced).
type Phase = SuggestPhase;

// Cycles the examples in the empty goal field. `active` is false once the user focuses or
// types; the last example stays as a ghost so Tab or a click can accept it.
export function useTypingSuggestion(active: boolean) {
  const [i, setI] = useState(0);
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>("pause");
  const goal = EXAMPLES[i % EXAMPLES.length].goal;

  useEffect(() => {
    if (!active) return;
    if (reducedMotion()) { setPhase("hold"); setText(goal); return; }
    let t: ReturnType<typeof setTimeout>;
    if (phase === "pause") t = setTimeout(() => setPhase("typing"), 450);
    else if (phase === "typing") {
      t = text.length < goal.length
        ? setTimeout(() => setText(goal.slice(0, text.length + 1)), 28 + Math.random() * 40)
        : setTimeout(() => setPhase("hold"), 0);
    } else if (phase === "hold") t = setTimeout(() => setPhase("deleting"), 2200);
    else {
      t = text.length
        ? setTimeout(() => setText(text.slice(0, -1)), 14)
        : setTimeout(() => { setI(n => n + 1); setPhase("pause"); }, 250);
    }
    return () => clearTimeout(t);
  }, [active, phase, text, goal]);

  return { phase, text, goal };
}

// Example cards: three at a time, rotating through the pool every few seconds (paused while
// the pointer or focus is on them). Each card lifts and tilts toward the pointer.
export function ExampleCards({ onPick }: { onPick: (goal: string) => void }) {
  const [start, setStart] = useState(0);
  const [paused, setPaused] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const shown = [0, 1, 2].map(k => EXAMPLES[(start + k) % EXAMPLES.length]);

  // Stagger in on load. useGSAP reverts it on unmount and under StrictMode's double run.
  useGSAP(() => {
    if (!list.current || reducedMotion()) return;
    gsap.from(list.current.children, { opacity: 0, y: 16, duration: 0.45, ease: EASE, stagger: 0.08, delay: 0.15, clearProps: "opacity,transform" });
  }, { scope: list });

  // Rotation. The cleanup kills any tween still running and the guard stops a late
  // onComplete from touching state or detached cards.
  useEffect(() => {
    const root = list.current;
    if (!root || paused || reducedMotion()) return;
    const bodies = () => [...root.querySelectorAll<HTMLElement>("[data-example-body]")];
    let raf = 0;
    let dead = false;
    const rotate = () => {
      const cards = bodies();
      if (!cards.length) return;
      gsap.to(cards, {
        opacity: 0, y: -8, duration: 0.2, stagger: 0.03, ease: "power2.in",
        onComplete: () => {
          if (dead) return;
          setStart(s => (s + 3) % EXAMPLES.length);
          raf = requestAnimationFrame(() => {
            if (dead) return;
            gsap.fromTo(cards, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.3, stagger: 0.03, ease: EASE, clearProps: "opacity,transform" });
          });
        },
      });
    };
    const id = setInterval(rotate, 6000);
    return () => {
      dead = true;
      clearInterval(id);
      cancelAnimationFrame(raf);
      const cards = bodies();
      if (cards.length) { gsap.killTweensOf(cards); gsap.set(cards, { clearProps: "opacity,transform" }); }
    };
  }, [paused]);

  return (
    <section aria-label="Example goals" onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)} onBlurCapture={() => setPaused(false)}>
      <h2 className="text-[18px] font-semibold">Try an example<span className="sup-count" aria-hidden>{EXAMPLES.length}</span></h2>
      <ul ref={list} className="mt-3 grid gap-3 sm:grid-cols-3">
        {shown.map((ex, k) => <ExampleCard key={k} ex={ex} onPick={onPick} />)}
      </ul>
    </section>
  );
}

function ExampleCard({ ex, onPick }: { ex: Example; onPick: (goal: string) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useTilt(ref);
  return (
    <li className="flex">
      <button ref={ref} type="button" onClick={() => onPick(ex.goal)} data-example={ex.cat}
        className="card group flex w-full flex-col items-start gap-3 p-4 text-left transition-shadow duration-200 will-change-transform hover:shadow-lift">
        <span data-example-body className="flex w-full flex-col gap-3">
          <span className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">
            <span className="pop flex h-8 w-8 items-center justify-center rounded-full bg-soft text-ink group-hover:bg-accent-soft group-hover:text-accent"><CatIcon cat={ex.cat} className="h-4 w-4" /></span>
            {ex.label}
          </span>
          <span className="min-h-[3.9em] text-[15px] leading-[1.3]">{ex.goal}</span>
          <span aria-hidden className="reveal text-[13px] font-semibold text-accent">Use this goal <span className="nudge">→</span></span>
        </span>
      </button>
    </li>
  );
}

// The examples as the guide's quick replies on the goal step (D36): three choice pills with
// keycap numbers and a "More" pill that deals the next three. Picking one types it in.
export function ExamplePills({ onPick }: { onPick: (goal: string) => void }) {
  const [start, setStart] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const shown = [0, 1, 2].map(k => EXAMPLES[(start + k) % EXAMPLES.length]);

  // Pop in on load and on each deal, 30 ms apart. useGSAP reverts it on a new deal, on unmount
  // and under StrictMode's double run.
  useGSAP(() => {
    if (!list.current || reducedMotion()) return;
    gsap.fromTo(list.current.querySelectorAll("[data-example]"), { opacity: 0, x: 24, scale: 0.85 },
      { opacity: 1, x: 0, scale: 1, duration: 0.32, ease: EASE, stagger: 0.03, delay: 0.1, clearProps: "opacity,transform" });
  }, { scope: list, dependencies: [start], revertOnUpdate: true });

  // Keys 1–3 pick an example while focus isn't in a text field.
  const latest = useRef({ shown, onPick });
  latest.current = { shown, onPick };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.altKey || e.ctrlKey || e.metaKey || el?.closest("input, textarea, [contenteditable]")) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 3) { e.preventDefault(); latest.current.onPick(latest.current.shown[n - 1].goal); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <section aria-label="Example goals" className="flex flex-col gap-2.5">
      <h2 className="px-1 text-[14px] font-extrabold uppercase tracking-[0.06em]">Try an example<span className="sup-count !text-ink" aria-hidden>{EXAMPLES.length}</span></h2>
      <div ref={list} className="flex flex-col items-start gap-2.5">
        {shown.map((ex, i) => (
          <button key={ex.goal} type="button" data-example={ex.cat} onClick={() => onPick(ex.goal)} className="qr group max-w-full !text-[16px] sm:!text-[17px]">
            <span className="k" aria-hidden>{i + 1}</span>
            <CatIcon cat={ex.cat} className="pop h-5 w-5 shrink-0" />
            <span className="min-w-0 text-left">{ex.goal}</span>
          </button>
        ))}
        <button type="button" onClick={() => setStart(s => (s + 3) % EXAMPLES.length)} className="qr qr-plain !min-h-[40px] !text-[15px]">More examples ↻</button>
      </div>
    </section>
  );
}
