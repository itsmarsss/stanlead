// The app's link preview: the mark, the name and the one-line promise. Uses next/og's bundled
// font, so rendering needs no network.
import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "StanLead: warm intros to the person who can say yes";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: "100%", height: "100%", background: "#FFFFFF", padding: 80, fontFamily: "Noto Sans" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 44, color: "#16142B" }}>
        <svg width={64} height={64} viewBox="0 0 128 128">
          <rect width="128" height="128" rx="28" fill="#594DE5" />
          <path d="M74 100.66A38 38 0 1 0 54 100.66V66a10 10 0 0 1 20 0Z" fill="#fff" />
        </svg>
        <div style={{ display: "flex" }}>StanLead</div>
      </div>
      <div style={{ display: "flex", marginTop: 48, fontSize: 72, lineHeight: 1.1, color: "#16142B", maxWidth: 900 }}>Find your warm intro.</div>
      <div style={{ display: "flex", marginTop: 24, fontSize: 36, color: "#5D5A73", maxWidth: 900 }}>Say a goal. We find who can say yes, and who you know near them.</div>
    </div>,
    size,
  );
}
