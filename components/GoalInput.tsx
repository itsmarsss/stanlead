"use client";
// The input screen's form (06 § Screens → Input, D34) as a question flow: the goal, then the
// name, a line about you and your links, one big question at a time. Earlier answers stay as
// quiet lines above the question; clicking one goes back to edit it, and nothing typed is lost
// going back and forth. The goal keeps its typing suggestion, autocomplete and character limit.
// The profile is remembered in localStorage (every access wrapped: it throws in some private
// modes); a returning user can submit straight from the goal step.
import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import type { Profile } from "@/lib/types";
import { VoiceButton } from "./VoiceButton";
import { ExamplePills, useTypingSuggestion } from "./Examples";
import { reducedMotion } from "./motion";
import { useCharLimit } from "./CharLimit";
import { goalGhost, suggestGoal } from "@/lib/client/suggest";
import { LIMITS } from "@/lib/client/limit";
import { dialogueReducer, firstInvalid, INPUT_STEPS, linkList, restAnswered, startDialogue, transcript } from "@/lib/client/dialogue";
import { DialogueNav, QuestionScene, QuickReplies, Transcript, useDialogueKeys } from "./Dialogue";

export { EXAMPLE_GOALS } from "./Examples";

const PROFILE_KEY = "bridge.profile";

export function loadProfile(): Profile | null {
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<Profile>;
    return typeof p.name === "string" ? { name: p.name, about: p.about ?? "", links: Array.isArray(p.links) ? p.links.filter(l => typeof l === "string") : [] } : null;
  } catch { return null; }
}

