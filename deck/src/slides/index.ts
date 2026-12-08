// Deck order. Each slide file default-exports its SlideDef; edit a slide in its own file.
// Story: hook → problem → how it works (the brief's three parts) → what to say, in her voice →
// the gate → proof → live demo → what travels → text it → how it's built → built to work live → why it's hard to
// copy → close.
import title from "./01-title";
import problem from "./02-problem";
import recognise from "./03-recognise";
import voice from "./03b-voice";
import gate from "./04-gate";
import proof from "./04b-proof";
import live from "./05-live";
import card from "./06-card";
import text from "./07-text";
import chat from "./07a-chat";
import architecture from "./07b-architecture";
import moat from "./08-why";
import close from "./09-close";
import engineered from "./07c-engineered";
import type { SlideDef } from "../deck/types";

export const slides: SlideDef[] = [title, problem, recognise, voice, gate, proof, live, card, text, chat, architecture, engineered, moat, close];
