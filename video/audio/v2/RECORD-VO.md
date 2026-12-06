# Record the v2 VO (teammate teleprompter)

About 10 minutes. A real voice beats the scratch TTS. Any teammate can read it; the narration is second person ("you"), so it's not a character.

## Setup

- Use a quiet, soft room: a closet or a car works. Keep away from the laptop fan.
- Use a phone voice memo or any mic about 15–20 cm from your mouth, slightly off to the side. Turn off noise suppression if you can.
- Record each line as its own file, two or three takes. Keep the best one and name it after its ID: `B02.m4a`, `B03.m4a` and so on.
- Read calmly and warmly, like telling a friend about something that works. Don't sell it. Smile a little. Leave a short beat at each full stop.
- Say "Stan" like "man" (not "stand"), and "StanLead" as one word with the stress on "Stan".

## Lines (the scratch length is a pace guide, not a rule)

**B02** (~4.7 s)
> Cold DMs get ignored.
> Deals go to creators someone vouched for.

**B03** (~2 s)
> StanLead finds that someone.

**B04** (~6.5–7.5 s, unhurried)
> Paste your Stan Store link and a goal.
> It reads their side of the web, and finds who can say yes.

**B05** (~3 s)
> If someone's moved on, it notices.

**B06** (~6 s; a little weight on "prove", a real question mark, "Thrown out" lands firmly)
> Every link must prove itself.
> Quote not on the page?
> Thrown out, and shown to you.

**B07** (~4 s; numbers clear)
> In live runs, it threw out twenty-nine of thirty-eight.

**B08** (~3.5 s; contrast "remember" / "recognise")
> You don't remember your network.
> You recognise it.

**B09** (~6 s)
> Then the path, with a source behind it, and the ask in your voice.
> You send it yourself.

**B10** (~5 s)
> A friend vouches by voice.
> The brand books a call on your Stan page.

**B11** (~4 s; a beat after "StanLead.")
> StanLead.
> Reach anyone through people you already know.

Read the words exactly as written. The captions use this text.

## Drop them in

1. Put the files in `video/audio/v2/vo/human/` (`.wav`, `.m4a`, `.mp3` or `.aif`). You only need the lines you re-recorded.
2. Run `python3 video/audio/v2/tools/human_v2.py`

The script high-passes each take, trims it, sets it to −16 LUFS and writes it over `v2/vo/<ID>.wav`. The scratch versions are kept in `v2/vo/scratch/`. It then re-times the words with speech-to-text and rewrites `v2/vo/timing.json` and `v2/captions.srt`. It prints a verbatim check per line; re-record any line marked `CHECK WORDING`.

The Jordan vouch (`vouch-example.wav`) stays as a labelled example voice. Don't record it with a real person unless the film's labels change too.
