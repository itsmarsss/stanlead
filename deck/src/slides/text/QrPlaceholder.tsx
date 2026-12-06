// A stylised stand-in for the QR code that will open a text to Bridge. Not a real code: the
// modules are a fixed pseudo-random pattern, dimmed, with the label on top so nobody scans it.
const N = 25;

function modules() {
  const out: [number, number][] = [];
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const finder = (x: number, y: number) =>
    [[0, 0], [N - 7, 0], [0, N - 7]].some(([fx, fy]) => x >= fx - 1 && x <= fx + 7 && y >= fy - 1 && y <= fy + 7);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!finder(x, y) && rnd() > 0.52) out.push([x, y]);
  return out;
}
const DOTS = modules();

function Finder({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x + 0.5} y={y + 0.5} width={6} height={6} rx={1.6} fill="none" stroke="currentColor" strokeWidth={1} />
      <rect x={x + 2} y={y + 2} width={3} height={3} rx={0.8} fill="currentColor" />
    </g>
  );
}

export function QrPlaceholder({ size = 240 }: { size?: number }) {
  return (
    <div className="tx-qr" style={{ width: size, height: size, position: "relative", borderRadius: 28, padding: 18,
      background: "rgb(255 255 255 / .06)", border: "2px dashed rgb(181 188 255 / .45)" }}>
      <svg viewBox={`0 0 ${N} ${N}`} width="100%" height="100%" style={{ color: "var(--purple-soft)", opacity: 0.35, display: "block" }}>
        {DOTS.map(([x, y]) => <rect key={`${x}-${y}`} x={x + 0.12} y={y + 0.12} width={0.76} height={0.76} rx={0.25} fill="currentColor" />)}
        <Finder x={0} y={0} /><Finder x={N - 7} y={0} /><Finder x={0} y={N - 7} />
      </svg>
      <div className="mono" style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)",
        whiteSpace: "nowrap", fontSize: 19, fontWeight: 600, color: "var(--night)", background: "var(--mint)",
        padding: "8px 14px", borderRadius: 10, boxShadow: "0 6px 24px rgb(48 255 180 / .35)" }}>
        [QR: text Bridge]
      </div>
    </div>
  );
}
