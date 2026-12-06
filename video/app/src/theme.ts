import { loadFont } from "@remotion/google-fonts/PlusJakartaSans";
import { Easing } from "remotion";

export const { fontFamily } = loadFont("normal", {
  weights: ["400", "500", "600", "700", "800"],
  subsets: ["latin"],
});

export const C = {
  purple: "#6355FF",
  purpleDeep: "#4B3FE0",
  navy: "#131F60",
  navyDeep: "#0B1340",
  ink: "#0A0F2E",
  mint: "#30FFB4",
  mist: "#F2F4F8",
  white: "#FFFFFF",
  // the app's own UI tokens (app/globals.css), for UI-adjacent pieces
  appInk: "#222222",
  appMuted: "#6A6A6A",
  appLine: "#EBEBEB",
} as const;

// cards.html's --ease: cubic-bezier(.2,.8,.2,1). Entrances ease out; camera moves ease in-out.
export const EASE_OUT = Easing.bezier(0.2, 0.8, 0.2, 1);
export const EASE_IN_OUT = Easing.bezier(0.65, 0, 0.35, 1);
export const EASE_CAMERA = Easing.bezier(0.45, 0, 0.15, 1);

export const FONT = `${fontFamily}, system-ui, sans-serif`;
