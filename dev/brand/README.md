# StanLead logo directions

Five marks for StanLead (formerly Bridge), with a palette that sits next to Stan's. Open
`dev/brand/index.html` in a browser to compare them at 16, 32, 64 and 128 px, as a favicon, as a
Chrome toolbar icon, in the top bar on light and dark, and beside Stan's colours.

This folder is exploration only. Nothing in `app/`, `components/` or `extension/` has changed; the
frontend owner decides what to adopt.

## Recommendation: A, Warm S

![Warm S](a-warm-s/mark.svg)

Three points on two arcs: you (the dot, bottom left), the friend who knows them (the open station
in the middle, like a stop on a transit map) and the person who can say yes (the yellow spark). The
two arcs make an S. It is the only direction that draws the whole product (a warm path, one hop,
ending in a yes), and its 16 px cut (S plus spark, no station) still reads in a browser tab and the
extension toolbar. Its violet is one step deeper than Stan's, so it looks related without copying.
It uses no Stan logo or letterform.

The other four, in order of preference: E Linked rings (calm, scales well, but says nothing about
the friend in the middle), C Door ajar (good feeling, generic shape), D SL path (spells the name,
gets busy at 16 px), B Intro bubble (most literal, least ownable).

## Palette

| Role | Hex | vs white | vs near-black #14122B | Use |
|---|---|---|---|---|
| Primary, Lead violet | `#5443EE` | 6.15:1 | 2.97:1 | Tiles, "Lead" in the wordmark, primary buttons, the chosen path |
| Ink, Night ink | `#14122B` | 18.24:1 | 1.00:1 (it is the near-black) | Text, outlines, the dark-mode page |
| Paper, Warm paper | `#FFFBF0` | 1.03:1 | 17.64:1 | Light page background |
| Accent, Yes yellow | `#FFD23F` | 1.44:1 | 12.63:1 | The spark and the link. Fill only, on violet or ink; never text on white |
| Primary on dark, Violet lift | `#9A8CFF` | 2.77:1 | 6.58:1 | Violet text and lines on the dark page |

Useful pairs: white on primary 6.15:1, primary on paper 5.95:1, yellow on primary 4.26:1 (graphic
contrast needs 3:1), yellow on ink 12.63:1, lift on ink 6.58:1. All WCAG 2 ratios, computed from
relative luminance. In the dark-mode mark the tile lifts to `#6A5BFF` so it holds up on near-black.

Wordmark: "Stan" in ink and "Lead" in primary (white and `#9A8CFF` on dark), set in
[Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) 800, the font the
deck already uses. The marks themselves use no fonts.

### Stan's colours, and where they come from

Read from the CSS custom properties in stan.store's production stylesheet
(`https://stan.store/css/index.ce251ca9.css`, linked from `https://stan.store/`, fetched 6 Dec 2026):

| Hex | Variable | Role |
|---|---|---|
| `#6355FF` | `--stan-primary-primary-color`, also `--purple` and `--sx-purple` (96 uses, the most common colour in the file) | Brand violet: buttons, links, the creator-store panel |
| `#131F60` | `--primary-color` on the marketing components | Navy text, CTA labels |
| `#00106D` | `--stan-primary-dark-color` | Deep navy |
| `#EBEBFF` | `--stan-primary-light-color` | Violet tint backgrounds |
| `#30FFB4` | marketing CTA `background` (with `color:#131f60`) | Mint buttons |
| `#F2F4F8` | `--stan-gray-soft-color`, `--stan-footer-panel-section-background` | Cool grey sections |

