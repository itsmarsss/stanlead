// The Path Card's link preview (#28): A → B → D, the ladder's current rung, "Vouched by {B}" and
// the product name. Always the target view: the image route never sees `?k=`, so the token and
// `toB` can't reach it. Uses next/og's bundled font, so rendering needs no network.
import { ImageResponse } from "next/og";
import { DEMO_CARD_ID, demoCard, getPublicCard } from "@/lib/cards";
import { ogSummary, RUNG_LABEL } from "@/lib/og";
import type { Rung } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "A Bridge Path Card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const C = { bg: "#F8F7F4", surface: "#FFFFFF", ink: "#14141A", muted: "#5F6672", line: "#E8E6E1", accent: "#D61F69", soft: "#FDE8F0", ok: "#15803D" };
const RUNGS = Object.keys(RUNG_LABEL) as Rung[];

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const card = id === DEMO_CARD_ID ? await demoCard() : getPublicCard(id);
  if (!card) return new ImageResponse(<Frame><div style={{ display: "flex", fontSize: 64, color: C.ink }}>A Path Card on Bridge</div></Frame>, size);
  const s = ogSummary(card);
  const at = RUNGS.indexOf(s.rung);
  return new ImageResponse(
    <Frame>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16 }}>
        {s.chain.map((name, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 16 }}>
            {i > 0 && <div style={{ display: "flex", fontSize: 44, color: C.muted }}>→</div>}
            <div style={{
              display: "flex", padding: "14px 30px", borderRadius: 999, fontSize: 44, fontWeight: 700,
              background: i === s.chain.length - 1 ? C.ink : C.surface,
              color: i === s.chain.length - 1 ? "#FFFFFF" : C.ink,
              border: `2px solid ${i === s.chain.length - 1 ? C.ink : C.line}`,
              boxShadow: "0 10px 30px -12px rgba(20,20,26,.25)",
            }}>{name}</div>
          </div>
        ))}
      </div>
      {s.org && <div style={{ display: "flex", marginTop: 16, fontSize: 30, color: C.muted }}>{`${s.target} · ${s.org}`}</div>}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 40 }}>
        {RUNGS.map((r, i) => (
          <div key={r} style={{
            display: "flex", alignItems: "center", gap: 8, padding: "8px 20px", borderRadius: 999, fontSize: 28,
            background: i === at ? C.accent : i < at ? C.soft : "transparent",
            color: i === at ? "#FFFFFF" : i < at ? C.ink : C.muted,
            border: i > at ? `2px dashed ${C.line}` : "2px solid transparent",
          }}>
            {i <= at && <Check color={i === at ? "#FFFFFF" : C.ink} />}
            {RUNG_LABEL[r]}
          </div>
        ))}
      </div>
      {s.vouchedBy && <div style={{ display: "flex", alignSelf: "flex-start", marginTop: 28, padding: "8px 22px", borderRadius: 999, background: "#E8F6EC", fontSize: 34, color: C.ok }}>{`Vouched by ${s.vouchedBy}`}</div>}
    </Frame>,
    size,
  );
}

// The bundled font has no ✓ glyph, so the check is drawn: a rotated corner of two borders.
function Check({ color }: { color: string }) {
  return (
    <div style={{
      display: "flex", width: 9, height: 16, marginRight: 4, marginTop: -4,
      borderRight: `3px solid ${color}`, borderBottom: `3px solid ${color}`, transform: "rotate(45deg)",
    }} />
  );
}

function Frame({ children, footer = "Every link backed by a public source." }: { children: React.ReactNode; footer?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: C.bg, padding: 56, fontFamily: "Noto Sans" }}>
      <div style={{ display: "flex", position: "absolute", top: -260, right: -200, width: 760, height: 760, borderRadius: 999, background: C.soft }} />
      <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 34, color: C.ink, flexShrink: 0 }}>
        <BridgeMark />
        <div style={{ display: "flex", fontWeight: 700 }}>Bridge</div>
        <div style={{ display: "flex", marginLeft: 4, fontSize: 26, color: C.muted }}>Path Card</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flexGrow: 1, overflow: "hidden" }}>{children}</div>
      <div style={{ display: "flex", fontSize: 24, color: C.muted, flexShrink: 0 }}>{footer}</div>
    </div>
  );
}

// The app's mark (components/Brand.tsx), as an inline SVG next/og can draw.
function BridgeMark({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      <rect width="64" height="64" rx="18" fill={C.accent} />
      <path d="M14 42c4-13 10-19 18-19s14 6 18 19" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <circle cx="14" cy="44" r="5.5" fill="#fff" />
      <circle cx="50" cy="44" r="5.5" fill="#fff" />
    </svg>
  );
}
