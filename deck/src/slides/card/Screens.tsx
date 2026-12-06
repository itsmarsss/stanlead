// The two Path Card pages inside the shared flat phone: Jordan's (the friend) and Maya's (the
// brand). A third layer holds the things that travel between them: Jordan's Intro, which becomes
// a voice-note message, and the fingertip. Positions are measured by the slide at build time.
import { A, B, D, initials, receipts, storeChip, toD } from "./data";

// Deterministic bar heights for the voice note.
function bars(n: number, seed: number) {
  let s = seed;
  const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  return Array.from({ length: n }, (_, i) => Math.max(0.18, (Math.sin((i / (n - 1)) * Math.PI) * 0.55 + 0.45) * (0.4 + r() * 0.6)));
}
const WAVE = bars(22, 11);

const Play = () => <svg viewBox="0 0 16 16" aria-hidden><path d="M4 2.2v11.6c0 .7.8 1.2 1.4.8l9-5.8a1 1 0 000-1.6l-9-5.8C4.8 1 4 1.5 4 2.2z" /></svg>;

function Row({ name, sub, tone }: { name: string; sub: string; tone: "a" | "b" | "d" }) {
  return (
    <div className="pc-row">
      <div className={`pc-av ${tone}`}>{initials(name)}</div>
      <div><div className="pc-nm">{name}</div><div className="pc-sub">{sub}</div></div>
    </div>
  );
}

const Hop = ({ children }: { children: string }) => <div className="pc-hop"><i /><span>{children}</span></div>;

export function JordanScreen() {
  return (
    <div className="pc-scr pc-j">
      <div className="pc-top">Path Card</div>
      <div className="pc-title">{`${A.first} asks you for an intro to ${D.first}`}</div>
      <div className="pc-path">
        <Row name={A.name} sub="Creator · 40k on YouTube" tone="a" />
        <Hop>Friends</Hop>
        <Row name={B.name} sub="You" tone="b" />
        <Hop>{`Worked together · ${receipts.length} sources`}</Hop>
        <Row name={D.name} sub={D.org ?? ""} tone="d" />
      </div>
      <div className="pc-ans">
        <div className="pc-lab pc-ans-lab">Your answer</div>
        <div className="pc-opts">
          <div className="pc-opt pc-opt-intro">Intro</div>
          <div className="pc-opt pc-opt-x">Mention me</div>
          <div className="pc-opt pc-opt-x">Advice only</div>
          <div className="pc-opt pc-opt-x">Not now</div>
        </div>
        <div className="pc-slot pc-j-slot" />
        <div className="pc-sent">Sent with your voice note</div>
      </div>
    </div>
  );
}

export function MayaScreen() {
  return (
    <div className="pc-scr pc-m">
      <div className="pc-top">Path Card</div>
      <div className="pc-title">{`${A.name} would like to talk with you`}</div>
      <div className="pc-route"><b>{A.first} → {B.first} → you</b><span>{receipts.length} public sources</span></div>
      <div className="pc-lab">{B.first}'s voice</div>
      <div className="pc-slot pc-m-slot" />
      <div className="pc-lab">{A.first}'s note</div>
      <div className="pc-note">{toD}</div>
      <div className="pc-dock">
        <div className="pc-book"><span className="todo">Book a call with {A.first}</span><span className="done">Opening {A.first}'s Stan page…</span></div>
        <div className="pc-url">{storeChip}</div>
      </div>
    </div>
  );
}

// The Intro option that becomes a message: it starts as a copy of the selected option and ends as
// a voice-note bubble.
export function Traveller() {
  return (
    <div className="pc-bub">
      <div className="pc-bub-opt">Intro</div>
      <div className="pc-bub-voice">
        <span className="pc-play"><Play /></span>
        <span className="pc-wave">{WAVE.map((h, i) => <i key={i} style={{ height: `${Math.round(h * 100)}%` }} />)}</span>
        <span className="pc-dur">0:08</span>
      </div>
    </div>
  );
}
