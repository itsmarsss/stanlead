// Voice-note parsing hook (05 § Know taps and voice notes). The know route calls this after
// storing a tap with a voiceNote; #15 makes it parse the note in the background.
import type { RunHandle } from "./registry";

export function onVoiceNote(_h: RunHandle, _personId: string): void {}
