# v2 SFX

Every file here was synthesised from scratch by `../tools/make_sfx.py` (numpy/scipy, no samples or recordings), so there are no third-party rights in them. Treat them as the team's own work, dedicated to CC0. To tweak one, edit the script and run `python3 video/audio/v2/tools/make_sfx.py`.

All files are 48 kHz stereo 24-bit WAV, peak-normalised to −3 dBFS, trimmed, with short fades. They are voiced dark: low-passed, with little energy above about 6–8 kHz apart from small transient detail. `index.json` lists each file with its length, a one-line description, the sync point (seconds into the file that should land on the picture event) and a suggested gain under the VO.

Suggested placements (film time, see `../music/cues.json`): `shatter.wav` at 0:44.0 (it lands on the music hit and on "Thrown out" in B06); `impact_low.wav` layered under it; `stamp_thunk.wav` on the "Moved on" stamp (~0:36); `number_roll.wav` on the 0:53 card; `path_lock.wav` when the path locks (~1:06–1:08, just after the music lift); `phone_rotate.wav` ~1:19.5; `lockup_swell.wav` with its landing (t = 1.5 s) on the lockup (~1:33–1:35).
