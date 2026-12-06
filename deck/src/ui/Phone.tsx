import type { CSSProperties, ReactNode } from "react";
import "./phone.css";

// The deck's one phone: a flat, untilted iPhone (thin navy bezel, Dynamic Island, iOS status
// bar, white screen, soft shadow), matching slide 8's look. Everything inside scales with
// `width` through --s (1 at the 430 px reference width), so type sizes in phone.css are the
// on-slide sizes at 430 px. Children fill the whole screen; respect the safe areas with
// var(--ph-top) (status bar) and var(--ph-bottom) (home indicator).
//
//   <Phone width={430}><Messages name="StanLead" initials="SL">…</Messages></Phone>
//
// Animation is the slide's job: the parts carry stable ph-* class names to target.
export const PHONE_REF_W = 430;
export const PHONE_RATIO = 2.04;            // height / width, iPhone 15 Pro

export function Phone({ width = PHONE_REF_W, dark = false, className = "", style, children }:
  { width?: number; dark?: boolean; className?: string; style?: CSSProperties; children?: ReactNode }) {
  const s = width / PHONE_REF_W;
  return (
    <div className={`ph${dark ? " ph-dark" : ""} ${className}`}
      style={{ width, height: Math.round(width * PHONE_RATIO), "--s": s, ...style } as CSSProperties}>
      <div className="ph-screen">
        {children}
        <StatusBar />
        <div className="ph-home" />
      </div>
    </div>
  );
}

function StatusBar() {
  return (
    <div className="ph-status">
      <span className="ph-time">9:41</span>
      <div className="ph-island" />
      <div className="ph-icons">
        <svg viewBox="0 0 18 12" className="ph-signal" aria-hidden>
          <rect x="0" y="8" width="3" height="4" rx=".8" /><rect x="5" y="5.5" width="3" height="6.5" rx=".8" />
          <rect x="10" y="3" width="3" height="9" rx=".8" /><rect x="15" y="0" width="3" height="12" rx=".8" />
        </svg>
        <svg viewBox="0 0 16 12" className="ph-wifi" aria-hidden>
          <path d="M8 2.2c2.3 0 4.4.9 6 2.4l1.1-1.2A10.2 10.2 0 008 .6 10.2 10.2 0 00.9 3.4L2 4.6a8.6 8.6 0 016-2.4z" />
          <path d="M8 5.6c1.4 0 2.6.5 3.6 1.4l1.1-1.2A6.9 6.9 0 008 4a6.9 6.9 0 00-4.7 1.8L4.4 7c1-.9 2.2-1.4 3.6-1.4z" />
          <path d="M8 9a2 2 0 011.3.5L8 11 6.7 9.5A2 2 0 018 9z" />
        </svg>
        <svg viewBox="0 0 27 13" className="ph-battery" aria-hidden>
          <rect x=".5" y=".5" width="23" height="12" rx="3.6" fill="none" strokeWidth="1" />
          <rect x="2.2" y="2.2" width="19.6" height="8.6" rx="2.2" />
          <path d="M25 4.4v4.2a2.2 2.2 0 000-4.2z" />
        </svg>
      </div>
    </div>
  );
}

// ---- iOS Messages ----------------------------------------------------------------------

// A Messages conversation: contact header, a scroll area (.ph-msgs-view > .ph-msgs-inner, which
// the slide translates to scroll), and the compose bar (.ph-field-t holds typed text).
export function Messages({ name, initials, children, className = "" }:
  { name: string; initials: string; children?: ReactNode; className?: string }) {
  return (
    <div className={`ph-msgs ${className}`}>
      <div className="ph-msgs-head">
        <svg viewBox="0 0 12 20" className="ph-back" aria-hidden><path d="M10 2L2 10l8 8" /></svg>
        <div className="ph-contact">
          <div className="ph-ava">{initials}</div>
          <div className="ph-name">{name}<svg viewBox="0 0 8 12" aria-hidden><path d="M2 1.5L6.5 6 2 10.5" /></svg></div>
        </div>
        <svg viewBox="0 0 26 18" className="ph-video" aria-hidden>
          <rect x="1" y="2" width="16" height="14" rx="4" /><path d="M19 7.2l5.4-3.4v10.4L19 10.8z" />
        </svg>
      </div>
      <div className="ph-msgs-view"><div className="ph-msgs-inner">{children}</div></div>
      <div className="ph-compose">
        <div className="ph-plus"><svg viewBox="0 0 16 16" aria-hidden><path d="M8 2v12M2 8h12" /></svg></div>
        <div className="ph-field"><span className="ph-field-t" /><span className="ph-field-ph">iMessage</span>
          <svg viewBox="0 0 12 18" className="ph-mic" aria-hidden><rect x="3" y="1" width="6" height="10" rx="3" /><path d="M1 8.5a5 5 0 0010 0M6 13.5V17" /></svg>
        </div>
      </div>
    </div>
  );
}

// A message bubble. `from="me"` is the iMessage-blue sent bubble on the right; "them" is the
// grey received bubble on the left. `tail` draws the iOS tail (last bubble of a run).
// `typing` adds the typing dots inside, so the slide can grow the dots bubble into the message:
// size .ph-b from the typing size to its natural size while .ph-dots fades out and .ph-b-txt in.
// The dots pulse twice from mount (CSS) and then hold; a slide that reveals typing later should
// pulse the .ph-dots i itself in its timeline.
export function Bubble({ from, tail = true, typing = false, className = "", children }:
  { from: "me" | "them"; tail?: boolean; typing?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={`ph-b ${from}${tail ? " tail" : ""} ${className}`}>
      <div className="ph-b-clip"><div className="ph-b-txt">{children}</div></div>
      {typing && <Dots />}
    </div>
  );
}

const Dots = () => <div className="ph-dots"><i /><i /><i /></div>;

// A standalone typing indicator (received side).
export const Typing = ({ className = "" }: { className?: string }) =>
  <div className={`ph-b them tail ph-typing ${className}`}><Dots /></div>;

// The centred time separator ("Today 9:41 AM").
export const Stamp = ({ day = "Today", time = "9:41 AM", className = "" }: { day?: string; time?: string; className?: string }) =>
  <div className={`ph-stamp ${className}`}><b>{day}</b> {time}</div>;

// "Delivered" under the latest sent bubble.
export const Receipt = ({ children = "Delivered", className = "" }: { children?: ReactNode; className?: string }) =>
  <div className={`ph-receipt ${className}`}>{children}</div>;

// A rich link preview (received): an image or colour band on top, title and site below.
export function LinkPreview({ image, title, site, className = "" }:
  { image: ReactNode; title: ReactNode; site: ReactNode; className?: string }) {
  return (
    <div className={`ph-link ${className}`}>
      <div className="ph-link-img">{image}</div>
      <div className="ph-link-meta"><div className="ph-link-title">{title}</div><div className="ph-link-site">{site}</div></div>
    </div>
  );
}
