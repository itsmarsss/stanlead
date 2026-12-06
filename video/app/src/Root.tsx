import React from "react";
import { Composition, Folder } from "remotion";
import { Cut, cutFrames } from "./compositions/Cut";
import { Thumbnail } from "./compositions/Thumbnail";
import { CUTS, FPS } from "./timeline";
import { GraphCompositions } from "./v2/graph/register";
import { V2UIPreviews } from "./v2/ui/Previews";
import { V2Cuts } from "./v2/edit/register";
import { DeckFilm, deckFrames } from "./deck/DeckFilm";

const CutHero = () => <Cut cutId="Hero" />;
const CutBIP60 = () => <Cut cutId="BIP60" />;
const CutBIP60V = () => <Cut cutId="BIP60Vertical" />;
const CutTeaser = () => <Cut cutId="Teaser15" />;

export const Root: React.FC = () => (
  <>
    <Folder name="Cuts">
      <Composition id="Hero" component={CutHero} durationInFrames={cutFrames("Hero")} fps={FPS} width={CUTS.Hero.width} height={CUTS.Hero.height} />
      <Composition id="BIP60" component={CutBIP60} durationInFrames={cutFrames("BIP60")} fps={FPS} width={CUTS.BIP60.width} height={CUTS.BIP60.height} />
      <Composition id="BIP60Vertical" component={CutBIP60V} durationInFrames={cutFrames("BIP60Vertical")} fps={FPS} width={CUTS.BIP60Vertical.width} height={CUTS.BIP60Vertical.height} />
      <Composition id="Teaser15" component={CutTeaser} durationInFrames={cutFrames("Teaser15")} fps={FPS} width={CUTS.Teaser15.width} height={CUTS.Teaser15.height} />
    </Folder>
    <Composition id="Thumbnail" component={Thumbnail} durationInFrames={1} fps={FPS} width={1280} height={720} />
    <GraphCompositions />
    <V2UIPreviews />
    <V2Cuts />
    <Composition id="DeckFilm" component={DeckFilm} durationInFrames={deckFrames()} fps={30} width={1920} height={1080} />
  </>
);
