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

const C = { bg: "#FAFAF7", surface: "#FFFFFF", ink: "#16181D", muted: "#6B7280", line: "#E5E7EB", accent: "#4F46E5", soft: "#EEF0FF", ok: "#16A34A" };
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
              display: "flex", padding: "10px 24px", borderRadius: 999, fontSize: 42,
              background: i === s.chain.length - 1 ? C.accent : C.surface,
              color: i === s.chain.length - 1 ? "#FFFFFF" : C.ink,
              border: `2px solid ${i === s.chain.length - 1 ? C.accent : C.line}`,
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
      {s.vouchedBy && <div style={{ display: "flex", marginTop: 28, fontSize: 36, color: C.ok }}>{`Vouched by ${s.vouchedBy}`}</div>}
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

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: C.bg, padding: 56, fontFamily: "Noto Sans" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 32, color: C.ink, flexShrink: 0 }}>
        <div style={{ display: "flex", width: 34, height: 34, borderRadius: 10, background: C.accent }} />
        <div style={{ display: "flex" }}>Bridge</div>
        <div style={{ display: "flex", marginLeft: 6, fontSize: 26, color: C.muted }}>Path Card</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flexGrow: 1, overflow: "hidden" }}>{children}</div>
      <div style={{ display: "flex", fontSize: 24, color: C.muted, flexShrink: 0 }}>Every link backed by a public source.</div>
    </div>
  );
}
