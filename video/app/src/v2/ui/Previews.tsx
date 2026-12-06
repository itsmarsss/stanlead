// Preview compositions for the v2 product shots (V2-UI-<Name>, 1920×1080 @ 30). Each preview puts
// the component over a stand-in navy backdrop; set the `backdrop` prop to false (or use the
// component directly) to composite over the 3D graph space.
import React from "react";
import { Composition, Folder } from "remotion";
import { PreviewStage } from "./kit";
import { TargetCards } from "./TargetCards";
import { QuoteGate } from "./QuoteGate";
import { OrbitTap } from "./OrbitTap";
import { PathLock } from "./PathLock";
import { MessageType } from "./MessageType";
import { StatCard } from "./StatCard";
import { PhonePathCard } from "./PhonePathCard";
import { TextThread } from "./TextThread";

type P = { backdrop?: boolean };
const wrap = (C: React.FC) => {
  const W: React.FC<P> = ({ backdrop = true }) => <PreviewStage backdrop={backdrop}><C /></PreviewStage>;
  return W;
};

const PREVIEWS: { id: string; C: React.FC; frames: number }[] = [
  { id: "TargetCards", C: () => <TargetCards staleAt={60} />, frames: 220 },
  { id: "QuoteGate", C: () => <QuoteGate />, frames: 300 },
  { id: "OrbitTap", C: () => <OrbitTap />, frames: 160 },
  { id: "PathLock", C: () => <PathLock />, frames: 190 },
  { id: "MessageType", C: () => <MessageType />, frames: 200 },
  { id: "StatCard", C: () => <StatCard />, frames: 150 },
  { id: "PhonePathCard", C: () => <PhonePathCard />, frames: 450 },
  { id: "TextThread", C: () => <TextThread />, frames: 210 },
];

export const V2UIPreviews: React.FC = () => (
  <Folder name="V2-UI">
    {PREVIEWS.map(({ id, C, frames }) => (
      <Composition key={id} id={`V2-UI-${id}`} component={wrap(C)} durationInFrames={frames} fps={30} width={1920} height={1080} defaultProps={{ backdrop: true }} />
    ))}
  </Folder>
);
