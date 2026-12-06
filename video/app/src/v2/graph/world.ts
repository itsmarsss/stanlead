// The graph space's fixed geography and story facts. Facts are the fictional example world
// (eval/fixtures/*, brand-renamed) re-exported from the UI agent's data module so both agree;
// nothing here is invented beyond layout. Positions are world units (see engine/math.ts).
import { V3, add } from "./engine/math";
import { RUN, TARGETS, STALE, REJECTED, PATH, MESSAGE, ORBIT } from "../ui/data";
import { displayName, brand } from "../names";

export { RUN, TARGETS, STALE, REJECTED, PATH, MESSAGE, ORBIT, displayName, brand };

// ─── Beats: the single timing table (seconds). The editor retimes by editing `dur`. ─────────
// `base` is the length each scene was choreographed at; a scene played at a different `dur`
// time-stretches uniformly (every event keeps its relative place).
export const BEATS = {
  b01: { id: "V2-Beat01-ColdOpen", n: 1, start: 0, dur: 7, base: 7 },
  b02: { id: "V2-Beat02-Gap", n: 2, start: 7, dur: 6, base: 6 },
  b03: { id: "V2-Beat03-Title", n: 3, start: 13, dur: 6, base: 6 },
  b04: { id: "V2-Beat04-Research", n: 4, start: 19, dur: 15, base: 15 },
  b05: { id: "V2-Beat05-Stale", n: 5, start: 34, dur: 6, base: 6 },
  b06: { id: "V2-Beat06-Gate", n: 6, start: 40, dur: 13, base: 13 },
  b08: { id: "V2-Beat08-Recognition", n: 8, start: 58, dur: 9, base: 9 },
  b09: { id: "V2-Beat09-Path", n: 9, start: 67, dur: 14, base: 14 },
  b11: { id: "V2-Beat11-Close", n: 11, start: 93, dur: 12, base: 12 },
} as const;
export type BeatKey = keyof typeof BEATS;
export const BEAT_ORDER: BeatKey[] = ["b01", "b02", "b03", "b04", "b05", "b06", "b08", "b09", "b11"];

// ─── Geography ─────────────────────────────────────────────────────────────────────────────
export const KAY: V3 = [0, 0, 0]; // you
export const CLUSTER: V3 = [1800, -500, 6000]; // the brands' side of the web
export const MAYA: V3 = CLUSTER;
export const DEV: V3 = add(CLUSTER, [-700, 300, 420]);
export const LENA: V3 = add(CLUSTER, [680, 250, -260]);

/** Maya's orbit: two rings in a plane tilted toward the camera. */
export const RING_R = [430, 700];
export const RING_TILT = 0.62; // radians from the view axis: ellipses, not circles
export function ringPos(center: V3, r: number, ang: number, tilt = RING_TILT): V3 {
  return add(center, [Math.cos(ang) * r, Math.sin(ang) * r * Math.cos(tilt), Math.sin(ang) * r * Math.sin(tilt)]);
}
/** Ring angle for orbit person i at global time gt (slow drift, never static). */
export const orbitAngle = (i: number, ring: number, gt: number) => {
  const onRing = ORBIT.filter((o) => o.ring === ring);
  const k = onRing.findIndex((o) => o.name === ORBIT[i].name);
  return (k / onRing.length) * Math.PI * 2 + (ring ? 0.5 : 2.2) + gt * (ring ? -0.035 : 0.05);
};
export const orbitPos = (i: number, gt: number) => ringPos(MAYA, RING_R[ORBIT[i].ring], orbitAngle(i, ORBIT[i].ring, gt));
export const JORDAN_I = ORBIT.findIndex((o) => o.name === "Jordan Park");
export const jordanPos = (gt: number) => orbitPos(JORDAN_I, gt);

/** People around Dev Rao and Lena Ortiz (fixture person.near; names only, small, dim). */
export const DEV_NEAR = ["Sam Okafor", "Lucas Meyer", "Rosa Diaz", "Ella Fox", "Kai Wong", "Mei Lin", "Felix Grant"];
export const LENA_NEAR = ["Omar Haddad", "Zoe Park", "Ivy Chen", "Mark Bell", "Ruth Ng", "Teo Silva", "Dana Wu"];
export function satellite(center: V3, i: number, n: number, gt: number, r = 300): V3 {
  const a = (i / n) * Math.PI * 2 + gt * 0.04 + center[0] * 0.001;
  return add(center, [Math.cos(a) * r, Math.sin(a) * r * 0.55 + Math.sin(i * 2.3) * 60, Math.sin(a) * r * 0.6]);
}

// ─── Page cards (fixture URLs + the sentence each page proves; brand-renamed) ───────────────
export interface PageCardData { domain: string; path: string; title: string; line: string; mark?: string }
export const PAGES: PageCardData[] = [
  { domain: "dewline.example", path: "/about", title: "About Dewline", line: "Priya Shah, Brand Marketing Lead, joined Dewline in 2023", mark: "Brand Marketing Lead" },
  { domain: "creatorweek.example", path: "/2025/panels", title: "Creator Week 2025 panels", line: "Panel: Building brand-creator trust, with Maya Lee (Dewline) and Jordan Park", mark: "Maya Lee (Dewline) and Jordan Park" },
  { domain: "skindeep.example", path: "/ep/118", title: "Skin Deep · episode 118", line: "On episode 118 Aisha Khan sits down with Maya Lee from Dewline", mark: "Maya Lee from Dewline" },
  { domain: "shelflife.example", path: "/episodes/42", title: "Shelf Life · episode 42", line: "Dev Rao of Fable Skin joins Sam Okafor to talk about paying creators fairly", mark: "Dev Rao of Fable Skin" },
  { domain: "lumenskin.example", path: "/team", title: "Our team · Lumen Skin", line: "Lena Ortiz, Head of Creator Partnerships, builds our creator programme", mark: "Head of Creator Partnerships" },
  { domain: "creatorweek.example", path: "/2025/speakers", title: "Creator Week 2025 speakers", line: "Nina Cho and Maya Lee will co-host the creator brunch on day two", mark: "Nina Cho and Maya Lee" },
  { domain: "dewline.example", path: "/blog/daily-dew-serum-creators", title: "Daily Dew Serum creators", line: "Maya Lee brought Jordan Park on as one of the first creators for the Daily Dew Serum launch", mark: "Jordan Park" },
  { domain: "fableskin.example", path: "/team", title: "Team · Fable Skin", line: "Kai Wong, Partnerships Coordinator at Fable Skin", mark: "Partnerships Coordinator" },
  { domain: "skindeep.example", path: "/ep/131", title: "Skin Deep · episode 131", line: "Maya Lee and Chris Tan share how the Dewline social and partnerships team works together", mark: "Maya Lee and Chris Tan" },
  { domain: "theformula.example", path: "/episodes/lena-ortiz", title: "The Formula", line: "Omar Haddad talks creator economics with Lena Ortiz of Lumen Skin", mark: "Lena Ortiz of Lumen Skin" },
  { domain: "dewline.example", path: "/careers", title: "Careers · Dewline", line: "Hana Mori, Community Manager at Dewline, on what the team looks for", mark: "Community Manager at Dewline" },
  { domain: "lumenskin.example", path: "/journal/zoe-park", title: "Journal · Lumen Skin", line: "Zoe Park co-created the Lumen night routine with Lena Ortiz", mark: "co-created" },
];

export const CREDIT_LINES = { tagline: "Reach anyone through people you already know.", built: "Built for creators on Stan." };
export const EXAMPLE_LABEL = "An example. Names are fictional.";
