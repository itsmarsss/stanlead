"use client";
// /login (D65): her phone number, then the 6-digit code StanLead texts her. Signed in, her phone is
// her network everywhere (the chat, People, Text StanLead); she can link the link she used before
// so that network joins this one.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Mark, TopBar } from "@/components/Brand";
import { MiniBackdrop } from "@/components/MiniBackdrop";
import { fetchMe, joinPhone, safeNext, signOut, type Me } from "@/lib/client/auth";
import { cleanOwner, OWNER_KEY } from "@/lib/client/chat";
import "../chat/chat.css";
import "./login.css";

type Step = "phone" | "code" | "done";

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; status: number; j: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, j };
  } catch {
    return { ok: false, status: 0, j: { error: "Can't reach StanLead. Check your connection and try again." } };
  }
}
const errorOf = (r: { status: number; j: Record<string, unknown> }) =>
  typeof r.j.error === "string" ? r.j.error : r.status === 429 ? "Too many tries. Wait a minute." : `Something went wrong (HTTP ${r.status}).`;

const storedLink = () => {
  try { const o = window.localStorage.getItem(OWNER_KEY); return o && /^https?:\/\//i.test(o) ? o : ""; } catch { return ""; }
};

export function Login() {
  const router = useRouter();
  const [step, setStep] = useState<Step | null>(null);
  const [me, setMe] = useState<Extract<Me, { signedIn: true }> | null>(null);
  const [cc, setCc] = useState("1");
  const [num, setNum] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [devCode, setDevCode] = useState("");
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [next, setNext] = useState("/chat");
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNext(safeNext(new URLSearchParams(window.location.search).get("next")));
    void fetchMe().then(m => { if (m.signedIn) { setMe(m); setStep("done"); } else setStep("phone"); });
  }, []);

  // The resend timer.
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const phone = joinPhone(cc, num);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy(true); setErr("");
    const r = await postJson("/api/auth/phone/start", { phone });
    setBusy(false);
    if (!r.ok) {
      setErr(errorOf(r));
      if (typeof r.j.retryAfterMs === "number" && r.j.retryAfterMs < 120_000) setWait(Math.ceil(r.j.retryAfterMs / 1000));
      return;
    }
    setSentTo(String(r.j.phone ?? ""));
    setDevCode(typeof r.j.devCode === "string" ? r.j.devCode : "");
    setWait(Math.ceil(Number(r.j.resendAfterMs ?? 30_000) / 1000));
    setCode("");
    setStep("code");
    requestAnimationFrame(() => codeRef.current?.focus());
  }

  async function verify(e?: React.FormEvent, value = code) {
    e?.preventDefault();
    if (busy || value.length !== 6) return;
    setBusy(true); setErr("");
    const r = await postJson("/api/auth/phone/verify", { phone, code: value });
    if (!r.ok) { setBusy(false); setErr(errorOf(r)); return; }
    const m = await fetchMe();
    setBusy(false);
    if (m.signedIn) { setMe(m); setStep("done"); } else setErr("Signed in, but this browser didn't keep the cookie. Allow cookies for this site.");
  }

  async function out() {
    await signOut();
    setMe(null); setStep("phone"); setCode(""); setErr("");
  }

  const bar = <TopBar onHome={() => router.push("/")} />;

  return (
    <div className="run min-h-dvh">
      <MiniBackdrop />
      {bar}
      <main className="sc-setup">
        {step === "phone" && (
          <form className="card sc-setup-card" onSubmit={send}>
            <Mark className="h-10 w-10" />
            <h1 className="run-h1">Sign in with your phone</h1>
            <p className="sc-setup-sub">StanLead texts you a 6-digit code. Use the number you text StanLead from, and your chat, your people and your texts are one network.</p>
            <label className="label" htmlFor="lg-num">Mobile number</label>
            <div className="sc-setup-row lg-phone">
              <label className="sr-only" htmlFor="lg-cc">Country code</label>
              <span className="lg-cc">
                <span aria-hidden>+</span>
                <input id="lg-cc" className="field" value={cc} onChange={e => { setCc(e.target.value.replace(/\D/g, "").slice(0, 3)); setErr(""); }}
                  inputMode="numeric" autoComplete="tel-country-code" aria-label="Country code" />
              </span>
              <input id="lg-num" className="field" value={num} onChange={e => { setNum(e.target.value); setErr(""); }} autoFocus type="tel" inputMode="tel"
                autoComplete="tel-national" placeholder="555 010 0123" aria-invalid={!!err} aria-describedby={err ? "lg-err" : undefined} />
            </div>
            <button type="submit" className="btn btn-primary lg-submit" disabled={busy || wait > 0 || num.replace(/\D/g, "").length < 6}>
              {busy ? "Sending…" : wait > 0 ? `Send code in ${wait}s` : "Text me a code"}
            </button>
            {err && <p id="lg-err" className="sc-error" role="alert">{err}</p>}
            <p className="lg-fine">Message and data rates may apply. Reply STOP to opt out.</p>
          </form>
        )}

        {step === "code" && (
          <form className="card sc-setup-card" onSubmit={verify}>
            <Mark className="h-10 w-10" />
            <h1 className="run-h1">Enter your code</h1>
            <p className="sc-setup-sub">We texted a 6-digit code to <b className="lg-ink">{sentTo}</b>. It works for 10 minutes.</p>
            <label className="label" htmlFor="lg-code">Code</label>
            <input id="lg-code" ref={codeRef} className="field lg-code" value={code} maxLength={6} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}"
              aria-invalid={!!err} aria-describedby={err ? "lg-err" : undefined}
              onChange={e => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                setCode(v); setErr("");
                if (v.length === 6) void verify(undefined, v);   // autofill from the text signs her straight in
              }} />
            {devCode && <p className="lg-fine">Local dev (ALLOW_MOCK=1): your code is <b className="lg-ink">{devCode}</b>.</p>}
            <button type="submit" className="btn btn-primary lg-submit" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Sign in"}</button>
            {err && <p id="lg-err" className="sc-error" role="alert">{err}</p>}
            <p className="lg-actions">
              <button type="button" className="sc-link" disabled={busy || wait > 0} onClick={() => void send()}>{wait > 0 ? `Resend in ${wait}s` : "Resend code"}</button>
              <button type="button" className="sc-link" onClick={() => { setStep("phone"); setErr(""); }}>Use another number</button>
            </p>
          </form>
        )}

        {step === "done" && me && <Done me={me} next={next} onSignOut={() => void out()} onGo={() => router.push(next)} />}
      </main>
    </div>
  );
}

