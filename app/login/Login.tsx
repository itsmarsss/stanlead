"use client";
// /login: her phone number, then the 6-digit code StanLead texts her. Her phone is her only
// identity (her chat, her people, Text StanLead); a new account then gets one optional step to add
// her name and links, and each link brings the network StanLead already kept under it.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Mark, TopBar } from "@/components/Brand";
import { MiniBackdrop } from "@/components/MiniBackdrop";
import { fetchMe, joinPhone, linksFromFields, maskPhone, needsLinksStep, parseMe, profileErrors, safeNext, signOut, type LinkFields, type Me } from "@/lib/client/auth";
import "../chat/chat.css";
import "./login.css";

type Step = "phone" | "code" | "links" | "done";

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
  r.j.error === "sign_in" ? "Your sign-in ran out. Sign in again."
    : typeof r.j.error === "string" ? r.j.error : r.status === 429 ? "Too many tries. Wait a minute." : `Something went wrong (HTTP ${r.status}).`;

export function Login() {
  const router = useRouter();
  const [step, setStep] = useState<Step | null>(null);
  const [me, setMe] = useState<Me | null>(null);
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
    void fetchMe().then(m => { if (m) { setMe(m); setStep("done"); } else setStep("phone"); });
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
    setSentTo(typeof r.j.masked === "string" ? r.j.masked : maskPhone(phone));
    setDevCode(typeof r.j.code === "string" ? r.j.code : "");
    setWait(Math.ceil(Number(r.j.resendAfterMs ?? 30_000) / 1000));
    setCode("");
    setStep("code");
    requestAnimationFrame(() => codeRef.current?.focus());
  }

  async function verify(e?: React.FormEvent, value = code) {
    e?.preventDefault();
    if (busy || value.length !== 6) return;
    setBusy(true); setErr("");
    const r = await postJson("/api/auth/phone/verify", { phone, code: value, client: "web" });
    if (!r.ok) { setBusy(false); setErr(errorOf(r)); return; }
    const m = parseMe(r.j) ?? await fetchMe();
    setBusy(false);
    if (!m) { setErr("Signed in, but this browser didn't keep the cookie. Allow cookies for this site."); return; }
    setMe(m);
    if (needsLinksStep(m)) setStep("links"); else router.replace(next);
  }

  async function out() {
    await signOut();
    setMe(null); setStep("phone"); setCode(""); setErr("");
  }

  return (
    <div className="run min-h-dvh">
      <MiniBackdrop />
      <TopBar onHome={() => router.push("/")} />
      <main className="sc-setup">
        {step === "phone" && (
          <form className="card sc-setup-card" onSubmit={send}>
            <Mark className="h-10 w-10" />
            <h1 className="run-h1">Sign in with your phone</h1>
            <p className="sc-setup-sub">StanLead texts you a 6-digit code. Your phone is your StanLead account: your chat, your people and your texts with StanLead are one network.</p>
            <label className="label" htmlFor="lg-num">Mobile number</label>
            <div className="sc-setup-row lg-phone">
              <span className="lg-cc">
                <span aria-hidden>+</span>
                <input id="lg-cc" className="field" value={cc} onChange={e => { setCc(e.target.value.replace(/\D/g, "").slice(0, 3)); setErr(""); }}
                  inputMode="numeric" autoComplete="tel-country-code" aria-label="Country code" />
              </span>
              <input id="lg-num" className="field" value={num} onChange={e => { setNum(e.target.value); setErr(""); }} autoFocus type="tel" inputMode="tel"
                autoComplete="tel-national" placeholder="555 010 0100" aria-invalid={!!err} aria-describedby={err ? "lg-err" : undefined} />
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

        {step === "links" && me && (
          <Links me={me} onDone={() => router.replace(next)}
            onSignedOut={() => { setMe(null); setStep("phone"); setErr("Your sign-in ran out. Sign in again."); }} />
        )}
        {step === "done" && me && <Done me={me} next={next} onSignOut={() => void out()} onGo={() => router.push(next)} />}
      </main>
    </div>
  );
}

const FIELD_ERROR: Record<keyof LinkFields, string> = {
  github: "That doesn't look like your GitHub. Paste the link or just your username.",
  linkedin: "That doesn't look like your LinkedIn. Paste the link or just your profile name.",
  website: "That doesn't look like a link. Try https://yoursite.com.",
};

// The one-time step after a new account signs in: her name and links, all optional. Each link
// brings the network StanLead already kept under it into her phone's.
function Links({ me, onDone, onSignedOut }: { me: Me; onDone: () => void; onSignedOut: () => void }) {
  const [name, setName] = useState("");
  const [f, setF] = useState<LinkFields>({ github: "", linkedin: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ field?: keyof LinkFields; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { links, bad } = linksFromFields(f);
    if (bad) { setErr({ field: bad, text: FIELD_ERROR[bad] }); document.getElementById(`lg-${bad}`)?.focus(); return; }
    if (!name.trim() && !links.length) { onDone(); return; }
    setBusy(true); setErr(null);
    const r = await postJson("/api/auth/profile", { ...(name.trim() ? { name: name.trim() } : {}), ...(links.length ? { addLinks: links } : {}) });
    setBusy(false);
    if (r.status === 401) { onSignedOut(); return; }
    // A link already on another phone, or a phone given as a link: say which, and let her fix or skip it.
    const refused = profileErrors(r.j);
    if (refused.length) { setErr({ text: refused.join(" ") }); return; }
    if (!r.ok) { setErr({ text: errorOf(r) }); return; }
    onDone();
  }

  const field = (k: keyof LinkFields, label: string, placeholder: string) => (
    <div className="lg-row">
      <label className="label" htmlFor={`lg-${k}`}>{label}</label>
      <input id={`lg-${k}`} className="field lg-field" value={f[k]} onChange={e => { const v = e.target.value; setF(x => ({ ...x, [k]: v })); setErr(null); }}
        inputMode="url" autoComplete="url" placeholder={placeholder}
        aria-invalid={err?.field === k} aria-describedby={err?.field === k ? "lg-links-err" : undefined} />
    </div>
  );

  return (
    <form className="card sc-setup-card" onSubmit={save}>
      <Mark className="h-10 w-10" />
      <h1 className="run-h1">Add your links</h1>
      <p className="sc-setup-sub">You&rsquo;re signed in as <b className="lg-ink">{me.masked}</b>. Everything here is optional.</p>
      <p className="lg-note">Used StanLead with your GitHub, LinkedIn or site before? Adding that link brings its StanLead network with it: everyone saved under it joins your phone&rsquo;s.</p>
      <div className="lg-row">
        <label className="label" htmlFor="lg-name">Your name</label>
        <input id="lg-name" className="field lg-field" value={name} onChange={e => { setName(e.target.value); setErr(null); }} autoComplete="name" maxLength={80} autoFocus />
      </div>
      {field("github", "GitHub", "github.com/you")}
      {field("linkedin", "LinkedIn", "linkedin.com/in/you")}
      {field("website", "Website", "yoursite.com")}
      {err && <p id="lg-links-err" className="sc-error" role="alert">{err.text}</p>}
      <button type="submit" className="btn btn-primary lg-submit" disabled={busy}>{busy ? "Saving…" : "Save and continue"}</button>
      <p className="lg-actions">
        <button type="button" className="sc-link" disabled={busy} onClick={onDone}>Skip</button>
        <span className="lg-fine">You can change these any time in People.</span>
      </p>
    </form>
  );
}

// Already signed in: where to go, or sign out.
function Done({ me, next, onSignOut, onGo }: { me: Me; next: string; onSignOut: () => void; onGo: () => void }) {
  return (
    <div className="card sc-setup-card">
      <Mark className="h-10 w-10" />
      <h1 className="run-h1">You&rsquo;re signed in</h1>
      <p className="sc-setup-sub">Signed in as <b className="lg-ink">{me.masked}</b>{me.name ? <> ({me.name})</> : null}. Texting StanLead from this number and using the web app are one network.</p>
      <button type="button" className="btn btn-primary lg-submit" onClick={onGo}>{next === "/people" ? "Open your people" : next === "/chat" ? "Go to the chat" : "Continue"}</button>
      <p className="lg-actions"><button type="button" className="sc-link" onClick={onSignOut}>Sign out</button></p>
    </div>
  );
}
