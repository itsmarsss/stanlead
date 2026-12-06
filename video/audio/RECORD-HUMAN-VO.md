# Record the human VO (teleprompter)

Read every line **exactly as written**: the words are locked to script.md v2 and the captions. The voice is second person, calm and confident, like explaining something useful to a friend. Don't sell it. Aim for about 150 words per minute. The whole read is about 70 s.

How to read the marks: **bold** = lean on it a little · `/` = short breath pause · `//` = full beat (about half a second) · (smile) = let it show in your voice.

| ID | Target | Line and delivery |
|---|---|---|
| **S01** | 8.5–9.0 s | Bridge helps creators reach anyone / through people they **already know**. // Our own AI **proposed** these connections. / We threw out **three of every four**. <br>*This is the hook. Steady, almost understated. Let "three of every four" land, then stop. Say "A-I" as two letters.* |
| **S02** | 4.5–5.5 s | Cold DMs to brands / get **ignored**. // Deals go to creators / someone **vouched** for. <br>*Matter-of-fact and a little wry. "DMs" is "dee-ems".* |
| **S05** | 9.5–10.5 s | Paste your **Stan Store** link / and a goal. // Bridge reads who you are / off **your** page, / and finds the people at the brand / who can **say yes**, / each with a **public source**. <br>*(smile) Easy and inviting. "Stan Store" is two words, both stressed, with "Stan" as in Stanley. Go slower than the scratch, which rushes this line.* |
| **S08** | 11.5–13 s | Then it maps who's around them, / and every link has to **prove itself** / in code: // the quote must be **on the page**, / with **both names** beside it. // Links that fail are **thrown out**, / and **shown to you**. <br>*This is the trust line. Slightly firmer and precise, without getting technical. Leave a small lift before "and shown to you" because it's the payoff.* |
| **S09** | 6.5–7.5 s | Across four live runs: // **two hundred fifteen** pages read, / **nine** links kept, / **twenty-nine** rejected. <br>*Three beats of even weight, read like a scoreboard. Don't rush the numbers; the card has to be readable.* |
| **S10** | 4.5–5.5 s | You don't **remember** your network. // You **recognise** it. // Tap who you know. <br>*Warm and knowing, the emotional centre. (smile) on "recognise". Bring "Tap who you know" down and simple.* |
| **S12** | 10–11.5 s | You get the **path**, / with proof on every step, / something **real** you share, / and the ask / in **your own voice**. // You send it. / Bridge **never** sends anything. <br>*Build gently through the list, then settle. Keep "Bridge never sends anything" plain and reassuring, not defensive.* |
| **S13** | 5.5–7 s | Your friend **vouches** by voice / on a **Path Card**, / and the brand books a call / right on **your Stan page**. <br>*(smile) The happy ending. The scratch runs this at about 230 wpm, far too fast. Take your time.* |
| **S14** | 1.8–2.5 s | No app? // Just **text** it. <br>*Light and casual, nearly a shrug. (smile)* |
| **S15** | 5–6 s | **Bridge.** // A source for every link, / and someone who **knows you**, / vouching for you. <br>*The sign-off. Slow down. Leave a full beat after "Bridge." Warm and quietly proud, and end with the pitch going down.* |

Targets come from the shot slots in script.md v2 (S05 has about 11 s, S08 about 14 s, S13 about 8 s). Going a little over is fine because the edit follows the VO, but the whole film has to stay under 2:00.

## File naming (drop-in replacement)

1. Save one chosen take per line as **`video/audio/vo/human/S01.wav`**, `S02.wav`, `S05.wav`, `S08.wav`, `S09.wav`, `S10.wav`, `S12.wav`, `S13.wav`, `S14.wav`, `S15.wav`. Use exactly these IDs; there are no S03/S04/S06/S07/S11 lines. `.m4a`, `.mp3` and `.aif` also work. You only need the lines you re-recorded.
2. Run `python3 video/audio/tools/human.py`. For each take it high-passes, trims to 80 ms of head and tail, normalises to −16 LUFS and writes it over **`vo/<ID>.wav`**. That is the file the Remotion edit already uses, so nothing in the edit changes. It also rebuilds `vo/timing.json` and `captions.srt` from a speech-to-text pass, so the burned-in captions follow your timing. It prints a word check for each take: `CHECK WORDING` means you added or dropped a word (an "um" counts), so re-record or pick another take.
3. The scratch files are kept in `vo/scratch/`, so you can always go back to them.

If you can't run the script, copying a 48 kHz WAV straight to `vo/S05.wav` still swaps the audio. The caption timings will then be stale for that shot, so tell the editor.

## Mic tips (phone is fine)

- **Room beats mic.** Use a small, soft room: a closet full of clothes, or a duvet over your head and the phone. Avoid kitchens, bathrooms and bare walls. Turn off fans and AC, and put phones on silent.
- **Phone setup.** iPhone Voice Memos with *Settings → Voice Memos → Audio Quality: Lossless*, or any recorder at 48 kHz. Hold the phone 15–20 cm away, slightly to the side of your mouth so p/b sounds don't pop. Keep the same distance for every line.
- **Levels.** Talk at normal volume. Peaks should stay well below clipping; a quiet take can be fixed, a distorted one can't.
- **Performance.** Stand up, have water nearby, and skip dairy before recording. Read everything once to warm up. Then do **three takes of each line** with about 1 s of silence before and after. Record the whole script in one sitting so your voice stays consistent. Smile where it's marked; people can hear it.
- **Check.** Listen back on headphones for room echo, clicks, fridge hum or a clipped first word before you send.
