"use client";
// The light / dark switch: a sun in dark (go light), a moon in light (go dark). Remembered.
import { useEffect, useState } from "react";
import { currentTheme, setTheme, watchTheme, type Theme } from "@/lib/client/theme";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [t, setT] = useState<Theme>("light");
  useEffect(() => { setT(currentTheme()); return watchTheme(setT); }, []);
  const next: Theme = t === "dark" ? "light" : "dark";
  return (
    <button type="button" onClick={() => setTheme(next)} aria-label={`Switch to ${next} theme`}
      className={`theme-toggle ${className}`}>
      {t === "dark" ? (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M20 14.6A8 8 0 0 1 9.4 4a8 8 0 1 0 10.6 10.6Z" />
        </svg>
      )}
    </button>
  );
}
