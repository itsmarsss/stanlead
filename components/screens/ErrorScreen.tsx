"use client";
// The Error side state (dev/docs/06-frontend.md § Screens): a fatal error, with a way back.
import { Logo } from "../Brand";

export function ErrorScreen({ message, onUseDemo, onRetry }: { message?: string; onUseDemo: () => void; onRetry: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line"><div className="page flex h-16 items-center md:h-20"><Logo /></div></header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-16">
        <div className="card-raised rise flex flex-col gap-4 p-6 sm:p-8" role="alert">
                    <h1 className="text-[24px] font-semibold leading-tight">Model access failed</h1>
          <p className="text-muted">The live run stopped. The cached demo still works.</p>
          {message && <p className="break-words rounded-ctl bg-soft px-4 py-3 font-mono text-[13px] text-ink/80">{message}</p>}
          <div className="mt-2 flex flex-wrap gap-3">
            <button type="button" onClick={onUseDemo} className="btn btn-primary">Use cached demo</button>
            <button type="button" onClick={onRetry} className="btn btn-outline">Start over</button>
          </div>
        </div>
      </main>
    </div>
  );
}
