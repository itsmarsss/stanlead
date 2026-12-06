// The diagram's idle flow: packets moving along the edges, looping, for whatever the current
// build step shows. Separate from the step timeline (which owns entrances): this only touches
// packets (.a-pk), chip glows (.a-glow), the gate flash and the results flash, never an element
// the step timeline animates. Rebuilt on every step change; nothing runs under reduced motion.
import { gsap } from "../../deck/timeline";
import { P, chipT } from "./geo";

const MINT = "var(--mint)", SOFT = "var(--purple-soft)", NO = "var(--no)";

export function buildIdle(q: (s: string) => Element[], step: number): gsap.core.Timeline {
  const pk = q(".a-pk");
  gsap.set(pk, { opacity: 0, x: -100, y: -100, scale: 1 });
  const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.5, delay: 1.3, defaults: { ease: "none" } });

  const along = (el: Element, path: string, duration: number, at: gsap.Position) =>
    tl.to(el, { motionPath: { path }, duration }, at);
  const show = (el: Element, fill: string, at: gsap.Position) =>
    tl.set(el, { fill, opacity: 1, scale: 1 }, at);
  const hide = (el: Element, at: gsap.Position) => tl.to(el, { opacity: 0, scale: 0.4, duration: 0.25 }, at);
  const flash = (sel: string, at: gsap.Position) =>
    tl.fromTo(q(sel), { opacity: 0 }, { opacity: 1, duration: 0.18, yoyo: true, repeat: 1, ease: "sine.inOut" }, at);
  const glowRow = (row: 0 | 1, start: number, dur: number) => {
    for (let k = 0; k < 4; k++) flash(`.a-chip-${row * 4 + k} .a-glow`, start + chipT(k) * dur - 0.12);
  };

  if (step === 0) {
    const a = pk[0];
    show(a, SOFT, 0);
    along(a, P.in, 0.6, 0);
    along(a, P.outA, 0.55, ">");
    tl.set(a, { fill: MINT }, ">");
    along(a, P.outB, 0.4, ">");
    hide(a, ">");
    flash(".a-res-flash", "<");
    tl.to({}, { duration: 0.6 });
  } else if (step === 1) {
    const a = pk[0];
    show(a, SOFT, 0);
    along(a, P.in, 0.5, 0);
    hide(a, 0.45);
    // Phase 1 runs on its own (the chips light in turn, the glow is the packet)…
    glowRow(0, 0.55, 1.5);
    // …phase 2 waits for the user's taps.
    glowRow(1, 2.6, 1.5);
    show(pk[3], MINT, 4.2);
    along(pk[3], P.outA, 0.45, 4.2);
    along(pk[3], P.outB, 0.4, ">");
    hide(pk[3], ">");
    flash(".a-res-flash", "<");
    tl.to({}, { duration: 0.5 });
  } else {
    // Proposals hit the gate; most bounce off, a few pass. At s3 the passes fan out.
    const fate = [false, true, false, false, true, false];
    fate.forEach((pass, i) => {
      const el = pk[i], at = i * 0.55;
      show(el, SOFT, at);
      along(el, P.prop[i % 3], 0.7, at);
      flash(".a-gate-flash", at + 0.62);
      if (pass) {
        tl.set(el, { fill: MINT }, at + 0.7);
        along(el, step >= 3 ? P.fan[(i === 1 ? 0 : 2)] : P.outB, 0.5, at + 0.7);
        hide(el, at + 1.15);
        flash(step >= 3 ? `.a-out-${i === 1 ? 0 : 2} .a-out-flash` : ".a-res-flash", at + 1.15);
      } else {
        tl.set(el, { fill: NO }, at + 0.7);
        tl.to(el, { x: "-=46", y: "+=64", opacity: 0, scale: 0.5, duration: 0.6, ease: "power2.in" }, at + 0.7);
      }
    });
    if (step >= 3) {
      // Text StanLead gets results too, and the user's taps loop back into phase 2.
      flash(".a-out-1 .a-out-flash", 1.7);
      const t = pk[6];
      show(t, SOFT, 2.4);
      along(t, P.loop, 1.3, 2.4);
      hide(t, 3.65);
      glowRow(1, 3.7, 1.2);
    }
    tl.to({}, { duration: 0.4 });
  }
  return tl;
}