export function saveProfile(p: Profile) {
  try { window.localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch {}
}

const reduce = dialogueReducer(INPUT_STEPS);

// Each step's question, and the short label for the earlier-answer lines and the progress bar.
const COPY: Record<string, { line: string; short: string; hint: string }> = {
  goal: { line: "**Who** do you want to reach, and what for?", short: "Your goal",
    hint: "A business, an organisation or a person. Say it or type it." },
  name: { line: "What's your **name?**", short: "Your name", hint: "It signs your messages." },
  about: { line: "You, in **one line.**", short: "About you", hint: "Optional. It helps us write like you." },
  links: { line: "Any **links** we should read?", short: "Your links",
    hint: "Optional, one per line. So we can write in your voice and spot people you've worked with." },
};

export function GoalInput({ onSubmit, initial, busy, top }: {
  onSubmit: (profile: Profile, goal: string) => void;
  initial?: { profile?: Profile; goal?: string };
  busy?: boolean;
  top?: ReactNode;                                   // the top bar (logo, mock badge)
}) {
  const [s, dispatch] = useReducer(reduce, undefined, () => startDialogue(INPUT_STEPS, {
    goal: initial?.goal ?? "",
    name: initial?.profile?.name ?? "", about: initial?.profile?.about ?? "", links: (initial?.profile?.links ?? []).join("\n"),
  }));
  const step = INPUT_STEPS[s.index];
  const goal = s.values.goal, name = s.values.name, about = s.values.about, links = s.values.links;
  const set = (id: string) => (value: string) => dispatch({ type: "set", id, value });
  const setGoal = set("goal");

  const [voice, setVoice] = useState(false);
  const [focused, setFocused] = useState(false);
  const [listening, setListening] = useState(false);
  const typer = useRef<ReturnType<typeof setInterval> | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const stage = useRef<HTMLFormElement>(null);
  const moved = useRef(false);

  // The suggestion runs only while the goal field is empty, unfocused and the mic is idle.
  const sugActive = step.id === "goal" && !goal && !focused && !listening;
  const sug = useTypingSuggestion(sugActive);
  const { ghost, caret } = goalGhost({ goal, focused, active: sugActive, phase: sug.phase, text: sug.text, example: sug.goal });

  const stopTyping = () => { if (typer.current) { clearInterval(typer.current); typer.current = null; } };
  useEffect(() => stopTyping, []);

  // Fills the goal as if typed (an example card was picked). Any keypress stops it.
  const typeGoal = (g: string) => {
    stopTyping();
    if (step.id !== "goal") dispatch({ type: "jump", index: 0 });
    if (reducedMotion()) { setGoal(g); field.current?.focus(); return; }
    let n = 0;
    setGoal("");
    typer.current = setInterval(() => {
      n = Math.min(g.length, n + 2);
      setGoal(g.slice(0, n));
      if (n >= g.length) { stopTyping(); field.current?.focus(); }
    }, 16);
  };
  const accept = () => { if (!goal && sug.goal) { setGoal(sug.goal); return true; } return false; };

  // Inline autocomplete once the user is writing: grey text after the caret that Tab or →
  // takes, Esc dismisses (until the text changes), and more typing narrows.
  const [atEnd, setAtEnd] = useState(true);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const completion = step.id === "goal" && focused && goal && atEnd && dismissed !== goal && !typer.current ? suggestGoal(goal, LIMITS.goal) : "";
  const trackCaret = (el: HTMLTextAreaElement) => setAtEnd(el.selectionStart === el.selectionEnd && el.selectionEnd === el.value.length);
  const takeCompletion = () => {
    const next = goal + completion;
    setGoal(next);
    requestAnimationFrame(() => field.current?.setSelectionRange(next.length, next.length));
  };

  const goalLimit = useCharLimit(LIMITS.goal, goal, v => { stopTyping(); setGoal(v); });
  const nameLimit = useCharLimit(LIMITS.name, name, set("name"));
  const aboutLimit = useCharLimit(LIMITS.about, about, set("about"));

  // The remembered profile fills in once on mount and counts as answered; a ?demo= prefill
  // (initial) wins over it.
  useEffect(() => {
    if (initial?.profile) return;
    const p = loadProfile();
    if (!p) return;
    dispatch({ type: "fill", values: { name: p.name, about: p.about ?? "", links: p.links.join("\n") }, commit: true });
  }, [initial?.profile]);

  useEffect(() => {
    if (initial?.goal) dispatch({ type: "fill", values: { goal: initial.goal } });
    if (initial?.profile) {
      dispatch({ type: "fill", values: { name: initial.profile.name, about: initial.profile.about ?? "", links: initial.profile.links.join("\n") }, commit: true });
    }
  }, [initial?.goal, initial?.profile]);

  // Focus follows the question: the new step's field, once the user has moved at least once.
  useEffect(() => {
    stopTyping();
    if (!moved.current) return;
    requestAnimationFrame(() => stage.current?.querySelector<HTMLElement>("[data-answer]")?.focus());
  }, [s.index]);
  const move = (a: Parameters<typeof dispatch>[0]) => { moved.current = true; dispatch(a); };

  const submit = () => {
    const bad = firstInvalid(INPUT_STEPS, s.values);
    if (bad >= 0) {
      if (bad !== s.index) move({ type: "jump", index: Math.min(bad, s.furthest) });
      // Validate there, which shows the error on that step.
      requestAnimationFrame(() => dispatch({ type: "next" }));
      return;
    }
    const profile: Profile = { name: name.trim().slice(0, LIMITS.name), about: about.trim() || undefined, links: linkList(links) };
    saveProfile(profile);
    onSubmit(profile, goal.trim());
  };

  // The primary action submits on the last step, or as soon as every later step is answered.
  const last = s.index === INPUT_STEPS.length - 1;
  const canSubmit = last || restAnswered(INPUT_STEPS, s);
  const primary = () => (canSubmit ? submit() : move({ type: "next" }));
  const back = () => move({ type: "back" });
  useDialogueKeys(back, () => { if (!canSubmit) move({ type: "next" }); });

  // Enter = next (or submit); Shift+Enter = a new line in the goal and links.
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); primary(); }
  };

  const items = transcript(INPUT_STEPS, s).map(t => ({
    key: t.id, question: COPY[t.id].short, answer: t.id === "links" ? linkList(s.values[t.id]).join(", ") : s.values[t.id].trim(),
    onJump: () => move({ type: "jump", index: t.index }),
  }));
  // Answers further on stay visible (and clickable) while you're back editing.
  const ahead = INPUT_STEPS.map((st, i) => ({ st, i })).filter(({ st, i }) => i > s.index && i <= s.furthest && s.committed[st.id] !== undefined)
    .map(({ st, i }) => ({ key: st.id, question: COPY[st.id].short, answer: st.id === "links" ? linkList(s.values[st.id]).join(", ") : s.values[st.id].trim(),
      onJump: () => move({ type: "jump", index: i }), ahead: true }));
  const stepKey = `${step.id}:${s.index}`;
  const lineId = `guide-${step.id}`;

  // A hint shows by tinting the field and colouring its text, never in a box of its own.
  const hinting = focused && (ghost || completion);
  const area = (limit: { areaClass: string }, extra = "") => `flow-field ${limit.areaClass || extra}`;

  return (
    <form ref={stage} onSubmit={e => { e.preventDefault(); primary(); }} noValidate>
      <QuestionScene question={COPY[step.id].line} eyebrow={COPY[step.id].short} number={s.index + 1} hint={COPY[step.id].hint}
        stepKey={stepKey} dir={s.dir} lineId={lineId} top={top}
        progress={{ index: s.index, total: INPUT_STEPS.length, furthest: s.furthest, labels: INPUT_STEPS.map(st => COPY[st.id].short), onJump: i => move({ type: "jump", index: i }) }}
        transcript={<Transcript items={items} />}
        footer={
          <div className="flex flex-col gap-5">
            {s.error && <p role="alert" className="text-[16px] font-semibold text-warn">{s.error}</p>}
            <DialogueNav canBack={s.index > 0} onBack={back} onPrimary={primary} busy={busy}
              primary={canSubmit ? "Find who can say yes" : "OK"}
              secondary={canSubmit && !last ? <button type="button" onClick={() => move({ type: "next" })} className="btn btn-ghost btn-sm">Next question</button> : undefined} />
            <Transcript items={ahead} label="Answers further on" />
          </div>
        }>
        {step.id === "goal" && (
          <div className={`${area(goalLimit, hinting ? "bg-accent-soft/70" : "")} flex items-start gap-3 sm:gap-4`}>
            <VoiceButton
              size="lg"
              label="Hold to say your goal"
              onAvailable={setVoice}
              onInterim={t => { stopTyping(); setListening(true); setGoal(t.slice(0, LIMITS.goal)); }}
              onFinal={t => { setListening(false); if (t) setGoal(t.slice(0, LIMITS.goal)); }}
            />
            <label className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="sr-only">{voice ? "Hold the mic, or type your goal" : "Your goal"}</span>
                <span aria-hidden className="eyebrow">{voice ? "Hold the mic, or type" : "Type it"}</span>
                {goalLimit.counter}
              </span>
              <span className="relative grid grid-cols-[minmax(0,1fr)]">
                {/* The mirror sizes the field (it grows with the text) and draws the completion. */}
                <span aria-hidden className="flow-input pointer-events-none min-h-[1.3em] whitespace-pre-wrap [overflow-wrap:anywhere] [grid-area:1/1]">
                  <span className="text-transparent">{goal || (ghost || caret ? sug.goal : "")}</span>
                  {completion ? <span className="text-accent/70">{completion}</span> : "\u200b"}
                </span>
                <textarea
                  ref={field}
                  data-answer
                  name="goal"
                  value={goal}
                  rows={1}
                  {...goalLimit.inputProps}
                  aria-describedby={[lineId, completion ? "goal-hint" : ""].filter(Boolean).join(" ")}
                  placeholder="What do you want this year?"
                  onChange={e => { stopTyping(); setGoal(e.target.value); trackCaret(e.currentTarget); }}
                  onSelect={e => trackCaret(e.currentTarget)}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  onPointerDown={() => {
                    // A click on the suggestion takes it, selected, so typing replaces it.
                    if (!focused && ghost && accept()) requestAnimationFrame(() => field.current?.select());
                  }}
                  onKeyDown={e => {
                    if (e.key === "Tab" && !e.shiftKey && accept()) { e.preventDefault(); return; }
                    if (completion && ((e.key === "Tab" && !e.shiftKey) || (e.key === "ArrowRight" && !e.altKey))) { e.preventDefault(); takeCompletion(); return; }
                    if (completion && e.key === "Escape") { e.preventDefault(); setDismissed(goal); return; }
                    onEnter(e);
                  }}
                  className={`flow-input h-full resize-none overflow-hidden [overflow-wrap:anywhere] [grid-area:1/1] ${goalLimit.textClass} ${ghost || caret ? "placeholder:text-transparent" : ""}`}
                />
                {!goal && (
                  <span aria-hidden className={`flow-input pointer-events-none absolute inset-0 transition-colors duration-200 ${focused && ghost ? "text-accent/70" : "text-muted"}`}>
                    {ghost}{caret && <span className="caret" />}
                  </span>
                )}
              </span>
              {completion && <span id="goal-hint" className="sr-only">Press Tab to accept the suggestion: {goal + completion}</span>}
            </label>
          </div>
        )}

        {step.id === "goal" && <ExamplePills onPick={typeGoal} />}

        {step.id === "name" && (
          <label className={`${area(nameLimit)} flex flex-col gap-1`}>
            <span className="flex items-baseline justify-between gap-3"><span className="sr-only">Your name</span>{nameLimit.counter}</span>
            <input data-answer name="name" value={name} {...nameLimit.inputProps} onChange={e => set("name")(e.target.value)} onKeyDown={onEnter}
              autoComplete="name" aria-describedby={lineId} placeholder="Kay Brooks" className={`flow-input ${nameLimit.textClass}`} />
          </label>
        )}

        {step.id === "about" && (
          <label className={`${area(aboutLimit)} flex flex-col gap-1`}>
            <span className="flex items-baseline justify-between gap-3"><span className="sr-only">About you, in one line</span>{aboutLimit.counter}</span>
            <input data-answer name="about" value={about} {...aboutLimit.inputProps} onChange={e => set("about")(e.target.value)} onKeyDown={onEnter}
              aria-describedby={lineId} placeholder="Beauty creator, 40k on YouTube" className={`flow-input ${aboutLimit.textClass}`} />
          </label>
        )}

        {step.id === "links" && (
          <label className="flow-field flex flex-col gap-1">
            <span className="sr-only">Your links, one per line</span>
            <textarea data-answer id="profile-links" name="links" value={links} rows={3} onChange={e => set("links")(e.target.value)} onKeyDown={onEnter}
              aria-describedby={lineId} placeholder={"https://your-site.example\nhttps://stan.store/you"}
              className="flow-input resize-none font-mono !text-[18px]" />
          </label>
        )}

        {step.optional && (
          <QuickReplies stepKey={stepKey} label="Choices" numbered={false} small options={[
            { key: "skip", label: step.id === "links" ? "No links, skip" : "Skip this one", onPick: () => { if (canSubmit && last) submitSkipping(); else move({ type: "skip" }); } },
          ]} />
        )}
      </QuestionScene>
    </form>
  );

  // Skipping the last optional step submits with it empty.
  function submitSkipping() {
    const bad = firstInvalid(INPUT_STEPS, { ...s.values, [step.id]: "" });
    if (bad >= 0) { move({ type: "jump", index: Math.min(bad, s.furthest) }); return; }
    const profile: Profile = { name: name.trim().slice(0, LIMITS.name), about: about.trim() || undefined, links: step.id === "links" ? [] : linkList(links) };
    saveProfile(profile);
    onSubmit(profile, goal.trim());
  }
}
