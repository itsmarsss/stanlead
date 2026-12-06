// 404, including a Path Card link that doesn't exist (or a demo card with mocks off).
import Link from "next/link";
import { Logo } from "@/components/Brand";

export const metadata = { title: "Not found", robots: { index: false } };

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="px-4 pt-4 sm:px-8"><Logo /></header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-4 px-4 pb-16 text-center">
        <p className="font-display text-[72px] font-extrabold leading-none text-accent">404</p>
        <h1 className="font-display text-[28px] font-extrabold">This link doesn&apos;t work</h1>
        <p className="text-muted">It may be mistyped, or the card was removed.</p>
        <Link href="/" className="btn btn-primary mt-2">Go to Bridge</Link>
      </main>
    </div>
  );
}
