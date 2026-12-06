"use client";
// The research loading view (06 § Orbit): shown in place of the orbit page until research is
// done, so nobody sees a half-filled graph and list. One animated arch (the StanLead mark: you,
// a friend, the person who can say yes), the step in progress, four steps that tick off with
// what each one found, and the targets' faces as they turn up.
import type { UIState } from "@/app/state";
import type { StepId } from "@/lib/types";
import { firstName } from "@/lib/client/labels";
import { Avatar } from "./Avatar";

type StepState = "done" | "running" | "pending";
const STEPS: { id: StepId; label: string; doing: string }[] = [
  { id: "profile", label: "Reading about you", doing: "Reading your pages" },
  { id: "spec", label: "Working out who can say yes", doing: "Turning your goal into who to look for" },
  { id: "targets", label: "Finding who can say yes", doing: "Searching for the right people" },
  { id: "orbit", label: "Finding people around them", doing: "Checking each link against a public page" },
];

// Each research step's state. A step counts as done once a later one has started, and with
// nothing started yet the first step shows as running, so the loader is never idle.
export function loaderSteps(s: Pick<UIState, "steps">): StepState[] {
  const started = STEPS.map(st => !!s.steps[st.id]);
  const out = STEPS.map((st, i): StepState => {
    const status = s.steps[st.id]?.status;
    if (status === "running") return "running";
    if (status || started.slice(i + 1).some(Boolean)) return "done";
    return "pending";
  });
  if (!out.includes("running")) {
    const next = out.indexOf("pending");
    if (next >= 0) out[next] = "running";
  }
  return out;
}

// What a finished step turned up, in a few words.
function found(id: StepId, s: UIState): string | undefined {
  if (id === "spec" && s.spec?.roles.length) return s.spec.roles.slice(0, 2).join(", ");
  if (id === "targets" && s.targets.length) return `${s.targets.length} found`;
  if (id === "orbit") {
    const n = new Set(Object.values(s.near).flat().map(n => n.personId)).size;
    return n ? `${n} people` : undefined;
  }
  return undefined;
}

export function ResearchLoader({ s }: { s: UIState }) {
  const states = loaderSteps(s);
  const now = STEPS[Math.max(0, states.indexOf("running"))];
  // D58: a thin target gets a top-up ("Looking harder around Maya: nobody so far"), which can
  // stretch the orbit step by up to 20 s; say so, so the wait reads as work, not a stall.
  const harder = now.id === "orbit" ? [...s.feed].reverse().find(l => /^Looking harder around /.test(l.message))?.message : undefined;
  const doing = harder ? harder.replace(/:.*$/, "") : now.doing;
  return (
    <section aria-label="Research in progress" className="rl">
      <svg viewBox="0 0 240 110" className="rl-arch" aria-hidden>
        <path className="rl-track" d="M30 92C50 34 82 18 120 18s70 16 90 74" />
        <path className="rl-run" d="M30 92C50 34 82 18 120 18s70 16 90 74" pathLength={100} />
        <circle className="rl-dot" cx="30" cy="92" r="9" />
        <circle className="rl-dot mid" cx="120" cy="18" r="7" />
        <circle className="rl-dot end" cx="210" cy="92" r="9" />
      </svg>

      <div role="status" aria-live="polite" className="text-center">
        <p key={now.id} className="rise text-[20px] font-semibold">{now.label}…</p>
        <p key={doing} className="rise mt-1 text-[15px] text-muted">{doing}</p>
      </div>

      <ol className="rl-steps">
        {STEPS.map((st, i) => {
          const f = states[i] === "done" ? found(st.id, s) : undefined;
          return (
            <li key={st.id} className={`rl-step ${states[i]}`}>
              <span className="rl-ico" aria-hidden>{states[i] === "done" ? "✓" : ""}</span>
              <span className="shrink-0">{st.label}</span>
              {f && <span className="rise min-w-0 flex-1 truncate text-right text-[13px] font-normal text-muted">{f}</span>}
              <span className="sr-only">{states[i] === "done" ? "done" : states[i] === "running" ? "in progress" : "to do"}</span>
            </li>
          );
        })}
      </ol>

      {s.targets.length > 0 && (
        <div className="rise flex items-center gap-3">
          <div className="flex gap-1.5">
            {s.targets.slice(0, 5).map(t => (
              <Avatar key={t.person.id} name={t.person.name} photoUrl={t.person.photoUrl} className="rl-face h-9 w-9 rounded-full text-[12px] font-semibold" />
            ))}
          </div>
          <span className="text-[14px] text-muted">
            {s.targets.slice(0, 3).map(t => firstName(t.person.name)).join(", ")}{s.targets.length > 3 ? ` and ${s.targets.length - 3} more` : ""}
          </span>
        </div>
      )}
    </section>
  );
}
