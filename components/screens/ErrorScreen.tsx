"use client";
// The Error side state (dev/docs/06-frontend.md § Screens): a fatal error, with a way back.
import { Logo } from "../Brand";

export function ErrorScreen({ message, onUseDemo, onRetry }: { message?: string; onUseDemo: () => void; onRetry: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="px-4 pt-4 sm:px-8"><Logo /></header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 pb-16">
        <div className="card rise flex flex-col gap-4 p-6 sm:p-8" role="alert">
          <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-2xl bg-warn-soft font-display text-2xl font-extrabold text-warn">!</span>
          <h1 className="font-display text-[30px] font-extrabold leading-tight">Model access failed</h1>
          <p className="text-muted">The live run stopped. The cached demo still works.</p>
          {message && <p className="break-words rounded-xl bg-soft px-3 py-2 font-mono text-[13px] text-ink/80">{message}</p>}
          <div className="mt-1 flex flex-wrap gap-2">
            <button type="button" onClick={onUseDemo} className="btn btn-primary">Use cached demo</button>
            <button type="button" onClick={onRetry} className="btn btn-outline">Start over</button>
          </div>
        </div>
      </main>
    </div>
  );
}
