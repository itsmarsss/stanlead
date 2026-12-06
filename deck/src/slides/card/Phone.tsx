import type { CSSProperties } from "react";
import { A, B, D, goal, initials, receipts, storeChip, toD, vouchDate } from "./data";

// Deterministic "random" so every render (and every step back) is identical.
export function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

export const SPARK_COLORS = ["#6355FF", "#3E68FF", "#B5BCFF", "#30FFB4", "#4D3DF2", "#131F60"];

export function Sparks({ n, cls, seed }: { n: number; cls: string; seed: number }) {
  const r = rng(seed);
  return <>{Array.from({ length: n }, (_, i) => {
    const round = r() > 0.55;
    const size = 8 + r() * 10;
    return <i key={i} className={`pc-spark ${cls}`} style={{ background: SPARK_COLORS[i % SPARK_COLORS.length], width: size, height: round ? size : size * 0.45,
      borderRadius: round ? "50%" : 2, marginLeft: -size / 2, marginTop: -size / 2 }} />;
  })}</>;
}

function Wave({ n = 30, seed = 7, past = 0 }: { n?: number; seed?: number; past?: number }) {
  const r = rng(seed);
  return (
    <div className="pc-wave">
      {Array.from({ length: n }, (_, i) => {
        const env = Math.sin((i / (n - 1)) * Math.PI) * 0.6 + 0.4;
        const h = Math.max(0.14, env * (0.35 + r() * 0.65));
        return <span key={i} className={i < past * n ? "past" : ""}
          style={{ "--h": h.toFixed(2), "--d": `${(0.28 + r() * 0.3).toFixed(2)}s`, "--dl": `${(-r()).toFixed(2)}s` } as CSSProperties} />;
      })}
    </div>
  );
}

