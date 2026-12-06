// Five small animated icons for the "Why StanLead" cards. Each is a 120x120 SVG drawn in strokes.
// Classes: .d = path drawn with DrawSVG on entry, .pop = scaled in on entry, .idle-* = looped
// idle motion (started outside the step timeline, so it never fights the build).
const S = { fill: "none", stroke: "var(--purple)", strokeWidth: 6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function IconLayers() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%">
      <path className="d" {...S} d="M60 70 L104 84 L60 100 L16 84 Z" strokeWidth={5} stroke="var(--purple-soft)" />
      <path className="d" {...S} d="M60 50 L104 64 L60 80 L16 64 Z" strokeWidth={5} />
      <g className="pop idle-float" style={{ transformOrigin: "60px 44px" }}>
        <path d="M60 22 L104 38 L60 54 L16 38 Z" fill="var(--purple)" />
        <path fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" d="M50 38 L57 44 L71 32" />
      </g>
    </svg>
  );
}

export function IconAudit() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%">
      <path className="d" {...S} d="M24 12 H68 L86 30 V104 H24 Z" />
      <path className="d" {...S} strokeWidth={5} d="M36 44 H72 M36 58 H64 M36 72 H56" />
      <g className="idle-scan" style={{ transformOrigin: "84px 80px" }}>
        <circle className="d" cx="80" cy="78" r="15" fill="var(--paper)" stroke="var(--purple)" strokeWidth="6" />
        <path className="d" {...S} d="M91 89 L104 102" />
        <path className="d" fill="none" stroke="var(--ok)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" d="M73 78 L78 83 L87 73" />
      </g>
    </svg>
  );
}

export function IconShield() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%">
      <path className="d" {...S} d="M60 10 L98 24 V56 C98 82 80 100 60 108 C40 100 22 82 22 56 V24 Z" />
      <g className="pop" style={{ transformOrigin: "60px 66px" }}>
        <rect x="44" y="56" width="32" height="26" rx="6" fill="var(--purple)" />
        <circle cx="60" cy="68" r="4" fill="#fff" />
      </g>
      <path className="d idle-shackle" {...S} strokeWidth={5} d="M50 56 V48 Q50 38 60 38 Q70 38 70 48 V56" />
    </svg>
  );
}

export function IconStore() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%">
      <path className="d" {...S} d="M26 54 V100 H94 V54" />
      <path className="d" {...S} d="M16 46 L26 20 H94 L104 46" />
      <path className="d" {...S} d="M16 46 Q26 58 37 46 Q47 58 58 46 Q68 58 79 46 Q89 58 104 46" />
      <path className="d" {...S} d="M50 100 V76 Q50 70 56 70 H64 Q70 70 70 76 V100" />
      <path className="pop idle-spark" fill="var(--purple)" style={{ transformOrigin: "100px 14px" }}
        d="M100 4 L103 11 L110 14 L103 17 L100 24 L97 17 L90 14 L97 11 Z" />
    </svg>
  );
}