// Signed in. "Link your link too": the link she used before (the chat's, or typed) joins this
// network (D57 alias, the phone stays the canonical key).
function Done({ me, next, onSignOut, onGo }: { me: Extract<Me, { signedIn: true }>; next: string; onSignOut: () => void; onGo: () => void }) {
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [aliases, setAliases] = useState(me.aliases);
  useEffect(() => { const l = storedLink(); if (l && !me.aliases.some(a => l.toLowerCase().includes(a.replace(/^web:/, "")))) setV(l); }, [me.aliases]);

  async function link(e: React.FormEvent) {
    e.preventDefault();
    const alias = cleanOwner(v);
    if (!alias || !/^https?:\/\//i.test(alias)) { setErr("Paste a link to you, like https://github.com/you or your LinkedIn."); return; }
    setBusy(true); setErr(""); setMsg("");
    const r = await postJson("/api/crm/aliases", { owner: me.phone, alias });
    setBusy(false);
    if (!r.ok) { setErr(errorOf(r)); return; }
    const merged = Number(r.j.merged ?? 0);
    setMsg(merged ? `Linked. ${merged} ${merged === 1 ? "person" : "people"} moved into your network.` : "Linked.");
    setAliases(a => [...new Set([...a, String(r.j.alias ?? "")])].filter(Boolean));
    setV("");
  }

  return (
    <div className="card sc-setup-card">
      <Mark className="h-10 w-10" />
      <h1 className="run-h1">You&rsquo;re signed in</h1>
      <p className="sc-setup-sub">Signed in as <b className="lg-ink">{me.masked}</b>. Texting StanLead from this number and using the web app are now one network.</p>
      <form className="lg-link" onSubmit={link}>
        <label className="label" htmlFor="lg-alias">Link your link too</label>
        <p className="lg-fine">If you used StanLead with your GitHub, LinkedIn or site before, link it and everything saved under it moves here.</p>
        <div className="sc-setup-row">
          <input id="lg-alias" className="field" value={v} onChange={e => { setV(e.target.value); setErr(""); setMsg(""); }} inputMode="url" autoComplete="url"
            placeholder="https://github.com/you" aria-invalid={!!err} aria-describedby={err ? "lg-alias-err" : undefined} />
          <button type="submit" className="btn btn-outline" disabled={busy || !v.trim()}>{busy ? "Linking…" : "Link"}</button>
        </div>
        {err && <p id="lg-alias-err" className="sc-error" role="alert">{err}</p>}
        {msg && <p className="lg-ok" role="status">{msg}</p>}
        {aliases.length > 0 && <p className="lg-fine">Also you: {aliases.map(a => a.replace(/^(web|sms):/, "")).join(", ")}</p>}
      </form>
      <button type="button" className="btn btn-primary lg-submit" onClick={onGo}>{next === "/people" ? "Open your people" : "Go to the chat"}</button>
      <p className="lg-actions"><button type="button" className="sc-link" onClick={onSignOut}>Sign out</button></p>
    </div>
  );
}
