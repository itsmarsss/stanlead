# StanLead deck: design system

The bar is an Awwwards-level product launch, not a generated slideshow. This direction comes from recent winners (Lando Norris SOTY 2025, Terminal Industries, Cleo AI, Telescope, Jeton, Stripe BFCM, Osmo) and from interface-craft writing (Emil Kowalski / animations.dev, Rauno Freiberg, Codrops, Apple keynote practice). In every one, type does the heavy lifting: one idea per screen, one accent, synchronised motion, and real product UI shown calmly.

## Frame and chrome
- Every slide is a 1920×1080 frame.
- The deck draws the chrome (deck/Deck.tsx): "03 / 12 · Section" top-left, "StanLead" top-right, a solid purple progress bar, and a static film grain at 5%.
- **Slides draw no kicker and no wordmark.** Set `section` on the SlideDef for the chrome label.
- Keep content clear of the top 120 px and inside x 144–1776.
- Backgrounds are set by the deck:
  - `--canvas` #F7F6FB on light slides; cards and UI on it are pure white.
  - `--night` on dark slides.
  - A slide may add one soft off-canvas radial bloom of #6355FF at ≤ 12% opacity, and nothing else behind the content.
- The example-data tag `.example-tag` sits bottom-left. Use it when fictional names are shown.

## Grid and type
- **Grid:** 12 columns between x 144 and 1776, 24 px gutters, 8 px baseline.
- **Layout:** asymmetric splits (7/5 or 8/4). Anchor text to the left and leave 40%+ empty. Centre only the title and the close.
- **Headline:**
  - Top ≈ 150. 96–112 px, weight 700, tracking −0.035em, line-height 0.98, at most 2 lines.
  - Exactly one accent word or phrase per headline, in purple #6355FF on light or #B5BCFF on dark. Same weight; no gradient, no glow.
- **Display:** 168 px, for at most one number or word per slide.
- **Body:** 32–36 px, weight 400–500, line-height 1.35, max about 34ch.
- **Labels and captions:** 22–24 px, weight 500, muted (#808EB6 light / 55% white dark), sentence case.
- **Fonts:** never mono except real terminal output or a URL. At most two weights per slide besides the headline. Numbers use `font-variant-numeric: tabular-nums`.

## Colour
- Navy text, purple as the single accent, covering 10% or less of any slide.
- Mint #30FFB4 appears at most once per slide, for the one "verified / success" moment.
- Red is only for a rejected or failed state.
- No gradient washes, no gradient text, no glows or drop-shadow glows, no glassmorphism.

## Surfaces and product UI
- **Frameless UI:** real HTML surfaces, white, radius 20–24, with one shadow, `var(--ui-shadow)`.
- **One card level.** No card-in-card. No dashed placeholders, watermark numbers, emoji or icon chips.
- **Pills:** at most one per slide.
- **Messaging slides** (Path Card, Text StanLead) use the shared flat phone in deck/src/ui/ (thin bezel, untilted).
- **Depth by layers, never tilt:**
  - Background plane at scale .92 and opacity .5.
  - The main surface.
  - One foreground detail overlapping its edge.
  - No rotateX/Y/Z on text, cards or devices.
- **Callouts:** hairline leader lines (DrawSVG) with a small label, not chips.
- **Zoom-to-detail** for the key moment: push the UI 1.6–2× toward the detail and dim the rest to .3.

## Motion
Use deck/src/deck/motion.ts. Don't hand-roll tweens when a helper exists.
- **Eases** (registered in timeline.ts): `out` (quint), `inout` (quart), `drawer` (iOS sheet), `wipe`, plus `expo.out` for hero reveals. Never back, elastic, bounce or any overshoot. Never ease-in on entrances.
- **Durations:**
  - reveal 0.6–0.9 s
  - hero and wipe 1.0–1.3 s
  - camera 1.2–1.8 s
  - exits about 60% of entrances
- **Synchronised start.** Elements that enter in a step start at the same time and differ in duration, not stacked delays. Staggers: lines 0.08, words 0.04, items 0.06. A total stagger never exceeds 0.6 s.
- **The vocabulary:**
  - `lineRise` for every headline and big statement.
  - `rise` (opacity + 16 px + blur 8→0) for body and captions.
  - `clipWipe` for UI and images entering.
  - `ticker` for numbers.
  - `focus` to dim everything but the hero.
  - `push` for a slow camera move.
  - Flip for shared-element morphs between states.
  - `decode` only once, on the title wordmark.
- **One moving idea per step.** The rest holds still.
- **No infinite loops:** no float, pulse, breathe, marching dashes or spinners. Allowed: ≤ 4 px drift on one background element, and the 3D scenes' slow camera drift.
- **Builds must be reversible and interruptible:**
  - Each step settles within about 1.8 s.
  - The step system kills running tweens on click.
  - 3D scenes derive state from `step`.

## Content
- One example world: Kay Brooks (creator) → Jordan Park (friend) → Maya Lee at Glow Recipe.
- About 3–8 words per idea. No bullet lists.
- Honest numbers only (content/numbers.ts).
- No fourth wall: presenter directions live in `notes`.

## QA
- `node scripts/qa.mjs <n>` runs real GPU checks at five viewports: layout, clip, overlap, safe area, reverse, and filmstrips.
- Review `/tmp/<out>/<n>/film-*.png` for motion quality, not just the final frames.
