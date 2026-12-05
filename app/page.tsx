// Placeholder until #10 builds the real input → orbit → results flow.
export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-6">
      <h1 className="text-3xl font-semibold">Bridge</h1>
      <p className="text-muted">
        Say a goal. Bridge finds the person who can say yes, shows the people around them, and you tap the ones you know.
      </p>
      <p className="rounded-card border border-line bg-surface p-4 font-mono text-sm shadow-card">
        Scaffold only. Mock stream: <code>/api/mock-run?phase=1</code> (needs <code>ALLOW_MOCK=1</code>).
      </p>
    </main>
  );
}
