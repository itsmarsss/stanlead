// Graph-space compositions, appended to Root.tsx as <GraphCompositions />.
// Each beat is a standalone 1920×1080 30 fps composition; V2-GraphReel plays them in order.
import React from "react";
import { Composition, Folder, Series } from "remotion";
import { BEATS, BEAT_ORDER, BeatKey } from "./world";
import { GraphBeatProps } from "./scenes/common";
import { Beat01, Beat02, Beat03 } from "./scenes/Open";
import { Beat04, Beat05, Beat06 } from "./scenes/Middle";
import { Beat08, Beat09, Beat11 } from "./scenes/Late";

export const GRAPH_BEATS: Record<BeatKey, React.FC<GraphBeatProps>> = {
  b01: Beat01, b02: Beat02, b03: Beat03, b04: Beat04, b05: Beat05, b06: Beat06, b08: Beat08, b09: Beat09, b11: Beat11,
};
export { BEATS, BEAT_ORDER };
export type { GraphBeatProps };

const FPS = 30;
export const GraphReel: React.FC = () => (
  <Series>
    {BEAT_ORDER.map((k) => {
      const C = GRAPH_BEATS[k];
      return (
        <Series.Sequence key={k} durationInFrames={Math.round(BEATS[k].dur * FPS)} name={BEATS[k].id}>
          <C />
        </Series.Sequence>
      );
    })}
  </Series>
);
const reelFrames = BEAT_ORDER.reduce((s, k) => s + Math.round(BEATS[k].dur * FPS), 0);

export const GraphCompositions: React.FC = () => (
  <Folder name="V2-Graph">
    <Composition id="V2-GraphReel" component={GraphReel} durationInFrames={reelFrames} fps={FPS} width={1920} height={1080} />
    {BEAT_ORDER.map((k) => (
      <Composition key={k} id={BEATS[k].id} component={GRAPH_BEATS[k]} durationInFrames={Math.round(BEATS[k].dur * FPS)} fps={FPS} width={1920} height={1080} />
    ))}
    <Folder name="V2-Graph-Vertical">
      {BEAT_ORDER.map((k) => (
        <Composition key={k} id={`${BEATS[k].id}-V`} component={GRAPH_BEATS[k]} durationInFrames={Math.round(BEATS[k].dur * FPS)} fps={FPS} width={1080} height={1920} />
      ))}
    </Folder>
  </Folder>
);
