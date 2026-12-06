"use client";
// Bridge's guide, drawn as a simple toon character (D34): one ink outline, flat fills, a
// halftone ground shadow. It breathes and blinks, flaps its mouth while a line types out, and
// waves when a new question starts (`emote`). All of it stops under reduced motion.

export function Npc({ talking, emote, className = "" }: { talking: boolean; emote: number; className?: string }) {
  return (
    <svg viewBox="0 0 240 330" className={`npc ${talking ? "talking" : ""} ${className}`} aria-hidden>
      <defs>
        <pattern id="npc-dots" width="9" height="9" patternUnits="userSpaceOnUse">
          <circle cx="4.5" cy="4.5" r="2.6" fill="var(--ink)" />
        </pattern>
        <radialGradient id="npc-fade"><stop offset="0.35" stopColor="#fff" /><stop offset="1" stopColor="#000" /></radialGradient>
        <mask id="npc-shadow-mask"><ellipse cx="120" cy="312" rx="96" ry="16" fill="url(#npc-fade)" /></mask>
      </defs>
      <ellipse cx="120" cy="312" rx="96" ry="16" fill="url(#npc-dots)" mask="url(#npc-shadow-mask)" opacity=".55" />
      <g className="npc-body">
        {/* Waving arm, behind the body. Re-keyed on every new question so the wave replays. */}
        <g key={emote} className="npc-arm" style={{ transformOrigin: "176px 222px" }}>
          <path d="M170 226 C196 206 204 178 206 156" fill="none" stroke="var(--ink)" strokeWidth="26" strokeLinecap="round" />
          <path d="M170 226 C196 206 204 178 206 156" fill="none" stroke="var(--accent)" strokeWidth="16" strokeLinecap="round" />
          <circle cx="207" cy="146" r="15" fill="#F6C9A4" stroke="var(--ink)" strokeWidth="5" />
        </g>
        {/* Hoodie with the Bridge arch on it. */}
        <path d="M54 318 C50 262 70 214 120 210 C170 214 190 262 186 318 Z" fill="var(--accent)" stroke="var(--ink)" strokeWidth="5" strokeLinejoin="round" />
        <path d="M100 216 C104 236 136 236 140 216" fill="none" stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" />
        <path d="M100 286c5-16 11-24 20-24s15 8 20 24" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
        <circle cx="100" cy="288" r="5" fill="#fff" /><circle cx="140" cy="288" r="5" fill="#fff" />
        <path d="M74 252 C78 276 76 296 72 318" fill="none" stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" />
        {/* Head. */}
        <g className="npc-head" style={{ transformOrigin: "120px 200px" }}>
          <rect x="106" y="178" width="28" height="34" rx="10" fill="#F6C9A4" stroke="var(--ink)" strokeWidth="5" />
          <circle cx="58" cy="130" r="14" fill="#F6C9A4" stroke="var(--ink)" strokeWidth="5" />
          <circle cx="182" cy="130" r="14" fill="#F6C9A4" stroke="var(--ink)" strokeWidth="5" />
          <ellipse cx="120" cy="124" rx="64" ry="68" fill="#F6C9A4" stroke="var(--ink)" strokeWidth="5" />
          {/* Hair: a big swoop with a bun. */}
          <circle cx="120" cy="40" r="22" fill="#2B2440" stroke="var(--ink)" strokeWidth="5" />
          <path d="M56 122 C46 64 88 46 122 50 C164 52 196 76 184 124 C170 98 150 86 124 84 C104 96 82 104 56 122 Z" fill="#2B2440" stroke="var(--ink)" strokeWidth="5" strokeLinejoin="round" />
          <path d="M130 62 C146 66 160 74 168 88" fill="none" stroke="#4A4166" strokeWidth="5" strokeLinecap="round" />
          {/* Face. */}
          <g className="npc-eyes" style={{ transformOrigin: "120px 128px" }}>
            <ellipse cx="97" cy="128" rx="6.5" ry="9.5" fill="var(--ink)" />
            <ellipse cx="143" cy="128" rx="6.5" ry="9.5" fill="var(--ink)" />
            <circle cx="99" cy="124" r="2.2" fill="#fff" /><circle cx="145" cy="124" r="2.2" fill="#fff" />
          </g>
          <path d="M84 110 Q96 104 106 110 M134 110 Q144 104 156 110" fill="none" stroke="var(--ink)" strokeWidth="4.5" strokeLinecap="round" />
          <ellipse cx="80" cy="150" rx="11" ry="7" fill="#F29BAF" opacity=".8" />
          <ellipse cx="160" cy="150" rx="11" ry="7" fill="#F29BAF" opacity=".8" />
          <path className="npc-smile" d="M104 156 Q120 170 136 156" fill="none" stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" />
          <g className="npc-mouth" style={{ transformOrigin: "120px 160px" }}>
            <path d="M104 154 Q120 154 136 154 Q134 176 120 177 Q106 176 104 154 Z" fill="#7A1F3D" stroke="var(--ink)" strokeWidth="4.5" strokeLinejoin="round" />
            <path d="M111 170 Q120 164 129 170" fill="none" stroke="#F29BAF" strokeWidth="4" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </svg>
  );
}
