// The two phases, in order (dev/docs/05-pipeline.md § Runner → Execution).
import type { Step } from "./types";
import { profile } from "./1-profile";
import { spec } from "./2-spec";
import { targets } from "./3-targets";
import { orbit } from "./4-orbit";
import { notes } from "./5-notes";
import { rank } from "./6-rank";
import { messages } from "./7-messages";
import { fallback } from "./8-fallback";

export const PHASE1: Step[] = [profile, spec, targets, orbit];
export const PHASE2: Step[] = [notes, rank, messages, fallback];   // messages and fallback each no-op when not applicable
