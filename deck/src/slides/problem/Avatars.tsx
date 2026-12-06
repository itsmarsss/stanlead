// Illustrated people for the problem slide, drawn centred on (0,0) so the slide can place and
// scale them with a <g transform>. Stylised in Stan colours: pale faces, navy hair, purple fields.

type P = { id: string };

// The creator: purple field, long hair in a high bun, lavender top, a small "play" badge.
export function CreatorFace({ id }: P) {
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3E68FF" /><stop offset="1" stopColor="#6D55FF" />
        </linearGradient>
        <clipPath id={`${id}-clip`}><circle r="104" /></clipPath>
      </defs>
      <circle r="104" fill={`url(#${id}-bg)`} />
      <g clipPath={`url(#${id}-clip)`}>
        {/* hair behind the shoulders */}
        <path d="M-46 -22 C-60 30 -58 70 -40 96 L40 96 C58 70 60 30 46 -22 Z" fill="var(--navy)" />
        {/* body */}
        <path d="M-92 120 C-88 64 -54 42 0 42 C54 42 88 64 92 120 Z" fill="var(--lavender)" />
        <path d="M-22 44 C-14 62 14 62 22 44" fill="none" stroke="var(--purple-soft)" strokeWidth="6" strokeLinecap="round" />
        {/* neck + head */}
        <rect x="-13" y="14" width="26" height="34" rx="12" fill="var(--lavender-2)" />
        <ellipse cx="0" cy="-12" rx="38" ry="42" fill="var(--paper)" />
        {/* fringe + bun */}
        <circle cx="0" cy="-70" r="22" fill="var(--navy)" />
        <path d="M-40 -10 C-44 -50 -20 -62 2 -60 C26 -60 44 -46 40 -12 C30 -30 12 -40 -8 -38 C-22 -36 -34 -26 -40 -10 Z" fill="var(--navy)" />
        {/* face */}
        <circle cx="-13" cy="-8" r="4" fill="var(--navy)" /><circle cx="13" cy="-8" r="4" fill="var(--navy)" />
        <path d="M-10 10 C-4 16 4 16 10 10" fill="none" stroke="var(--navy)" strokeWidth="4" strokeLinecap="round" />
        <circle cx="-22" cy="4" r="6" fill="var(--purple-soft)" opacity=".7" /><circle cx="22" cy="4" r="6" fill="var(--purple-soft)" opacity=".7" />
      </g>
      <circle r="104" fill="none" stroke="var(--paper)" strokeWidth="6" />
      {/* creator badge */}
      <g transform="translate(74 70)">
        <circle r="26" fill="var(--paper)" />
        <circle r="20" fill="var(--purple)" />
        <path d="M-6 -9 L10 0 L-6 9 Z" fill="var(--paper)" />
      </g>
    </g>
  );
}

// The partnerships lead: lavender field, short hair, navy blazer over a white collar, a "brand" badge.
export function LeadFace({ id }: P) {
  return (
    <g>
      <defs>
        <clipPath id={`${id}-clip`}><circle r="104" /></clipPath>
      </defs>
      <circle r="104" fill="var(--lavender)" />
      <g clipPath={`url(#${id}-clip)`}>
        <path d="M-92 120 C-88 64 -54 42 0 42 C54 42 88 64 92 120 Z" fill="var(--navy)" />
        <path d="M-20 42 L0 80 L20 42 Z" fill="var(--paper)" />
        <path d="M-20 42 L-2 84 L-30 62 Z M20 42 L2 84 L30 62 Z" fill="var(--purple-dark)" />
        <rect x="-13" y="14" width="26" height="32" rx="12" fill="var(--lavender-2)" />
        <ellipse cx="0" cy="-12" rx="37" ry="41" fill="var(--paper)" />
        <path d="M-38 -12 C-44 -52 -16 -62 4 -60 C30 -58 46 -42 38 -10 C34 -26 22 -34 6 -36 C-12 -30 -26 -30 -38 -12 Z" fill="var(--ink)" />
        <circle cx="-13" cy="-6" r="4" fill="var(--navy)" /><circle cx="13" cy="-6" r="4" fill="var(--navy)" />
        <path d="M-9 12 L9 12" stroke="var(--navy)" strokeWidth="4" strokeLinecap="round" />
      </g>
      <circle r="104" fill="none" stroke="var(--paper)" strokeWidth="6" />
      {/* brand badge: a little storefront */}
      <g transform="translate(74 70)">
        <circle r="26" fill="var(--paper)" />
        <circle r="20" fill="var(--navy)" />
        <path d="M-10 -2 L-10 9 L10 9 L10 -2" fill="none" stroke="var(--paper)" strokeWidth="3" strokeLinejoin="round" />
        <path d="M-12 -2 L-8 -9 L8 -9 L12 -2 Z" fill="var(--paper)" />
      </g>
    </g>
  );
}

// The mutual friend: smaller, purple-soft field, curly top. r = 58.
export function FriendFace({ id }: P) {
  return (
    <g>
      <defs><clipPath id={`${id}-clip`}><circle r="58" /></clipPath></defs>
      <circle r="58" fill="var(--purple)" />
      <g clipPath={`url(#${id}-clip)`}>
        <path d="M-52 70 C-50 38 -30 24 0 24 C30 24 50 38 52 70 Z" fill="var(--mint)" />
        <rect x="-7" y="6" width="14" height="22" rx="7" fill="var(--lavender-2)" />
        <ellipse cx="0" cy="-8" rx="22" ry="24" fill="var(--paper)" />
        <g fill="var(--navy)">
          <circle cx="-16" cy="-28" r="10" /><circle cx="0" cy="-34" r="11" /><circle cx="16" cy="-28" r="10" />
          <circle cx="-22" cy="-16" r="7" /><circle cx="22" cy="-16" r="7" />
        </g>
        <circle cx="-8" cy="-6" r="2.6" fill="var(--navy)" /><circle cx="8" cy="-6" r="2.6" fill="var(--navy)" />
        <path d="M-6 5 C-2 9 2 9 6 5" fill="none" stroke="var(--navy)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
      <circle r="58" fill="none" stroke="var(--paper)" strokeWidth="5" />
    </g>
  );
}

// A DM bubble centred on (0,0): 300 x 92.
export function Bubble({ cls, tone = "live", bare = false }: { cls: string; tone?: "live" | "ghost"; bare?: boolean }) {
  const ghost = tone === "ghost";
  return (
    <g className={cls}>
      <g className="p2-bub-body">
        <rect className="p2-bub-fill" x="-150" y="-46" width="300" height="92" rx="26"
          fill={ghost ? "var(--mist)" : "var(--purple)"} stroke={ghost ? "var(--purple-soft)" : "none"} strokeOpacity={ghost ? 0.45 : 1} strokeWidth="2" />
        <path className="p2-bub-fill" d="M-124 40 L-138 62 L-100 44 Z" fill={ghost ? "var(--mist)" : "var(--purple)"} />
        {!bare && <>
        <text className="p2-bub-k" x="-122" y="-10" fontFamily="var(--mono)" fontSize="19" fontWeight="600"
          letterSpacing="1.5" fill={ghost ? "var(--muted)" : "var(--purple-soft)"}>COLD DM</text>
        <text className="p2-bub-t" x="-122" y="24" fontFamily="var(--sans)" fontSize="27" fontWeight="700"
          fill={ghost ? "var(--muted)" : "var(--paper)"}>Hi! Love your brand…</text>
        </>}
      </g>
    </g>
  );
}
