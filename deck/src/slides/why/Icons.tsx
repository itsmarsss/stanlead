// Four hairline line icons for the moat cards (120x120 viewBox, strokes only). Every path has
// class "d" and is drawn once with DrawSVG when its card enters. No fills, no loops.
const S = { fill: "none", stroke: "var(--navy)", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function IconLayers() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%">
      <path className="d" {...S} d="M60 22 L104 40 L60 58 L16 40 Z" />
      <path className="d" {...S} d="M16 60 L60 78 L104 60" />
      <path className="d" {...S} d="M16 80 L60 98 L104 80" />
    </svg>
  );
}

export function IconAudit() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%">
      <path className="d" {...S} d="M28 12 H70 L88 30 V108 H28 Z" />
      <path className="d" {...S} d="M70 12 V30 H88" />
      <path className="d" {...S} d="M40 48 H74 M40 62 H66 M40 76 H56" />
      <circle className="d" {...S} cx="78" cy="84" r="13" />
      <path className="d" {...S} d="M87 93 L100 106" />
    </svg>
  );
}

export function IconShield() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%">
      <path className="d" {...S} d="M60 10 L98 24 V56 C98 82 80 100 60 108 C40 100 22 82 22 56 V24 Z" />
      <rect className="d" {...S} x="44" y="56" width="32" height="26" rx="5" />
      <path className="d" {...S} d="M50 56 V48 Q50 38 60 38 Q70 38 70 48 V56" />
    </svg>
  );
}

export function IconStore() {
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%">
      <path className="d" {...S} d="M26 54 V100 H94 V54" />
      <path className="d" {...S} d="M16 46 L26 20 H94 L104 46" />
      <path className="d" {...S} d="M16 46 Q26 58 37 46 Q47 58 58 46 Q68 58 79 46 Q89 58 104 46" />
      <path className="d" {...S} d="M50 100 V74 H70 V100" />
    </svg>
  );
}
