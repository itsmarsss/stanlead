"use client";
// Records 3 s with MediaRecorder and plays it back, and lists which audio MIME types this
// browser can record (06 § The vouch: iOS Safari records audio/mp4, Chrome and Android webm).
import { useEffect, useRef, useState } from "react";

export const MIC_TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"] as const;
const RECORD_MS = 3000;

export function pickMimeType(isSupported: (t: string) => boolean): string | undefined {
  return MIC_TYPES.find(t => isSupported(t));
}

export function MicCheck() {
  const [support, setSupport] = useState<Record<string, boolean> | null>(null);
  const [status, setStatus] = useState("Ready");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [recType, setRecType] = useState<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    const MR = typeof window !== "undefined" ? window.MediaRecorder : undefined;
    setSupport(Object.fromEntries(MIC_TYPES.map(t => [t, !!MR?.isTypeSupported?.(t)])));
  }, []);

  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);

  async function record() {
    if (busy.current) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setStatus("No mic here: this page needs HTTPS (or localhost) and a browser with MediaRecorder.");
      return;
    }
    busy.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickMimeType(t => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      const done = new Promise<void>(r => { rec.onstop = () => r(); });
      rec.start();
      setStatus("Recording for 3 seconds…");
      setTimeout(() => rec.stop(), RECORD_MS);
      await done;
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: rec.mimeType || mimeType || "audio/webm" });
      setRecType(blob.type);
      setAudioUrl(URL.createObjectURL(blob));
      setStatus(`Recorded ${(blob.size / 1024).toFixed(1)} KB`);
    } catch (err) {
      setStatus(`Mic failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      busy.current = false;
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={record} className="rounded-card bg-accent px-5 py-3 font-semibold text-on-accent shadow-card">
        Record 3 seconds
      </button>
      <p role="status">{status}</p>
      {audioUrl && (
        <div className="flex flex-col gap-1">
          <audio controls src={audioUrl} className="w-full" />
          <p className="text-sm text-muted">Recorded as <code>{recType}</code></p>
        </div>
      )}
      <table className="w-full text-left text-sm">
        <thead><tr><th className="py-1">MediaRecorder.isTypeSupported</th><th>Result</th></tr></thead>
        <tbody>
          {MIC_TYPES.map(t => (
            <tr key={t} className="border-t border-line">
              <td className="py-1 font-mono">{t}</td>
              <td>{support ? (support[t] ? "yes" : "no") : "…"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm text-muted">Secure context: {typeof window !== "undefined" && support ? String(window.isSecureContext) : "…"}</p>
    </div>
  );
}
