"use client";
// The Error side state (dev/docs/06-frontend.md § Screens): a fatal error, with a way back.
export function ErrorScreen({ message, onUseDemo, onRetry }: { message?: string; onUseDemo: () => void; onRetry: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-4 px-6">
      <h1 className="text-3xl font-semibold">Model access failed</h1>
      {message && <p className="break-words text-muted">{message}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onUseDemo} className="rounded-card bg-accent px-5 py-3 font-semibold text-white shadow-card">
          Use cached demo
        </button>
        <button type="button" onClick={onRetry} className="rounded-card border border-line bg-surface px-5 py-3">Retry</button>
      </div>
    </main>
  );
}
