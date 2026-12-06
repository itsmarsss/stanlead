// Five small animated icons for the "Why Bridge" cards. Each is a 120x120 SVG drawn in strokes.
// Classes: .d = path drawn with DrawSVG on entry, .pop = scaled in on entry, .idle-* = looped
// idle motion (started outside the step timeline, so it never fights the build).
const S = { fill: "none", stroke: "var(--purple)", strokeWidth: 6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function IconProof() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%">
      <path className="d" {...S} d="M24 62 C24 44 32 36 46 32" />
      <circle className="pop" cx="34" cy="62" r="11" fill="var(--purple)" />
      <path className="d" {...S} d="M54 62 C54 44 62 36 76 32" />
      <circle className="pop" cx="64" cy="62" r="11" fill="var(--purple)" />
      <g className="pop idle-seal" style={{ transformOrigin: "86px 86px" }}>
        <circle cx="86" cy="86" r="22" fill="var(--ok)" />
        <path className="d" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"
          d="M76 86 L83 93 L97 78" />
      </g>
    </svg>
  );
}

export function IconLive() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%">
      <path className="d" {...S} d="M8 66 H32 L40 46 L52 90 L64 28 L74 66 H96" />
      <circle className="idle-ring" cx="100" cy="66" r="9" fill="none" stroke="var(--ok)" strokeWidth="3"
        style={{ transformOrigin: "100px 66px" }} />
      <circle className="pop" cx="100" cy="66" r="8" fill="var(--ok)" style={{ transformOrigin: "100px 66px" }} />
    </svg>
  );
}

export function IconPhone() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%">
      <g className="idle-buzz" style={{ transformOrigin: "60px 60px" }}>
        <rect className="d" {...S} x="36" y="14" width="48" height="92" rx="11" />
        <path className="d" {...S} strokeWidth={4} d="M54 24 H66" />
        <rect className="pop" x="43" y="40" width="30" height="16" rx="7" fill="var(--purple-soft)" style={{ transformOrigin: "43px 48px" }} />
        <rect className="pop" x="47" y="62" width="30" height="16" rx="7" fill="var(--purple)" style={{ transformOrigin: "77px 70px" }} />
      </g>
      <path className="d idle-arc" {...S} strokeWidth={5} d="M24 44 Q16 60 24 76" />
      <path className="d idle-arc" {...S} strokeWidth={5} d="M96 44 Q104 60 96 76" />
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

export function IconEye() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%" style={{ overflow: "visible" }}>
      <circle className="idle-ripple" cx="60" cy="60" r="24" fill="none" stroke="var(--purple-soft)" strokeWidth="3" style={{ transformOrigin: "60px 60px" }} />
      <circle className="idle-ripple" cx="60" cy="60" r="24" fill="none" stroke="var(--purple-soft)" strokeWidth="3" style={{ transformOrigin: "60px 60px" }} />
      <path className="d" {...S} d="M10 60 C32 28 88 28 110 60 C88 92 32 92 10 60 Z" />
      <circle className="pop" cx="60" cy="60" r="17" fill="var(--purple)" style={{ transformOrigin: "60px 60px" }} />
      <circle className="pop" cx="60" cy="60" r="7" fill="var(--night)" style={{ transformOrigin: "60px 60px" }} />
      <circle className="pop" cx="66" cy="54" r="3.5" fill="#fff" style={{ transformOrigin: "66px 54px" }} />
    </svg>
  );
}
