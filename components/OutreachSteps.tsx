"use client";
// The outreach in three steps, so it's always clear who sends what to whom and what comes back:
// you ask B (your message + the Path Card link) → B vouches on the card and forwards the note
// and D's link → D opens the card (your goal, the chain, B's vouch) and can book a call.
// A direct path (you already know D) is one step: your opener to D.
type Step = { who: string; does: string };

export function OutreachSteps({ bName, dName, cardMade }: { bName?: string; dName: string; cardMade: boolean }) {
  const steps: Step[] = bName ? [
    { who: "You", does: cardMade ? `Send ${bName} your ask and the card link` : `Send ${bName} your ask and a Path Card` },
    { who: bName, does: `Vouches, then forwards it to ${dName}` },
    { who: dName, does: "Opens the card and can book a call" },
  ] : [
    { who: "You", does: `Send ${dName} your opener` },
  ];
  return (
    <ol className="outreach" aria-label="How the intro happens">
      {steps.map((st, i) => (
        <li key={i} className="outreach-step">
          <span className="outreach-n" aria-hidden>{i + 1}</span>
          <span className="min-w-0">
            <span className="outreach-who">{st.who}</span>
            <span className="outreach-does">{st.does}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
