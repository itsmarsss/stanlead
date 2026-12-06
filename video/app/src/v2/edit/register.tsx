// The v2 film cuts (HeroV2, BIP60V2, Teaser15V2). Appended to Root.tsx as <V2Cuts />.
import React from "react";
import { Composition, Folder } from "remotion";
import { FPS, V2CUTS } from "./beats";
import { Film, v2Frames } from "./Film";

const Hero = () => <Film cutId="HeroV2" />;
const Bip = () => <Film cutId="BIP60V2" />;
const Teaser = () => <Film cutId="Teaser15V2" />;

export const V2Cuts: React.FC = () => (
  <Folder name="V2-Cuts">
    <Composition id="HeroV2" component={Hero} durationInFrames={v2Frames("HeroV2")} fps={FPS} width={V2CUTS.HeroV2.width} height={V2CUTS.HeroV2.height} />
    <Composition id="BIP60V2" component={Bip} durationInFrames={v2Frames("BIP60V2")} fps={FPS} width={V2CUTS.BIP60V2.width} height={V2CUTS.BIP60V2.height} />
    <Composition id="Teaser15V2" component={Teaser} durationInFrames={v2Frames("Teaser15V2")} fps={FPS} width={V2CUTS.Teaser15V2.width} height={V2CUTS.Teaser15V2.height} />
  </Folder>
);
