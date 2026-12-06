"use client";
// The input screen's form (06 § Screens → Input, D34) as a dialogue: Bridge's guide asks for
// the goal, then the name, a line about you and your links, one at a time. Each answer becomes
// a reply bubble in the transcript; clicking one goes back to edit it, and nothing typed is lost
// going back and forth. The goal keeps its typing suggestion, autocomplete and character limit.
// The profile is remembered in localStorage (every access wrapped: it throws in some private
// modes); a returning user can submit straight from the goal step.
import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import type { Profile } from "@/lib/types";
import { VoiceButton } from "./VoiceButton";
import { ExamplePills, useTypingSuggestion } from "./Examples";
import { reducedMotion } from "./motion";
import { useCharLimit } from "./CharLimit";
import { suggestGoal } from "@/lib/client/suggest";
import { LIMITS } from "@/lib/client/limit";
import { dialogueReducer, firstInvalid, INPUT_STEPS, linkList, restAnswered, startDialogue, transcript } from "@/lib/client/dialogue";
import { DialogueNav, QuickReplies, StepDots, Transcript, useDialogueKeys } from "./Dialogue";
import { TalkScene } from "./talk/TalkScene";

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

// The question at each step, the short label for the transcript and step dots, and the word
// that sits behind it in dots (`x` moves it sideways from step to step).
const COPY: Record<string, { line: string; short: string; hint: string; shout: string; x: number }> = {
  goal: { line: "Who do you **want to reach,** and what for?", short: "Your goal",
    hint: "A business, an organisation or a person. Say it or type it.", shout: "WHO?", x: 0.3 },
  name: { line: "What's your **name?**", short: "Your name", hint: "It signs your messages.", shout: "YOU", x: 0.7 },
  about: { line: "About **you,** in one line.", short: "About you", hint: "Optional. It helps us write like you.", shout: "WHY", x: 0.32 },
  links: { line: "**Any links** we should read?", short: "Your links",
    hint: "Optional, one per line. So we can write in your voice and spot people you've worked with.", shout: "LINKS", x: 0.68 },
};

