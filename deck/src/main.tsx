import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./theme.css";
import { Deck } from "./deck/Deck";
import { Presenter } from "./deck/Presenter";

// Slides measure text when they mount (SplitText splits lines and masks them), so the web
// fonts must be in before the first render: measured with a fallback font, headlines wrap and
// clip differently once the real font arrives. Give up after 3 s rather than show nothing.
const FACES = ["400", "500", "600", "700", "800"].map(w => `${w} 64px "Plus Jakarta Sans"`)
  .concat(['400 32px "JetBrains Mono"', '600 32px "JetBrains Mono"']);
const fontsIn = Promise.all(FACES.map(f => document.fonts.load(f))).then(() => document.fonts.ready);
const timeout = new Promise(r => setTimeout(r, 3000));

const present = new URLSearchParams(location.search).has("present");
Promise.race([fontsIn, timeout]).finally(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>{present ? <Presenter /> : <Deck />}</StrictMode>,
  );
});
