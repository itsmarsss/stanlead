# StanLead deck

The animated pitch deck for HackAI 3.0: a standalone Vite + React 19 app, separate from the product so three.js never touches the Next build.

```sh
cd deck && pnpm i && pnpm dev     # http://localhost:5174
pnpm typecheck
node scripts/shot.mjs 3/0 3/2      # screenshots slide 3 at steps 0 and 2 → /tmp/deckshots
node scripts/shot.mjs --walk 3     # one shot per build step of slide 3
```

**Keys:** → / space / click next build, ← back, 1–9 jump, Home/End, F full screen, B blank, P presenter window (notes, next slide, clock; it drives this window).

## How a slide works

- One file per slide in `src/slides/`, default-exporting a `SlideDef` (`deck/types.ts`): `steps`, `notes`, `Slide`, and optionally `Scene` (an R3F scene) and `dark`.
- `Slide` receives `step` (0 = just arrived). Builds use `useStepTimeline` (`deck/timeline.ts`): one paused GSAP timeline, the entrance, then `addLabel("s0")`, step 1's tweens, `addLabel("s1")`… Forward plays to the label; back rewinds quickly.
- `Scene` renders in the one shared `<Canvas>` behind the slide (camera at z 10, fov 35, transparent). Animate it from `step` with `useFrame` and damping (`maath/easing`, via drei) so stepping back works too.
- Motion owns slide enter and exit; GSAP owns builds inside a slide. Don't animate one element with both.
- GSAP plugins registered: SplitText, DrawSVG, MorphSVG, MotionPath, Flip, CustomEase.
- Respect `prefers-reduced-motion`: `useStepTimeline` jumps to the label; scenes should snap.

## Content rules

- Stan colours only, through the tokens in `src/theme.css` (purple `#6355FF`, navy, mint, mist, night). Plus Jakarta Sans.
- Numbers: live numbers only from `src/content/numbers.ts` (from `dev/demo/pitch.md`); the mock run (`src/content/mock.ts`, fictional Kay Brooks → Jordan Park → Maya Lee) must be labelled "mock data". Never put both on one slide.
- No Stan logo or impersonation; "Built on Stan" in text is fine.
