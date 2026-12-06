// Camera poses shared by adjacent beats, so the camera is one continuous move across cuts.
import { CamKey } from "./engine/math";

type Pose = Omit<CamKey, "t" | "ease">;
export const POSE = {
  open0: { pos: [0, 10, -2400], look: [0, 0, 0], fov: 38, roll: 0, focus: 2400, aperture: 7 },
  open1: { pos: [80, -30, -1650], look: [150, -50, 0], fov: 38, roll: 0, focus: 1660, aperture: 7 },
  gap: { pos: [760, -160, -3700], look: [920, -270, 2900], fov: 40, roll: 0.0, focus: 3800, aperture: 2.5 },
  title: { pos: [860, -150, -3150], look: [930, -260, 2900], fov: 40, roll: 0, focus: 3200, aperture: 10 },
  dive0: { pos: [640, -190, -1500], look: [1000, -300, 3000], fov: 42, roll: -0.02, focus: 1300, aperture: 6 },
  arrive: { pos: [1620, -470, 3250], look: [1780, -470, 6000], fov: 40, roll: 0.01, focus: 2750, aperture: 4 },
  targets: { pos: [1760, -560, 3500], look: [1780, -430, 6000], fov: 40, roll: 0, focus: 2500, aperture: 4 },
  stale: { pos: [1700, -560, 3720], look: [1720, -420, 6000], fov: 40, roll: -0.01, focus: 2400, aperture: 4.5 },
  gateWide: { pos: [2180, -560, 4250], look: [2150, -420, 5870], fov: 40, roll: 0, focus: 1700, aperture: 5 },
  gatePage: { pos: [2330, -985, 4380], look: [2330, -985, 5500], fov: 38, roll: 0, focus: 1150, aperture: 6 },
  gateBreak: { pos: [2130, -470, 4850], look: [2130, -360, 5870], fov: 40, roll: 0.01, focus: 1400, aperture: 5 },
  orbit: { pos: [1800, -1180, 4700], look: [1800, -400, 6050], fov: 40, roll: 0, focus: 2050, aperture: 5 },
  pathWide: { pos: [320, -200, -1350], look: [760, -300, 2700], fov: 40, roll: 0, focus: 4200, aperture: 1.5 },
  hop: { pos: [1640, -1000, 4300], look: [1720, -620, 5900], fov: 40, roll: 0, focus: 1700, aperture: 4 },
  far: { pos: [900, -300, -5200], look: [900, -250, 3000], fov: 40, roll: 0, focus: 19000, aperture: 0 },
} satisfies Record<string, Pose>;

export const at = (t: number, p: Pose, ease?: CamKey["ease"]): CamKey => ({ t, ...p, ease });
