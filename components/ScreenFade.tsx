"use client";
// Screen transitions: each screen fades and lifts in when it mounts (keyed by screen), and
// every button gets a small press squeeze. Both are skipped under reduced motion.
import { useRef, type ReactNode } from "react";
import { useEnter, usePressFeedback } from "./motion";

export function ScreenFade({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Opacity only: a transform here would make the fixed bottom bars position against this div.
  useEnter(ref, { y: 0, duration: 0.35 });
  usePressFeedback();
  return <div ref={ref}>{children}</div>;
}

// A small fade-and-lift for content that swaps in place (message tabs).
export function FadeIn({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEnter(ref, { y: 6, duration: 0.25 });
  return <div ref={ref} className={className}>{children}</div>;
}

// Press feedback alone, for server-rendered pages (the Path Card): fading those in would hide
// content that is already on screen.
export function PressFeedback() {
  usePressFeedback();
  return null;
}
