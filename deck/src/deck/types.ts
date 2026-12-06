import type { ComponentType } from "react";

// Every slide gets the current build step (0 = just arrived) and renders on a 1920x1080 canvas.
export type SlideProps = { step: number };

export type SlideDef = {
  id: string;
  title: string;
  steps: number;                          // build steps, at least 1; → advances a step before the slide
  dark?: boolean;                         // night background (also tints the stage behind it)
  notes: string;                          // what to say; shown in the presenter window
  Slide: ComponentType<SlideProps>;
  Scene?: ComponentType<SlideProps>;      // optional R3F scene, drawn in the one shared canvas behind the slide
};

export type Pos = { slide: number; step: number };
