# v2 music bed: licence and credit

| | |
|---|---|
| Title | Born Of The Sky |
| Artist | Scott Buckley |
| Source | https://www.scottbuckley.com.au/library/born-of-the-sky/ (MP3: https://www.scottbuckley.com.au/library/wp-content/uploads/2025/08/BornOfTheSky.mp3, kept in `source/BornOfTheSky.mp3`, 3:07) |
| Licence | Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/ |
| Files | `v2-bed_edit.wav` (1:48.5, 48 kHz stereo 24-bit, vouch pull-back baked in), `v2-bed_edit_noduck.wav` (same edit, no vouch pull-back), `cues.json` (cue sheet). Edit script: `work/edit.py`; cue detection: `work/cues.py`. |

**Credit line (copy exactly, as the artist asks; put it in the Devpost/YouTube video description, end card optional):**

> 'Born Of The Sky' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au

**Content ID:** Buckley registers his music with YouTube Content ID. With the credit in the description an automatic claim is unlikely; if one appears, clear it with https://www.scottbuckley.com.au/library/copyright-claims-release/. I could not find a CC0 track with an equally strong arc (FreePD is gone), so this is the trade-off.

## Why this track

A modern cinematic hybrid (pads, piano pulse, strings, hybrid percussion, ~120 bpm) with a genuine dynamic range: a near-silent, tense open, a long build and a big full section, plus a natural decaying ending. In a blind LLM listening test of five Scott Buckley candidates against the brief (quiet tense open → build → hit → warm lift → pull-back → resolve) it scored 8/10 and the top rank from one judge; Convergence was the other judge's pick (9.5/10) and is the runner-up.

Runners-up (all Scott Buckley, CC BY 4.0, same credit format, files in `source/`): Convergence (sleeker tech-thriller hybrid, less dynamic range at the open), Aphelion (cold/ominous payoff), Starfire (warm but floaty, no hit), Crossing the Chasm (too aggressive, action trailer).

## The edit (film time = edit time)

| Edit | Source | What happens |
|---|---|---|
| 0:00–0:18 | 0:00.5–0:18.5 | Cold open: sparse, tense pads |
| 0:18–0:44 | 0:24.5–0:50.5 | Builds; rhythm enters ~0:26 |
| 0:43.35–0:44 | | Suck-out dip (−14 dB) |
| **0:44** | 1:38.5– | **Hit**: hard cut into the full section on a strong downbeat (shatter) |
| 0:58 | 0:58.5– | 1.5 s decay into the mid section, low-passed (recognition) |
| **1:06** | | **Lift**: low-pass opens 1:04.6–1:06, warm full section (path) |
| 1:20–1:32 | | **Vouch pull-back**: low-passed (900 Hz blend) and −10 dB, ramps 1:19.6–1:21 down and 1:31–1:32 up |
| **1:32** | 2:46.5– | **Resolve**: last statement, decays naturally; fade 1:44.5–1:48.5 |

The cuts were checked by an audio-LLM listener: 0:18, 0:44, 1:06 and 1:32 clean; 0:58 and 1:20 were "slightly noticeable" and then given longer ramps. **A human should still listen once, especially at 0:58 and 1:32.**

## Levels

`v2-bed_edit.wav` is not normalised (−17.1 LUFS integrated, peak about −1 dBFS). VO is at −16 LUFS. Put the bed about −14 to −16 dB under VO while someone is speaking (about −32 LUFS), let it up to about −22 LUFS in gaps and at the hit (0:44), and to about −18 LUFS on the lockup. The vouch (−16 LUFS) already has a −10 dB pull-back baked in; add 4–6 dB more in the mix if the vouch still fights the strings. If you need a different vouch window, use `v2-bed_edit_noduck.wav` and duck by hand.
