"use client";
// The input screen's form (06 § Screens → Input, D34) as a dialogue: Bridge's guide asks for
// your first and last name, a line about you, the goal and your links, one at a time. Each answer becomes
// a reply bubble in the transcript; clicking one goes back to edit it, and nothing typed is lost
// going back and forth. The goal keeps its typing suggestion, autocomplete and character limit.
// The profile is remembered in localStorage (every access wrapped: it throws in some private
// modes); a returning user can submit straight from the goal step.
import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import type { Profile } from "@/lib/types";
import { useTypingSuggestion } from "./Examples";
import { VoiceButton } from "./VoiceButton";
import { MiniCounter, nearLimit, useCharLimit } from "./CharLimit";
import { suggestGoal } from "@/lib/client/suggest";
import { LIMITS } from "@/lib/client/limit";
import { dialogueReducer, firstInvalid, INPUT_STEPS, joinName, linkList, MAX_KNOWS, nameList, splitName, startDialogue } from "@/lib/client/dialogue";
import { useDialogueKeys } from "./Dialogue";
import { loadHistory, offer, rememberInputs, type InputHistory } from "@/lib/client/history";
import { MiniBackdrop } from "./MiniBackdrop";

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
const GOAL_STEP = INPUT_STEPS.findIndex(st => st.id === "goal");
const MAX_LINKS = 5;
// Where a known profile lands: the goal, or the first step before it that still needs an answer.
const knownUpTo = (values: Record<string, string>) => {
  const bad = firstInvalid(INPUT_STEPS.slice(0, GOAL_STEP), values);
  return bad >= 0 ? bad : GOAL_STEP;
};
const isLink = (u: string) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && x.hostname.includes("."); } catch { return false; } };
// "https://www.kay.example/work/" → { host: "kay.example", path: "/work" }
function linkParts(u: string) {
  try { const x = new URL(u); const path = (x.pathname + x.search).replace(/\/$/, ""); return { host: x.hostname.replace(/^www\./, ""), path }; }
  catch { return { host: u, path: "" }; }
}

// The question at each step, the short label for the transcript and step dots, and the word
// that sits behind it in dots (`x` moves it sideways from step to step).
const COPY: Record<string, { line: string; short: string; hint: string; shout: string; x: number }> = {
  first: { line: "What's your first name?", short: "Your first name", hint: "It signs your messages.", shout: "YOU", x: 0.7 },
  last: { line: "And your last name?", short: "Your last name", hint: "So people know who's asking.", shout: "YOU", x: 0.6 },
  about: { line: "What are you interested in?", short: "Your interests", hint: "Optional. It helps us write like you.", shout: "WHY", x: 0.32 },
  goal: { line: "What are you looking for?", short: "What you're looking for",
    hint: "An investor, a mentor, a first customer, a hire.", shout: "WHO?", x: 0.3 },
  links: { line: "Any additional links?", short: "Your links",
    hint: "Optional. So we can write in your voice and spot people you've worked with.", shout: "LINKS", x: 0.68 },
  knows: { line: "Anyone you already know in this area?", short: "People you know",
    hint: "Optional. We look for them near the people who can say yes.", shout: "WHO", x: 0.5 },
};

// The question for a step; the interests step greets you by your first name.
function questionFor(id: string, first: string) {
  const f = first.trim();
  return id === "about" && f ? `Hi ${f}, what are you interested in?` : COPY[id].line;
}