export function GoalInput({ onSubmit, initial, busy, top }: {
  onSubmit: (profile: Profile, goal: string) => void;
  initial?: { profile?: Profile; goal?: string };
  busy?: boolean;
  top?: ReactNode;                                   // the scene's top bar (logo, mock badge)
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
  const sug = useTypingSuggestion(step.id === "goal" && !goal && !focused && !listening);
  const shown = sug.phase === "hold" ? sug.goal : sug.phase === "dots" ? "" : sug.text;
  // Focused: freeze the example in full, so Tab accepts exactly what is shown.
  const ghost = goal ? "" : focused ? (shown ? sug.goal : "") : shown;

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
  // Every press of Next (or Enter) counts, so a repeated failure shakes the field again.
  const [attempt, setAttempt] = useState(0);
  const primary = () => { setAttempt(a => a + 1); if (canSubmit) submit(); else move({ type: "next" }); };
  useEffect(() => {
    const el = stage.current?.querySelector<HTMLElement>("[data-composer]");
    if (!s.error || !el) return;
    el.classList.remove("err-go");
    void el.offsetWidth;
    el.classList.add("err-go");
  }, [s.error, attempt]);
  // Option A: the error takes the label's place inside the field.
  const fieldLabel = (text: string) => s.error
    ? <span className="field-err" role="alert"><i aria-hidden>!</i>{s.error}</span>
    : <span className="label">{text}</span>;
  const errClass = s.error ? "err" : "";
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

  return (
    <form ref={stage} onSubmit={e => { e.preventDefault(); primary(); }} noValidate>
      <TalkScene shout={COPY[step.id].shout} shoutX={COPY[step.id].x} line={COPY[step.id].line} stepKey={stepKey} dir={s.dir} lineId={lineId} top={top}
        transcript={
          // A fixed-height header: progress, then every answer given so far (before and after
          // this step) in one row of chips, so the question never moves between steps.
          <div className="talk-progress">
            <StepDots index={s.index} total={INPUT_STEPS.length} furthest={s.furthest} labels={INPUT_STEPS.map(st => COPY[st.id].short)}
              onJump={i => move({ type: "jump", index: i })} />
            <Transcript items={[...items, ...ahead]} />
          </div>
        }
        footer={
          <>
            <DialogueNav canBack={s.index > 0} onBack={back} onPrimary={primary} busy={busy}
              primary={canSubmit ? "Find who can say yes" : "Next"} hint={false}
              secondary={step.id === "goal" && canSubmit && name.trim()
                // Returning: the profile is remembered, so the goal is the only question.
                ? <span className="text-[14px] text-muted">as <b className="font-medium text-ink">{name.trim()}</b> · <button type="button"
                    onClick={() => move({ type: "jump", index: INPUT_STEPS.findIndex(st => st.id === "name") })} className="underline underline-offset-2 hover:text-ink">change</button></span>
                : canSubmit && !last ? <button type="button" onClick={() => move({ type: "next" })} className="btn btn-ghost btn-sm">Next step</button> : undefined} />
          </>
        }>
        <p className="-mt-2 text-[16px] text-muted">{COPY[step.id].hint}</p>
        {step.id === "goal" && (
          <div data-composer className={`composer ${errClass} flex items-start gap-3 p-3 sm:gap-4 sm:p-4`}>
            <VoiceButton
              size="lg"
              label="Hold to say your goal"
              onAvailable={setVoice}
              onInterim={t => { stopTyping(); setListening(true); setGoal(t.slice(0, LIMITS.goal)); }}
              onFinal={t => { setListening(false); if (t) setGoal(t.slice(0, LIMITS.goal)); }}
            />
            <label className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-baseline justify-between gap-3">
                {fieldLabel(voice ? "Hold the mic, or type your goal" : "Your goal")}
                {goalLimit.counter}
              </span>
              <span className="relative grid grid-cols-[minmax(0,1fr)]">
                {/* The mirror sizes the field (it grows with the text) and draws the completion. */}
                <span aria-hidden className="pointer-events-none min-h-[58px] whitespace-pre-wrap py-1 [overflow-wrap:anywhere] text-[18px] leading-snug [grid-area:1/1]">
                  <span className="text-transparent">{goal}</span>
                  {completion ? <>{/^\s/.test(completion) ? " " : ""}<span className="sugg">{completion.trimStart()}</span></> : "\u200b"}
                </span>
                <textarea
                  ref={field}
                  data-answer
                  name="goal"
                  value={goal}
                  rows={2}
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
                  className={`h-full w-full resize-none overflow-hidden bg-transparent py-1 text-[18px] font-semibold leading-snug outline-none [overflow-wrap:anywhere] focus-visible:outline-none [grid-area:1/1] placeholder:text-muted ${!goal && (ghost || sug.phase === "dots") ? "placeholder:text-transparent" : ""}`}
                />
                {!goal && (
                  <span aria-hidden className="pointer-events-none absolute inset-0 py-1 text-[18px] font-semibold leading-snug text-muted">
                    {ghost ? <>{ghost}{!focused && sug.phase !== "hold" && <span className="caret" />}</> : null}
                  </span>
                )}
              </span>
              {completion && <span id="goal-hint" className="sr-only">Press Tab to accept the suggestion: {goal + completion}</span>}
            </label>
          </div>
        )}

        {step.id === "goal" && <ExamplePills onPick={typeGoal} />}

        {step.id === "name" && (
          <label data-composer className={`composer ${errClass} flex flex-col gap-1 px-4 py-3 sm:px-5`}>
            <span className="flex items-baseline justify-between gap-3">{fieldLabel("Your name")}{nameLimit.counter}</span>
            <input data-answer name="name" value={name} {...nameLimit.inputProps} onChange={e => set("name")(e.target.value)} onKeyDown={onEnter}
              autoComplete="name" aria-describedby={lineId} placeholder="Your first and last name"
              className="w-full bg-transparent text-[19px] font-semibold outline-none focus-visible:outline-none placeholder:text-muted" />
          </label>
        )}

        {step.id === "about" && (
          <label data-composer className={`composer ${errClass} flex flex-col gap-1 px-4 py-3 sm:px-5`}>
            <span className="flex items-baseline justify-between gap-3">{fieldLabel("About you, in one line")}{aboutLimit.counter}</span>
            <input data-answer name="about" value={about} {...aboutLimit.inputProps} onChange={e => set("about")(e.target.value)} onKeyDown={onEnter}
              aria-describedby={lineId} placeholder="Beauty creator, 40k on YouTube"
              className="w-full bg-transparent text-[19px] font-semibold outline-none focus-visible:outline-none placeholder:text-muted" />
          </label>
        )}

        {step.id === "links" && (
          <label data-composer className={`composer ${errClass} flex flex-col gap-1 px-4 py-3 sm:px-5`}>
            {fieldLabel("Your links, one per line")}
            <textarea data-answer id="profile-links" name="links" value={links} rows={3} onChange={e => set("links")(e.target.value)} onKeyDown={onEnter}
              aria-describedby={lineId} placeholder={"https://your-site.example\nhttps://stan.store/you"}
              className="w-full resize-none bg-transparent font-mono text-[15px] outline-none focus-visible:outline-none placeholder:text-muted" />
          </label>
        )}

        {step.optional && (
          <QuickReplies stepKey={stepKey} label="Quick replies" numbered={false} options={[
            { key: "skip", label: step.id === "links" ? "No links, skip" : "Skip this", onPick: () => { if (canSubmit && last) submitSkipping(); else move({ type: "skip" }); } },
          ]} />
        )}
      </TalkScene>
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
