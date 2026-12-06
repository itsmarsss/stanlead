# StanLead palette (one source of truth, Dec 6 2026)

Built from the founder's brand colour **#594DE5**. The web app (`app/globals.css`) and the extension
(`extension/static/tokens.css`) define exactly these tokens, with the same names and values. No other
accent hues: the old pink (#D61F69), lime (#D9FF43), mint (#30FFB4), #6B5CFF, #7C5CF0 and #5443EE are retired.
Halftone texture stays, tinted from these tokens.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--accent` | `#594DE5` | `#6C61EE` | fills: primary buttons, active pills, the mark tile |
| `--accent-strong` | `#4638C9` | `#5D51E6` | hover/pressed on accent fills (deeper in both themes) |
| `--accent-soft` | `#EEECFD` | `rgb(89 77 229 / .20)` | tinted backgrounds, selected rows |
| `--accent-text` | `#4F43D6` | `#A59EF8` | accent-coloured text and links on bg/surface |
| `--on-accent` | `#FFFFFF` | `#FFFFFF` | text/icons on `--accent` |
| `--bg` | `#F6F6FB` | `#0E0D1A` | page |
| `--surface` | `#FFFFFF` | `#17162A` | cards, panels, fields |
| `--soft` | `#EFEEF8` | `#1F1D35` | quiet fills, hover |
| `--ink` | `#16142B` | `#F2F1FA` | text, outlines |
| `--muted` | `#5D5A73` | `#A6A3BD` | secondary text |
| `--line` | `#E1E0EE` | `#2C2A44` | hairlines, borders that aren't ink |
| `--ok` / `--ok-soft` | `#13733A` / `#E8F5EC` | `#4ADE80` / `rgb(74 222 128 / .14)` | success |
| `--warn` / `--warn-soft` | `#A14A07` / `#FDF2E2` | `#FBBF24` / `rgb(251 191 36 / .14)` | stale, caution |
| `--err` | `#D12B1F` | `#F87171` | errors |

Rules:
- Every text pair meets WCAG AA (4.5:1 body, 3:1 large/UI). Check with a script; adjust lightness only (keep hue ~245°) if one fails, then update this table.
- The mark is a flat `--accent` rounded tile with a white open door, **no outline** (as `app/icon.svg`, with #594DE5).
- Dark mode: `prefers-color-scheme: dark` unless `:root[data-theme="light"]`; forced by `:root[data-theme="dark"]`. With no saved choice the app follows the system, live; picking the system's own theme in the toggle clears the saved choice (`lib/client/theme.ts`, key `stanlead.theme`).
- Shadows use `--shade` (`#16142B` light, `#000000` dark), only at low alpha. Older token names the code still uses are aliases: `--paper` = `--bg`, `--cream` = `--surface`, `--butter` / `--lime` = `--accent-soft`, `--g-*` = the matching token, halftone `--dot*` = `--ink` / `--accent` at low alpha.
- Checked by `scripts/contrast.ts` (`corepack pnpm tsx scripts/contrast.ts`, and `scripts/contrast.test.ts` in the test run): every pair it lists passes AA in both themes, and `app/globals.css` defines exactly the values in this table. Lightness fixes made by that check: dark `--accent` #6F64F0 → #6C61EE and dark `--accent-strong` #8A80F5 → #5D51E6 (white text on them was 4.4:1 and 3.2:1), light `--err` #D92D20 → #D12B1F (4.48:1 on `--bg`).

Outlines:
- Cards, panels, popovers: 1px `--line` and a soft `--shade` shadow (`--shadow`, `--shadow-lift` for raised). Selected cards: 1–1.5px `--accent` plus a 3px `--accent-soft` ring.
- Controls (outline buttons, fields, chips, tabs): 1.5px `--line` at rest, `--ink` at about 35–50% on hover, `--accent` with a 3px `--accent-soft` ring on focus. Filled buttons have no border.
- No ink outlines thicker than 1.5px and no hard offset ("toon") shadows anywhere. `--ink` at full strength is for text and the keyboard focus ring only.
