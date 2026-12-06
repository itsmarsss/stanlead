"use client";
// Who is signed in, for the top bar of the personal screens (/chat, /people): her masked phone and
// Sign out. On phones the words fold away and Sign out keeps the phone as its tooltip and name.
export function SignedIn({ masked, onSignOut }: { masked: string; onSignOut: () => void }) {
  return (
    <div className="flex items-center gap-1 text-[13px] text-muted">
      <span className="hidden whitespace-nowrap xl:inline">Signed in as <b className="font-semibold text-ink">{masked}</b></span>
      <button type="button" onClick={onSignOut} title={`Sign out (${masked})`} aria-label={`Sign out, signed in as ${masked}`} className="btn btn-ghost btn-sm">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3M16 16l4-4-4-4M20 12H10" />
        </svg>
        <span className="hidden sm:inline">Sign out</span>
      </button>
    </div>
  );
}