// The question, swapped in place: the outgoing line lifts and fades while the new one rises in
// (reversed going back). Both sit in one grid cell, bottom-aligned, so the field never moves.
function SwapQuestion({ text, id, dir }: { text: string; id: string; dir: 1 | -1 }) {
  const [lines, setLines] = useState([{ text, n: 0, out: false }]);
  useEffect(() => {
    setLines(prev => {
      const cur = prev[prev.length - 1];
      if (cur.text === text) return prev;
      return [{ ...cur, out: true }, { text, n: cur.n + 1, out: false }];
    });
    const t = setTimeout(() => setLines(prev => prev.filter(l => !l.out)), 450);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <div className="mini-qbox" data-dir={dir}>
      {lines.map(l => (
        <h2 key={l.n} id={l.out ? undefined : id} aria-hidden={l.out || undefined} className={`mini-q ${l.out ? "q-out" : l.n ? "q-in" : ""}`}>{l.text}</h2>
      ))}
      <span className="sr-only" aria-live="polite">{text}</span>
    </div>
  );
}

export function GoalInput({ onSubmit, initial, busy, top, fill }: {
  onSubmit: (profile: Profile, goal: string, knows?: string[]) => void;
  initial?: { profile?: Profile; goal?: string };
  busy?: boolean;
  top?: ReactNode;                                   // the scene's top bar (logo, mock badge)
  fill?: { profile: Profile; goal: string; knows: string[] };   // fills every field at once (Mock data)
}) {
  const [s, dispatch] = useReducer(reduce, undefined, () => startDialogue(INPUT_STEPS, {
    goal: initial?.goal ?? "",
    ...splitName(initial?.profile?.name ?? ""), about: initial?.profile?.about ?? "", links: (initial?.profile?.links ?? []).join("\n"),
  }));
  const step = INPUT_STEPS[s.index];
  const goal = s.values.goal, first = s.values.first, lastName = s.values.last, about = s.values.about, links = s.values.links;
  const name = joinName(first, lastName);
  const set = (id: string) => (value: string) => dispatch({ type: "set", id, value });
  const setGoal = set("goal");

  const [focused, setFocused] = useState(false);
  const [listening, setListening] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const stage = useRef<HTMLFormElement>(null);
  const moved = useRef(false);

  // The suggestion runs only while the goal field is empty, unfocused and the mic is idle.
  const sug = useTypingSuggestion(step.id === "goal" && !goal && !focused && !listening);
  const shown = sug.phase === "hold" ? sug.goal : sug.phase === "pause" ? "" : sug.text;
  // Focused: freeze the example in full, so Tab accepts exactly what is shown.
  const ghost = goal ? "" : focused ? (shown ? sug.goal : "") : shown;


  const accept = () => { if (!goal && sug.goal) { setGoal(sug.goal); return true; } return false; };

  // Inline autocomplete once the user is writing: grey text after the caret that Tab or →
  // takes, Esc dismisses (until the text changes), and more typing narrows.
  const [atEnd, setAtEnd] = useState(true);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const completion = step.id === "goal" && focused && goal && atEnd && dismissed !== goal ? suggestGoal(goal, LIMITS.goal) : "";
  const trackCaret = (el: HTMLTextAreaElement) => setAtEnd(el.selectionStart === el.selectionEnd && el.selectionEnd === el.value.length);
  const takeCompletion = () => {
    const next = goal + completion;
    setGoal(next);
    requestAnimationFrame(() => field.current?.setSelectionRange(next.length, next.length));
  };

  const goalLimit = useCharLimit(LIMITS.goal, goal, setGoal);
  const firstLimit = useCharLimit(LIMITS.name, first, set("first"));
  const lastLimit = useCharLimit(LIMITS.name, lastName, set("last"));
  const aboutLimit = useCharLimit(LIMITS.about, about, set("about"));

  // Past goals and names, read once on mount (localStorage isn't there during the server render).
  const [history, setHistory] = useState<InputHistory>({ goals: [], names: [] });
  useEffect(() => setHistory(loadHistory()), []);

  // The remembered profile fills in once on mount and counts as answered; a ?demo= prefill
  // (initial) wins over it.
  useEffect(() => {
    if (initial?.profile) return;
    const p = loadProfile();
    if (!p) return;
    const values = { ...splitName(p.name), about: p.about ?? "", links: p.links.join("\n"), knows: "" };
    dispatch({ type: "fill", values, commit: true });
    // You're known: go straight to the goal (the step bar still lets you go back and edit), or
    // to the first thing we still need, like the last name of a profile saved before we asked.
    dispatch({ type: "jump", index: knownUpTo(values) });
  }, [initial?.profile]);

  useEffect(() => {
    if (initial?.goal) dispatch({ type: "fill", values: { goal: initial.goal } });
    if (initial?.profile) {
      const values = { ...splitName(initial.profile.name), about: initial.profile.about ?? "", links: initial.profile.links.join("\n"), knows: "" };
      dispatch({ type: "fill", values, commit: true });
      dispatch({ type: "jump", index: knownUpTo(values) });
    }
  }, [initial?.goal, initial?.profile]);

  // Mock data on: every field filled and answered, on the last step, so Enter runs it.
  useEffect(() => {
    if (!fill) return;
    const values = { ...splitName(fill.profile.name), about: fill.profile.about ?? "", links: fill.profile.links.join("\n"), goal: fill.goal, knows: fill.knows.join("\n") };
    dispatch({ type: "fill", values, commit: true });
    dispatch({ type: "jump", index: INPUT_STEPS.length - 1 });
  }, [fill]);

  // Focus follows the question: the new step's field, once the user has moved at least once.
  useEffect(() => {
    if (!moved.current) return;
    requestAnimationFrame(() => stage.current?.querySelector<HTMLElement>("[data-answer]")?.focus());
  }, [s.index]);
  const move = (a: Parameters<typeof dispatch>[0]) => { moved.current = true; dispatch(a); };
  // After a chip, the cursor goes back to the field so Enter carries on.
  const refocus = () => requestAnimationFrame(() => stage.current?.querySelector<HTMLElement>("[data-answer]")?.focus());

  const submit = () => {
    const bad = firstInvalid(INPUT_STEPS, s.values);
    if (bad >= 0) {
      if (bad !== s.index) move({ type: "jump", index: Math.min(bad, s.furthest) });
      // Validate there, which shows the error on that step.
      requestAnimationFrame(() => dispatch({ type: "next" }));
      return;
    }
    const profile: Profile = { name: name.trim().slice(0, LIMITS.name), about: about.trim() || undefined, links: linkList(links) };
    if (!fill) {   // the mock's inputs are never saved as yours
      saveProfile(profile);
      rememberInputs(goal, nameList(s.values.knows ?? ""));
    }
    onSubmit(profile, goal.trim(), nameList(s.values.knows ?? ""));
  };

  // Only the last step submits. Everywhere else Next goes one step on, so saved answers are
  // shown filled in and you click through each of them.
  const last = s.index === INPUT_STEPS.length - 1;
  const canSubmit = last;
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
  const errClass = s.error ? "err" : "";
  const back = () => move({ type: "back" });
  useDialogueKeys(back, () => { if (!canSubmit) move({ type: "next" }); });

  const stepKey = `${step.id}:${s.index}`;
  const lineId = `guide-${step.id}`;

  // Minimal: the question, a step counter and one field. Enter goes on (an empty optional
  // step is skipped), Alt+← goes back, and the counter's earlier numbers jump back too.
  const plain = questionFor(step.id, first).replace(/\*\*/g, "");
  const value = s.values[step.id] ?? "";
  // The current step's character limit (links have none): its counter sits in the field.
  const limits: Record<string, readonly [{ tick: number }, number] | undefined> =
    { goal: [goalLimit, LIMITS.goal], first: [firstLimit, LIMITS.name], last: [lastLimit, LIMITS.name], about: [aboutLimit, LIMITS.about] };
  const limit = limits[step.id];
  const counting = !!limit && nearLimit(value.length, limit[1]);
  // Links are added one at a time (Enter or the button) into a list under the field; Enter on
  // an empty field goes on. A link without a scheme gets https:// in front.
  const [draft, setDraft] = useState("");
  const list = linkList(links);
  const addLinks = () => {
    const next = [...list];
    for (const raw of draft.split(/[\s,]+/).filter(Boolean)) {
      const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      if (!isLink(url)) { dispatch({ type: "error", message: `"${raw}" doesn't look like a link.` }); setAttempt(a => a + 1); return; }
      if (next.includes(url)) continue;
      if (next.length >= MAX_LINKS) { dispatch({ type: "error", message: `Up to ${MAX_LINKS} links.` }); setAttempt(a => a + 1); break; }
      next.push(url);
    }
    set("links")(next.join("\n"));
    setDraft("");
  };
  const removeLink = (url: string) => set("links")(list.filter(l => l !== url).join("\n"));
  // People you know: the same one-at-a-time list, of full names (a comma separates several).
  const names = nameList(s.values.knows ?? "");
  const addNames = () => {
    const next = [...names];
    for (const raw of draft.split(/[,\n]+/).map(n => n.trim().replace(/\s+/g, " ")).filter(Boolean)) {
      if (raw.length < 3 || raw.length > LIMITS.knowName) { dispatch({ type: "error", message: `"${raw.slice(0, 40)}" needs to be a full name (3 to ${LIMITS.knowName} characters).` }); setAttempt(a => a + 1); return; }
      if (next.some(n => n.toLowerCase() === raw.toLowerCase())) continue;
      if (next.length >= MAX_KNOWS) { dispatch({ type: "error", message: `Up to ${MAX_KNOWS} names.` }); setAttempt(a => a + 1); break; }
      next.push(raw);
    }
    set("knows")(next.join("\n"));
    setDraft("");
  };
  const removeName = (n: string) => set("knows")(names.filter(x => x !== n).join("\n"));
  const listStep = step.id === "links" || step.id === "knows";
  useEffect(() => { setDraft(""); }, [s.index]);
  const go = () => {
    if (step.id === "links" && draft.trim()) { addLinks(); return; }
    if (step.id === "knows" && draft.trim()) { addNames(); return; }
    if (step.optional && !value.trim()) { if (canSubmit && last) submitSkipping(); else move({ type: "skip" }); } else primary(); };
  const enter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); }
  };

  return (
    <form ref={stage} className="mini" onSubmit={e => { e.preventDefault(); go(); }} noValidate>
      <MiniBackdrop />
      {/* The column stays put between steps: only the question swaps (the old one lifts and
          fades, the new one rises in), the field's contents fade, and the step bar fills on. */}
      <div className="mini-col">
        <SwapQuestion text={plain} id={lineId} dir={s.dir} />
        <div data-composer className={`mini-field ${errClass} ${counting ? "counting" : ""}`}>
          {step.id === "goal" && (
            <VoiceButton size="sm" label="Hold to say your goal"
              onInterim={t => { setListening(true); setGoal(t.slice(0, LIMITS.goal)); }}
              onFinal={t => { setListening(false); if (t) setGoal(t.slice(0, LIMITS.goal)); }} />
          )}
          {step.id === "goal" ? (
            <span className="relative grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]">
              <span aria-hidden className="mini-mirror [grid-area:1/1]">
                <span className="text-transparent">{goal}</span>
                {completion ? <>{/^\s/.test(completion) ? " " : ""}<span className="sugg">{completion.trimStart()}</span></> : "​"}
              </span>
              <textarea key="goal" ref={field} data-answer name="goal" value={goal} rows={1} autoFocus {...goalLimit.inputProps}
                aria-describedby={lineId} aria-label={plain}
                placeholder="An investor, a mentor, a first customer…"
                onChange={e => { setGoal(e.target.value); trackCaret(e.currentTarget); }}
                onSelect={e => trackCaret(e.currentTarget)}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                onKeyDown={e => {
                  if (e.key === "Tab" && !e.shiftKey && accept()) { e.preventDefault(); return; }
                  if (completion && ((e.key === "Tab" && !e.shiftKey) || (e.key === "ArrowRight" && !e.altKey))) { e.preventDefault(); takeCompletion(); return; }
                  if (completion && e.key === "Escape") { e.preventDefault(); setDismissed(goal); return; }
                  enter(e);
                }}
                className={`mini-input mini-area [grid-area:1/1] ${ghost ? "ph-hide" : ""}`} />
              {!goal && ghost && <span aria-hidden className="mini-ghost">{ghost}</span>}
            </span>
          ) : step.id === "links" ? (
            <input key="links" data-answer name="links" value={draft} onChange={e => { setDraft(e.target.value); if (s.error) dispatch({ type: "error" }); }} onKeyDown={enter} autoFocus
              inputMode="url" autoComplete="off" spellCheck={false}
              aria-label={plain} aria-describedby={lineId} placeholder={list.length ? "Add another" : "Optional: your site, portfolio, socials"} className="mini-input" />
          ) : step.id === "knows" ? (
            <input key="knows" data-answer name="knows" value={draft} onChange={e => { setDraft(e.target.value); if (s.error) dispatch({ type: "error" }); }} onKeyDown={enter} autoFocus
              autoComplete="off" maxLength={LIMITS.knowName * 3}
              aria-label={plain} aria-describedby={lineId} placeholder={names.length ? "Add another" : "Optional: a full name, like Maya Lee"} className="mini-input" />
          ) : (
            // Like the goal, these grow downward as you type instead of scrolling sideways: a
            // hidden mirror of the text sets the height. One line only (Enter goes on, and a
            // pasted line break becomes a space).
            <span className="relative grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]">
              <span aria-hidden className="mini-mirror [grid-area:1/1]"><span className="text-transparent">{value}</span>{"​"}</span>
              <textarea key={step.id} data-answer name={step.id} value={value} rows={1} autoFocus
                {...(step.id === "first" ? firstLimit.inputProps : step.id === "last" ? lastLimit.inputProps : aboutLimit.inputProps)}
                onChange={e => set(step.id)(e.target.value.replace(/\s*\n\s*/g, " "))} onKeyDown={enter} aria-label={plain} aria-describedby={lineId}
                autoComplete={step.id === "first" ? "given-name" : step.id === "last" ? "family-name" : "off"}
                placeholder={step.id === "first" ? "First name" : step.id === "last" ? "Optional: last name" : "Optional: fitness, photography, personal finance…"}
                className="mini-input mini-area [grid-area:1/1]" />
            </span>
          )}
          {limit && <MiniCounter key={`count-${step.id}`} length={value.length} max={limit[1]} tick={limit[0].tick} />}
          {listStep && draft.trim()
            ? <button type="submit" className="mini-go final add" aria-label={step.id === "links" ? "Add this link" : "Add this name"}><span>Add</span></button>
            : <button type="submit" className={`mini-go ${canSubmit ? "final" : ""}`} disabled={busy} aria-label={canSubmit ? "Done, find who can say yes" : "Next"}>
            {canSubmit && <span>Done</span>}
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden><path d="M4 10h11M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>}
        </div>
        {step.id === "links" && list.length > 0 && (
          <ul className="mini-links" aria-label="Your links">
            {list.map(url => { const u = linkParts(url); return (
              <li key={url}>
                <span className="host">{u.host}</span><span className="path">{u.path}</span>
                <button type="button" onClick={() => removeLink(url)} aria-label={`Remove ${u.host}${u.path}`}>
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                </button>
              </li>
            ); })}
          </ul>
        )}
        {step.id === "knows" && names.length > 0 && (
          <ul className="mini-links" aria-label="People you know">
            {names.map(n => (
              <li key={n}>
                <span className="host">{n}</span><span className="path" />
                <button type="button" onClick={() => removeName(n)} aria-label={`Remove ${n}`}>
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                </button>
              </li>
            ))}
          </ul>
        )}
        {step.id === "goal" && <Recent label="Recent goals" items={offer(history.goals, [goal], 3)} onPick={g => { setGoal(g.slice(0, LIMITS.goal)); refocus(); }} />}
        {step.id === "knows" && names.length < MAX_KNOWS && (
          <Recent label="People you named before" items={offer(history.names, names, 6)} plus
            onPick={n => { set("knows")([...names, n].join("\n")); if (s.error) dispatch({ type: "error" }); refocus(); }} />
        )}
        <div className="mini-nav">
        {/* Back: always there after the first step, so earlier answers are one click away (the
            bar's finished segments and Alt+← go back too, and Enter after an edit returns here). */}
        <button type="button" className="mini-back" onClick={back} disabled={s.index === 0} aria-label="Back to the previous question">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Back
        </button>
        <p className="mini-steps" aria-label={`Step ${s.index + 1} of ${INPUT_STEPS.length}`}>
          {INPUT_STEPS.map((st, i) => (
            <button key={st.id} type="button" disabled={i > s.furthest || i === s.index} aria-current={i === s.index ? "step" : undefined}
              aria-label={`Step ${i + 1}: ${COPY[st.id].short}`} onClick={() => move({ type: "jump", index: i })}
              title={i < s.index || i <= s.furthest ? `Edit: ${COPY[st.id].short}` : undefined}
              className={i === s.index ? "on" : i < s.index ? "done" : i <= s.furthest ? "seen" : ""} />
          ))}
        </p>
        </div>
        <p className="mini-err" role="alert">{s.error ?? ""}</p>
        {/* Examples under the step bar on the goal step; picking one types it in. */}
      </div>
    </form>
  );

  // Skipping the last optional step submits with it empty.
  function submitSkipping() {
    const bad = firstInvalid(INPUT_STEPS, { ...s.values, [step.id]: "" });
    if (bad >= 0) { move({ type: "jump", index: Math.min(bad, s.furthest) }); return; }
    const profile: Profile = { name: name.trim().slice(0, LIMITS.name), about: about.trim() || undefined, links: step.id === "links" ? [] : linkList(links) };
    if (!fill) {
      saveProfile(profile);
      rememberInputs(goal, step.id === "knows" ? [] : nameList(s.values.knows ?? ""));
    }
    onSubmit(profile, goal.trim(), step.id === "knows" ? [] : nameList(s.values.knows ?? ""));
  }
}

// Earlier answers as one-tap chips under the field: a past goal fills the field, a past name
// joins the list. Nothing shows when there's nothing new to offer.
function Recent({ label, items, onPick, plus }: { label: string; items: string[]; onPick(v: string): void; plus?: boolean }) {
  if (!items.length) return null;
  return (
    <div className="mini-recent" role="group" aria-label={label}>
      <span className="mini-recent-label">{label}</span>
      {items.map(v => (
        <button key={v} type="button" onClick={() => onPick(v)} title={v}>{plus && <span aria-hidden>+ </span>}{v}</button>
      ))}
    </div>
  );
}