const Check = ({ c = "currentColor" }: { c?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
const Play = () => <svg viewBox="0 0 16 16" fill="#fff"><path d="M3 1.8v12.4c0 .8.9 1.3 1.6.9l10-6.2a1 1 0 000-1.8l-10-6.2C3.9.5 3 1 3 1.8z" /></svg>;

function Status() {
  return (
    <div className="pc-status">
      <span>9:41</span>
      <div className="pc-island" />
      <div className="pc-bars"><span style={{ height: 5 }} /><span style={{ height: 8 }} /><span style={{ height: 11 }} /><span style={{ height: 13 }} /></div>
    </div>
  );
}

function AppBar() {
  return <div className="pc-app pc-fi"><span className="pc-brand"><i />Bridge</span><small>Path Card</small></div>;
}

// Front: the card as Jordan (the friend in the middle) opens it.
export function Front() {
  return (
    <div className="pc-phone front">
      <div className="pc-screen">
        <Status />
        <div className="pc-body">
          <AppBar />
          <div className="pc-title pc-fi">{A.name} is asking for an intro to {D.name} <span>({D.org})</span></div>
          <div className="pc-sec pc-fi" style={{ marginBottom: -8 }}>How you're connected</div>
          <div className="pc-panel pc-fi">
            <div className="pc-node">
              <div className="pc-rail-col"><div className="pc-av k">{initials(A.name)}</div><div className="pc-link pc-link1" /></div>
              <div style={{ flex: 1 }}>
                <div className="pc-nm">{A.name}<span className="pc-you-slot"><span className="pc-you pc-you-a">you</span></span></div>
                <div className="pc-sub">{A.about}</div>
                <div className="pc-hop"><span className="pc-chip mine pc-chip-in">She knows {B.first}</span></div>
              </div>
            </div>
            <div className="pc-node">
              <div className="pc-rail-col"><div className="pc-av">{initials(B.name)}</div><div className="pc-link pc-link2" /></div>
              <div style={{ flex: 1 }}>
                <div className="pc-nm">{B.name}<span className="pc-you-slot"><span className="pc-you pc-you-b">you</span></span></div>
                <div className="pc-sub">{B.headline}</div>
                <div className="pc-hop">{receipts.map(d => <span key={d} className="pc-chip ok pc-chip-in"><b>✓</b>{d}</span>)}</div>
              </div>
            </div>
            <div className="pc-node">
              <div className="pc-rail-col"><div className="pc-av d">{initials(D.name)}</div></div>
              <div style={{ flex: 1 }}>
                <div className="pc-nm">{D.name}</div>
                <div className="pc-sub">{D.headline}<br />{D.org}</div>
              </div>
            </div>
          </div>
          <div className="pc-answer pc-fi">
            <div className="pc-levels">
              <div className="pc-sec">Your answer</div>
              <div className="pc-lv pc-lv-intro"><i className="pc-lv-on" /><b>Intro</b><span>I'll introduce them</span></div>
              <div className="pc-lv pc-lv-x"><b>Mention me</b><span>They can use my name</span></div>
              <div className="pc-lv pc-lv-x"><b>Advice only</b><span>Tips, no intro</span></div>
              <div className="pc-lv pc-lv-x"><b>Not now</b><span>I'd rather not</span></div>
            </div>
            <div className="pc-voice">
              <div className="pc-sec">Intro + your voice</div>
              <div className="pc-player playing">
                <div className="pc-play"><Play /></div>
                <Wave seed={11} />
                <span className="pc-time">0:08</span>
              </div>
              <div className="pc-rec"><i />{B.first}'s voice note, for {D.first}</div>
              <div className="pc-vline pc-sent"><b>✓</b>Sent: Intro + voice note</div>
            </div>
          </div>
        </div>
        <div className="pc-sheen" />
        <div className="pc-cursor pc-cursor-f" />
      </div>
    </div>
  );
}

// Back: the brand's view (Maya at Glow Recipe).
export function Back() {
  return (
    <div className="pc-phone back">
      <div className="pc-screen">
        <Status />
        <div className="pc-body">
          <AppBar />
          <div className="pc-mini pc-bi">
            {["Found", "Confirmed", "Vouched", "Accepted"].map((l, i) => (
              <div key={l}><i className={i === 2 ? "cur" : ""}>{i < 3 ? "✓" : 4}{i === 3 && <i className="pc-mini-acc">✓</i>}</i>{l}</div>
            ))}
          </div>
          <div className="pc-bi">
            <div className="pc-title">{A.name} would like to talk with you</div>
            <div className="pc-sub" style={{ fontSize: 15, marginTop: 4, color: "var(--navy)" }}>about <b>{goal}</b>.</div>
          </div>
          <div className="pc-bi" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="pc-sec">How you're connected</div>
            <div className="pc-panel">
              <div className="pc-hchain">
                <div className="pc-hn"><div className="pc-av k">{initials(A.name)}</div>{A.first}<small>creator</small></div>
                <div className="pc-hl"><span className="pc-chip mine">knows</span></div>
                <div className="pc-hn"><div className="pc-av">{initials(B.name)}</div>{B.first}<small>vouched</small></div>
                <div className="pc-hl"><span className="pc-chip ok"><b>✓</b>2 sources</span></div>
                <div className="pc-hn"><div className="pc-av d">{initials(D.name)}</div>You<small>{D.org}</small></div>
              </div>
              <div style={{ height: 22 }} />
            </div>
          </div>
          <div className="pc-bi" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="pc-sec">{B.first}'s voice</div>
            <div className="pc-player playing">
              <div className="pc-play"><Play /></div>
              <Wave seed={11} past={0.4} />
              <span className="pc-time">0:08</span>
            </div>
            <div className="pc-vline"><b>✓</b>{B.name} vouched for {A.first} on {vouchDate}.</div>
          </div>
          <div className="pc-bi" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="pc-sec">{A.first}'s note to you</div>
            <div className="pc-quote"><span>{toD}</span></div>
          </div>
        </div>
        <div className="pc-dock pc-bi">
          <div className="pc-book">
            <i className="pc-ripple" />
            <span className="todo">Book a call with {A.first}</span>
            <span className="done"><span style={{ width: 24, height: 24, display: "inline-grid" }}><Check /></span>Booked with {A.first}</span>
            <div className="pc-burst"><Sparks n={18} cls="pc-bspark" seed={5} /></div>
          </div>
          <div className="pc-url">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="3" y="7" width="10" height="7" rx="2" /><path d="M5.5 7V5a2.5 2.5 0 015 0v2" /></svg>
            {storeChip}
          </div>
        </div>
        <div className="pc-sheen" />
        <div className="pc-cursor pc-cursor-b" />
      </div>
    </div>
  );
}

export { Check };
