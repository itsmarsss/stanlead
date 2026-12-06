import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./theme.css";
import { Deck } from "./deck/Deck";
import { Presenter } from "./deck/Presenter";

const present = new URLSearchParams(location.search).has("present");
createRoot(document.getElementById("root")!).render(
  <StrictMode>{present ? <Presenter /> : <Deck />}</StrictMode>,
);
