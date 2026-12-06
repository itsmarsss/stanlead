"use client";
// The input screen's form (dev/docs/06-frontend.md § Screens → Input, § Components → GoalInput).
// The profile is remembered in localStorage; every access is wrapped, because it throws in
// some private modes.
import { useEffect, useRef, useState } from "react";
import type { Profile } from "@/lib/types";
import { VoiceButton } from "./VoiceButton";
import { ExampleCards, TypingDots, useTypingSuggestion } from "./Examples";
import { reducedMotion } from "./motion";
import { useCharLimit } from "./CharLimit";
import { suggestGoal } from "@/lib/client/suggest";
import { LIMITS } from "@/lib/client/limit";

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

const isUrl = (s: string) => { try { return /^https?:$/.test(new URL(s).protocol); } catch { return false; } };

export function GoalInput({ onSubmit, initial, busy }: {
  onSubmit: (profile: Profile, goal: string) => void;
  initial?: { profile?: Profile; goal?: string };
  busy?: boolean;
}) {
  const [goal, setGoal] = useState(initial?.goal ?? "");
  const [name, setName] = useState(initial?.profile?.name ?? "");
  const [about, setAbout] = useState(initial?.profile?.about ?? "");
  const [links, setLinks] = useState((initial?.profile?.links ?? []).join("\n"));
  const [showLinks, setShowLinks] = useState(false);
  const [voice, setVoice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [listening, setListening] = useState(false);
  const typer = useRef<ReturnType<typeof setInterval> | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  // The suggestion runs only while the field is empty, unfocused and the mic is idle.
  const sug = useTypingSuggestion(!goal && !focused && !listening);
  const shown = sug.phase === "hold" ? sug.goal : sug.phase === "dots" ? "" : sug.text;
  // Focused: freeze the example in full, so Tab accepts exactly what is shown.
  const ghost = goal ? "" : focused ? (shown ? sug.goal : "") : shown;

  const stopTyping = () => { if (typer.current) { clearInterval(typer.current); typer.current = null; } };
  useEffect(() => stopTyping, []);

  // Fills the goal as if typed (an example card was picked). Any keypress stops it.
  const typeGoal = (g: string) => {
    stopTyping();
    setError(null);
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
  const completion = focused && goal && atEnd && dismissed !== goal && !typer.current ? suggestGoal(goal, LIMITS.goal) : "";
  const trackCaret = (el: HTMLTextAreaElement) => setAtEnd(el.selectionStart === el.selectionEnd && el.selectionEnd === el.value.length);
  const takeCompletion = () => {
    const next = goal + completion;
    setGoal(next);
    requestAnimationFrame(() => field.current?.setSelectionRange(next.length, next.length));
  };

  const goalLimit = useCharLimit(LIMITS.goal, goal, v => { stopTyping(); setGoal(v); });
  const nameLimit = useCharLimit(LIMITS.name, name, setName);
  const aboutLimit = useCharLimit(LIMITS.about, about, setAbout);

  // The remembered profile fills in once on mount; a ?demo= prefill (initial) wins over it.
  useEffect(() => {
    if (initial?.profile) return;
    const p = loadProfile();
    if (!p) return;
    setName(p.name); setAbout(p.about ?? ""); setLinks(p.links.join("\n"));
  }, [initial?.profile]);

  useEffect(() => {
    if (initial?.goal) setGoal(initial.goal);
    if (initial?.profile) {
      setName(initial.profile.name); setAbout(initial.profile.about ?? ""); setLinks(initial.profile.links.join("\n"));
    }
  }, [initial?.goal, initial?.profile]);

  const submit = () => {
    const g = goal.trim();
    const list = links.split(/\s+/).map(l => l.trim()).filter(Boolean);
    if (g.length < 5) return setError("Add a goal (5+ characters).");
    if (g.length > 500) return setError("Keep the goal under 500 characters.");
    if (!name.trim()) return setError("Add your name. It signs your messages.");
    if (about.length > 200) return setError("Keep this under 200 characters.");
    if (list.length > 5 || !list.every(isUrl)) return setError("Up to 5 links, each starting with https://");
    setError(null);
    const profile: Profile = { name: name.trim().slice(0, 100), about: about.trim() || undefined, links: list };
    saveProfile(profile);
    onSubmit(profile, g);
  };

  return (
    <form className="rise flex w-full flex-col gap-8" onSubmit={e => { e.preventDefault(); submit(); }} noValidate>
      <div className="card-raised flex flex-col">
        <div className="flex items-start gap-3 rounded-t-card p-4 transition-colors focus-within:bg-soft/60 sm:gap-4 sm:p-6">
          <VoiceButton
            size="lg"
            label="Hold to say your goal"
            onAvailable={setVoice}
            onInterim={t => { stopTyping(); setListening(true); setGoal(t.slice(0, LIMITS.goal)); }}
            onFinal={t => { setListening(false); if (t) setGoal(t.slice(0, LIMITS.goal)); }}
          />
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="label">{voice ? "Hold the mic, or type your goal" : "Your goal"}</span>
              {goalLimit.counter}
            </span>
            <span className="relative grid grid-cols-[minmax(0,1fr)]">
              {/* The mirror sizes the field (it grows with the text) and draws the completion. */}
              <span aria-hidden className="pointer-events-none min-h-[58px] whitespace-pre-wrap py-1 [overflow-wrap:anywhere] text-[18px] leading-snug [grid-area:1/1]">
                <span className="text-transparent">{goal}</span>
                {completion ? <span className="text-muted/80">{completion}</span> : "\u200b"}
              </span>
              <textarea
                ref={field}
                name="goal"
                value={goal}
                rows={2}
                {...goalLimit.inputProps}
                aria-describedby={completion ? "goal-hint" : undefined}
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
                  if (completion && ((e.key === "Tab" && !e.shiftKey) || e.key === "ArrowRight")) { e.preventDefault(); takeCompletion(); return; }
                  if (completion && e.key === "Escape") { e.preventDefault(); setDismissed(goal); return; }
                  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); }
                }}
                className={`h-full w-full resize-none overflow-hidden bg-transparent py-1 text-[18px] leading-snug outline-none [overflow-wrap:anywhere] focus-visible:outline-none [grid-area:1/1] placeholder:text-muted ${!goal && (ghost || sug.phase === "dots") ? "placeholder:text-transparent" : ""}`}
              />
              {!goal && (
                <span aria-hidden className="pointer-events-none absolute inset-0 py-1 text-[18px] leading-snug text-muted">
                  {!focused && sug.phase === "dots" && !ghost
                    ? <TypingDots />
                    : ghost
                      ? <>{ghost}{!focused && sug.phase !== "hold" && <span className="caret" />}
                          {focused && <span className="ml-2 inline-flex translate-y-[-1px] items-center rounded border border-line px-1.5 text-[12px] font-medium text-muted">Tab</span>}</>
                      : null}
                </span>
              )}
            </span>
            {completion && <span id="goal-hint" className="sr-only">Press Tab to accept the suggestion: {goal + completion}</span>}
          </label>
        </div>

        <div className="grid border-t border-line sm:grid-cols-2">
          <label className="flex min-w-0 flex-col gap-1 px-4 py-3 transition-colors focus-within:bg-soft/60 sm:px-6">
            <span className="flex items-baseline justify-between gap-3"><span className="label">Your name</span>{nameLimit.counter}</span>
            <input name="name" value={name} {...nameLimit.inputProps} onChange={e => setName(e.target.value)} autoComplete="name"
              placeholder="Kay Brooks" className="w-full bg-transparent text-[16px] outline-none focus-visible:outline-none placeholder:text-muted" />
          </label>
          <label className="flex min-w-0 flex-col gap-1 border-t border-line px-4 py-3 transition-colors focus-within:bg-soft/60 sm:border-l sm:border-t-0 sm:px-6">
            <span className="flex items-baseline justify-between gap-3"><span className="label">About you, in one line</span>{aboutLimit.counter}</span>
            <input name="about" value={about} {...aboutLimit.inputProps} onChange={e => setAbout(e.target.value)}
              placeholder="Beauty creator, 40k on YouTube" className="w-full bg-transparent text-[16px] outline-none focus-visible:outline-none placeholder:text-muted" />
          </label>
        </div>

        {showLinks && (
          <label className="rise block border-t border-line px-4 py-3 transition-colors focus-within:bg-soft/60 sm:px-6">
            <span className="label">Your links, one per line</span>
            <textarea id="profile-links" name="links" value={links} rows={3} onChange={e => setLinks(e.target.value)}
              placeholder={"https://your-site.example\nhttps://stan.store/you"}
              className="mt-1 w-full resize-none bg-transparent font-mono text-sm outline-none placeholder:text-muted" />
          </label>
        )}

        <div className="border-t border-line px-4 py-3 sm:px-6">
          <div className="-ml-3 flex min-w-0 flex-col items-start">
            <button type="button" onClick={() => setShowLinks(v => !v)} aria-expanded={showLinks} aria-controls="profile-links"
              aria-describedby="links-why" className="btn btn-ghost btn-sm">
              {showLinks ? "Hide links" : "Add your links (optional)"}
            </button>
            {/* What the links feed (step 1): handles and orgs, voice samples, people you may know, and your own colleagues kept out of the targets. */}
            <p id="links-why" className="px-3 text-[13px] leading-snug text-muted">So we can write in your voice and spot people you've worked with</p>
          </div>
        </div>
      </div>

      {error && <p role="alert" className="-mt-4 rounded-ctl bg-warn-soft px-4 py-3 text-[15px] font-medium text-warn">{error}</p>}

      {/* The one action sits on its own, centred under the form. */}
      <button type="submit" disabled={busy} className="btn btn-primary btn-lg -mt-2 w-full self-center sm:w-auto sm:min-w-[320px]">Find who can say yes</button>

      <ExampleCards onPick={typeGoal} />
    </form>
  );
}
