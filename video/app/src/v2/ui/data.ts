// The product shots' data, derived from the single story module (src/story/run.ts): StanLead's
// fictional fixture world (Kay Brooks → Jordan Park → Maya Lee) with brand renames applied.
import { CREATOR, GOAL, MESSAGES, ORBIT as S_ORBIT, PATH as S_PATH, PATH_CARD, REAL_NUMBERS, REJECTED as S_REJ, TARGETS as S_TARGETS, displayName } from "../../story/run";

export const RUN = {
  goal: GOAL.text,
  goalTyped: GOAL.typed,
  me: { name: CREATOR.name, about: CREATOR.about, store: CREATOR.store },
};

export type TargetRow = { id: string; name: string; role: string; org: string; fit: number };
export const TARGETS: TargetRow[] = S_TARGETS.map(t => ({ id: t.id, name: t.name, role: t.role, org: t.org, fit: t.fit }));

const staleIdx = Math.max(0, S_TARGETS.findIndex(t => t.stale));
const st = S_TARGETS[staleIdx].stale ?? { source: "Their own post", reason: "Their own post says they moved on in March.", highlight: "moved on in March", domain: "linkedin.example", stamp: "Moved on" };
export const STALE = { index: staleIdx, source: st.source, reason: st.reason, highlight: st.highlight, domain: st.domain, stamp: st.stamp };

export const REJECTED = { ...S_REJ, from: displayName(S_REJ.from), to: displayName(S_REJ.to) };

const hop2 = S_PATH.hops[1] as { receipt: { quote: string; chip: string; domain: string } };
export const PATH = {
  nodes: [
    { name: CREATOR.name, sub: CREATOR.about, you: true },
    { name: displayName("jordan-park"), sub: "Beauty creator" },
    { name: displayName("maya-lee"), sub: `${S_TARGETS[0].role} · ${S_TARGETS[0].org}` },
  ],
  hop1: S_PATH.hops[0].label,
  receipt: hop2.receipt.quote,
  receiptChip: hop2.receipt.chip,
  why: S_PATH.why,
};

const sp = MESSAGES.talkingPoints.withD[0];
export const MESSAGE = {
  toB: MESSAGES.toB,
  sourced: MESSAGES.sourced,
  sourcedPoint: sp.point,
  sourcedChip: sp.domain ?? "source",
  toD: MESSAGES.toD,
  learnedFrom: MESSAGES.learnedFrom,
};

export const ORBIT = S_ORBIT.filter(o => o.id !== "hana-mori").map(o => ({ name: o.name, label: o.label, ring: o.ring === "linked" ? 0 : 1 }));

export const CARD = PATH_CARD;
export const LIVE = REAL_NUMBERS;
export const CREATOR_INFO = CREATOR;
