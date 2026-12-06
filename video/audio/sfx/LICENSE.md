# SFX

Every file here was synthesised from scratch by `../tools/make_sfx.py` (numpy, no samples), so there are no third-party rights in them. The team can treat them as its own work, dedicated to CC0. To tweak one, edit the script and re-run `python3 video/audio/tools/make_sfx.py`.

All files are 48 kHz, stereo, 24-bit WAV. Every sound is dark and soft, with essentially no energy above 6 kHz on the whoosh, riser and swell.

| File | Length | Use |
|---|---|---|
| `click.wav` | 60 ms | UI tap, e.g. **Find who can say yes**, **Know well**, **Find my path**. Put the transient on the frame where the button press shows. Sit it around −22 dB under the VO. |
| `click-soft.wav` | 60 ms | Quieter and darker. Use it for repeated or secondary taps (target tabs, the Your voice / Generic flip). |
| `whoosh.wav` | 0.8 s | Soft air pass-by for transitions and phone-frame moves. Centre it on the cut. |
| `riser.wav` | 1.3 s | Gentle swell that ends clean. Line its **end** up with the cut into a chapter card. |
| `chapter-swell.wav` | 1.7 s | 1.0 s swell that lands on a soft low thump at **t = 1.0 s**. Line the thump up with the frame where C1, C2 or C3 snaps in. |

Keep these subtle: one sound per card, and no click on every UI change.
