// The app's link preview: the mark, the name and the one-line promise. Uses next/og's bundled
// font, so rendering needs no network.
import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "Bridge: warm intros to the person who can say yes";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: "100%", height: "100%", background: "#F8F7F4", padding: 80, fontFamily: "Noto Sans" }}>
      <div style={{ display: "flex", position: "absolute", top: -260, right: -180, width: 760, height: 760, borderRadius: 999, background: "#FDE8F0" }} />
      <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 44, color: "#14141A" }}>
        <svg width={64} height={64} viewBox="0 0 64 64">
          <rect width="64" height="64" rx="18" fill="#D61F69" />
          <path d="M14 42c4-13 10-19 18-19s14 6 18 19" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
          <circle cx="14" cy="44" r="5.5" fill="#fff" /><circle cx="50" cy="44" r="5.5" fill="#fff" />
        </svg>
        <div style={{ display: "flex" }}>Bridge</div>
      </div>
      <div style={{ display: "flex", marginTop: 48, fontSize: 84, lineHeight: 1.05, color: "#14141A", maxWidth: 900 }}>Find your warm intro.</div>
      <div style={{ display: "flex", marginTop: 24, fontSize: 36, color: "#5F6672", maxWidth: 900 }}>Say a goal. We find who can say yes, and who you know near them.</div>
    </div>,
    size,
  );
}
