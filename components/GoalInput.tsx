"use client";
// The input screen's form (dev/docs/06-frontend.md § Screens → Input, § Components → GoalInput).
// The profile is remembered in localStorage; every access is wrapped, because it throws in
// some private modes.
import { useEffect, useState } from "react";
import type { Profile } from "@/lib/types";
import { VoiceButton } from "./VoiceButton";

const PROFILE_KEY = "bridge.profile";

export const EXAMPLE_GOALS = [
  "Get my first paid brand deal with an indie skincare brand",
  "Be a guest on a top podcast about small business",
  "Meet a seed investor who backs consumer apps",
];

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
    if (g.length < 5) return setError("Say or type a goal (at least 5 characters).");
    if (g.length > 500) return setError("Keep the goal under 500 characters.");
    if (!name.trim()) return setError("Add your name, so messages can be signed.");
    if (about.length > 200) return setError("Keep the about line under 200 characters.");
    if (list.length > 5 || !list.every(isUrl)) return setError("Links must be up to 5 http(s) URLs.");
    setError(null);
    const profile: Profile = { name: name.trim().slice(0, 100), about: about.trim() || undefined, links: list };
    saveProfile(profile);
    onSubmit(profile, g);
  };

  return (
    <form
      className="flex w-full flex-col gap-5"
      onSubmit={e => { e.preventDefault(); submit(); }}
    >
      <div className="flex items-start gap-4">
        <VoiceButton
          size="lg"
          label="Hold to say your goal"
          onAvailable={setVoice}
          onInterim={setGoal}
          onFinal={t => { if (t) setGoal(t); }}
        />
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-sm text-muted">{voice ? "Hold the mic and say your goal, or type it" : "Your goal"}</span>
          <textarea
            name="goal"
            value={goal}
            rows={2}
            maxLength={500}
            placeholder="What do you want this year?"
            onChange={e => setGoal(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
            className="w-full resize-none rounded-card border border-line bg-surface px-4 py-3 text-xl shadow-card outline-none focus:border-accent"
          />
        </label>
      </div>

      <div className="flex flex-wrap gap-2" aria-label="Example goals">
        {EXAMPLE_GOALS.map(g => (
          <button key={g} type="button" onClick={() => setGoal(g)}
            className="max-w-full truncate rounded-full border border-line bg-surface px-3 py-1 text-sm text-muted hover:border-accent hover:text-ink">
            {g}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm text-muted">Your name</span>
          <input name="name" value={name} maxLength={100} onChange={e => setName(e.target.value)} autoComplete="name"
            className="rounded-card border border-line bg-surface px-3 py-2 outline-none focus:border-accent" />
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm text-muted">About you, in one line</span>
          <input name="about" value={about} maxLength={200} onChange={e => setAbout(e.target.value)}
            placeholder="Beauty creator, 40k on YouTube"
            className="rounded-card border border-line bg-surface px-3 py-2 outline-none focus:border-accent" />
        </label>
      </div>

      <div>
        <button type="button" onClick={() => setShowLinks(v => !v)} aria-expanded={showLinks}
          className="text-sm text-muted underline-offset-2 hover:underline">
          {showLinks ? "Hide links" : "Add your links (optional)"}
        </button>
        {showLinks && (
          <textarea name="links" value={links} rows={3} onChange={e => setLinks(e.target.value)}
            placeholder={"https://your-site.example\nhttps://stan.store/you"}
            className="mt-2 w-full resize-none rounded-card border border-line bg-surface px-3 py-2 font-mono text-sm outline-none focus:border-accent" />
        )}
      </div>

      {error && <p role="alert" className="text-sm text-warn">{error}</p>}

      <button type="submit" disabled={busy}
        className="self-start rounded-card bg-accent px-6 py-3 text-lg font-semibold text-white shadow-card disabled:opacity-60">
        Find who can say yes
      </button>
    </form>
  );
}