Cross-check: [Brandfetch's Stan page](https://brandfetch.com/stan.store) lists `#6355FF`
("Cornflower Blue"), `#F2F4F8` and `#6E00AF`. Brandfetch's data is scraped and older; the stylesheet
is the primary source. Stan's `#6355FF` measures 4.91:1 on white. StanLead's `#5443EE` is darker
(6.15:1) so it is distinct beside Stan's violet and leaves room for AA text.

## Files

Each direction folder (`a-warm-s/`, `b-intro-bubble/`, `c-door-ajar/`, `d-sl-monogram/`,
`e-linked-rings/`) holds:

- `mark.svg`: 128×128 app icon (violet rounded square, `rx="30"`)
- `mark-dark.svg`: the same on the lifted tile `#6A5BFF`, for dark surfaces
- `mark-16.svg`, `mark-16-dark.svg`: a separate 16×16 drawing for favicons and toolbars
- `lockup-light.svg`, `lockup-dark.svg`: mark plus "StanLead" (268×64; imports Bricolage Grotesque)

`rasterise.sh` turns one direction into the extension's PNGs.

## To adopt Warm S

1. **Favicon / app icon.** Replace `app/icon.svg` with the contents of `dev/brand/a-warm-s/mark.svg`.
   For a crisper tab icon, use `mark-16.svg` instead (Next serves `app/icon.svg` at every size, so
   pick one; `mark-16.svg` is better in tabs, `mark.svg` better for home-screen icons).

2. **Top-bar mark.** In `components/Brand.tsx`, replace the body of `Mark` with:

   ```tsx
   <svg viewBox="0 0 128 128" className={className} aria-hidden>
     <rect width="128" height="128" rx="30" fill="var(--accent)" />
     <path d="M38.15 89.5A19 19 0 1 0 56 64A19 19 0 1 1 70.55 32.79" fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
     <circle cx="38.15" cy="89.5" r="10" fill="#fff" />
     <circle cx="56" cy="64" r="9.5" fill="var(--accent)" stroke="#fff" strokeWidth="7" />
     <path d="M92 11Q95.04 26.96 111 30Q95.04 33.04 92 49Q88.96 33.04 73 30Q88.96 26.96 92 11Z" fill="#FFD23F" />
   </svg>
   ```

   and in `app/globals.css` set `--accent: #5443EE` (white on it is 6.15:1), with
   `--accent-strong: #4332D6` for hover (white on it 7.88:1) and `--accent-soft: #EEECFF` for tints. In `Logo`, split
   the wordmark so "Stan" is `text-ink` and "Lead" is `text-accent`.

3. **Extension icons.** From the repo root (macOS, Google Chrome installed; no new dependencies):

   ```sh
   dev/brand/rasterise.sh a-warm-s extension/static
   ```

   This overwrites `extension/static/icon-16.png`, `icon-32.png`, `icon-48.png` and
   `icon-128.png` (16 and 32 from `mark-16.svg`, 48 and 128 from `mark.svg`). The manifest already
   points at those names. Rebuild the extension afterwards. Set `CHROME=/path/to/chrome` if Chrome
   is not in `/Applications`.

4. **Other places that draw the old arch or use the old magenta `#D61F69`:**
   `app/opengraph-image.tsx`, `app/c/[id]/opengraph-image.tsx`, `extension/static/styles.css` and
   `dev/demo/deck.html`. Swap them to the same paths and colours when the app changes.

## Round two (minimal)

Round one was rejected as too busy (dots plus arcs plus a spark, chains, doors, monograms with
arrows). Round two lives in `dev/brand/minimal/` and leaves round one untouched. Open
`dev/brand/minimal/index.html` to see all eight marks at 16, 24, 32, 64 and 128 px on light and
dark, the real 16 px render blown up, a favicon tab strip, and the top three in the app's top bar
(`preview.png` is a 1440×1400 screenshot of it).

Rules: one or two geometric shapes, one colour plus at most one yellow dot, no outlines, no
gradients, nothing thinner than 1/8 of the mark, no text in the mark.

### Pick: Lead corner

![Lead corner](minimal/1-l-lead/mark.svg)

A white L (for Lead) with one yellow dot in its corner: the one person you are trying to reach. Two
shapes, and it is the clearest of the eight at 16 px.

| Rank | Mark | 16 px |
|---|---|---|
| 1 | Lead corner: an L with one yellow dot | holds; the clearest |
| 2 | Open door: a circle with an arched doorway cut in | holds |
| 3 | Geometric s: a lowercase s from two ellipse arcs | holds, but it is a letter, not a symbol |
| 4 | Lead line: a dot ahead of a rising bar | holds; the dot gets small |
| 5 | Quarter turn: one thick turning arrow | holds; generic |
| 6 | Overlap: two circles, overlap in yellow | weak; merges into a pill, and close to a well-known card logo |
| 7 | Half-round S: two offset half-discs | breaks; thins into a squiggle (cut) |
| 8 | Step up: two stacked chevrons | breaks; the chevrons merge (cut) |

Wordmark: "StanLead" in [Inter Tight](https://fonts.google.com/specimen/Inter+Tight) 700, tracking
-0.035em, one colour (ink `#14122B` on light, white on dark). No two-colour split.

Each `dev/brand/minimal/<rank>-<name>/` folder holds `mark.svg` (128×128 violet tile, `rx="28"`),
`mark-dark.svg` (tile lifted to `#6A5BFF`), `mark-16.svg` and `mark-16-dark.svg` (the same drawing
at 16 px; these marks need no separate small cut), `glyph.svg` and `glyph-dark.svg` (bare glyph in
`#5443EE` / `#9A8CFF`; on a light page the yellow dot turns violet because yellow on paper is
1.44:1), and for the top three `lockup-light.svg` and `lockup-dark.svg` (236×64; imports Inter
Tight).

### To adopt Lead corner

1. **Favicon / app icon.** Replace `app/icon.svg` with the contents of
   `dev/brand/minimal/1-l-lead/mark.svg`.

2. **Top-bar mark.** In `components/Brand.tsx`, replace the body of `Mark` with:

   ```tsx
   <svg viewBox="0 0 128 128" className={className} aria-hidden>
     <rect width="128" height="128" rx="28" fill="var(--accent)" />
     <path d="M34 30h22v46h38v22H40a6 6 0 0 1-6-6Z" fill="#fff" />
     <circle cx="84" cy="44" r="13" fill="#FFD23F" />
   </svg>
   ```

   and in `app/globals.css` set `--accent: #5443EE`, `--accent-strong: #4332D6`,
   `--accent-soft: #EEECFF` (as in round one). In `Logo`, set the wordmark in Inter Tight 700 with
   `tracking-[-0.035em]` and one colour (`text-ink`).

3. **Extension icons.** From the repo root (macOS, Google Chrome installed):

   ```sh
   dev/brand/rasterise.sh minimal/1-l-lead extension/static
   ```

   This overwrites `extension/static/icon-16.png`, `icon-32.png`, `icon-48.png` and
   `icon-128.png`. Rebuild the extension afterwards.

4. **Other places** that draw the old arch or use `#D61F69`: `app/opengraph-image.tsx`,
   `app/c/[id]/opengraph-image.tsx`, `extension/static/styles.css`, `dev/demo/deck.html`.
