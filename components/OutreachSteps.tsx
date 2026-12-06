"use client";
// The outreach in three steps, so it's always clear who sends what to whom and what comes back:
// you ask B (your message + the Path Card link) → B vouches on the card and forwards the note
// and D's link → D opens the card (your goal, the chain, B's vouch) and can book a call.
// A direct path (you already know D) is one step: your opener to D.
import { Fragment } from "react";

type Step = { who: string; does: string; gets: string };

export function OutreachSteps({ bName, dName, cardMade }: { bName?: string; dName: string; cardMade: boolean }) {
  const steps: Step[] = bName ? [
    { who: "You", does: `Send ${bName} your ask and the Path Card link.`, gets: cardMade ? "Card ready: copy its link below." : "Make the card below to get the link." },
    { who: bName, does: `Picks how far they'll vouch, can add a voice note, then forwards the note and ${dName}'s link.`, gets: "You see their answer on the card's ladder." },
    { who: dName, does: `Opens the card: your goal, how you're linked, ${bName}'s vouch and your opener.`, gets: "They can book a call with you." },
  ] : [
    { who: "You", does: `Send ${dName} your opener.`, gets: "Your talking points sit next to it." },
  ];
  return (
    <ol className="outreach" aria-label="How the intro happens">
      {steps.map((st, i) => (
        <Fragment key={i}>
          <li className="outreach-step">
            <span className="outreach-n" aria-hidden>{i + 1}</span>
            <span className="outreach-who">{st.who}</span>
            <span className="outreach-does">{st.does}</span>
            <span className="outreach-gets">{st.gets}</span>
          </li>
        </Fragment>
      ))}
    </ol>
  );
}
