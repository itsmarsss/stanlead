// Deck order. Each slide file default-exports its SlideDef; edit a slide in its own file.
import title from "./01-title";
import problem from "./02-problem";
import recognise from "./03-recognise";
import gate from "./04-gate";
import live from "./05-live";
import card from "./06-card";
import text from "./07-text";
import why from "./08-why";
import close from "./09-close";
import type { SlideDef } from "../deck/types";

export const slides: SlideDef[] = [title, problem, recognise, gate, live, card, text, why, close];
