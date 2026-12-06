#!/usr/bin/env node
// Scans the real assets the other agents produce and writes src/generated/assets.json, which
// src/timeline.ts imports. Run automatically before studio/render/still. Safe when nothing exists
// yet: every missing file just means "placeholder" downstream.
//
//   ../footage/manifest.json      per-shot trims, rate and key moments (normalised below)
//   ../footage/S??.mp4            footage clips (ffprobe: duration, size, fps)
//   ../audio/vo/S??.(wav|mp3|m4a) voiceover per shot (ffprobe duration)
//   ../audio/vo/timing.json       per-shot word timings (normalised below)
//   ../audio/music/*              music bed(s)
//   ../audio/sfx/*                sound effects (whoosh / click / ... picked by file name)
//
// Also (re)creates public/footage -> ../../footage and public/audio -> ../../audio symlinks.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VIDEO = path.resolve(APP, "..");
const FOOTAGE = path.join(VIDEO, "footage");
const AUDIO = path.join(VIDEO, "audio");
const PUBLIC = path.join(APP, "public");
const OUT = path.join(APP, "src", "generated", "assets.json");

const AUDIO_EXT = /\.(wav|mp3|m4a|aac|flac|ogg)$/i;
const warn = (...a) => console.warn("[scan]", ...a);

// ---------- symlinks into public/ ----------
fs.mkdirSync(PUBLIC, { recursive: true });
for (const [name, target] of [["footage", FOOTAGE], ["audio", AUDIO]]) {
  const link = path.join(PUBLIC, name);
  try {
    const st = fs.lstatSync(link);
    if (st.isSymbolicLink()) fs.unlinkSync(link);
    else continue; // a real dir someone put there: leave it alone
  } catch {}
  if (fs.existsSync(target)) fs.symlinkSync(path.relative(PUBLIC, target), link);
}

// ---------- helpers ----------
function probe(file) {
  try {
    const raw = execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], { encoding: "utf8" });
    const j = JSON.parse(raw);
    const v = j.streams.find((s) => s.codec_type === "video");
    const a = j.streams.find((s) => s.codec_type === "audio");
    const fpsStr = v?.avg_frame_rate || v?.r_frame_rate || "0/1";
    const [n, d] = fpsStr.split("/").map(Number);
    let width = v?.width, height = v?.height;
    const rot = Number(v?.tags?.rotate ?? v?.side_data_list?.find((s) => s.rotation != null)?.rotation ?? 0);
    if (Math.abs(rot) === 90 || Math.abs(rot) === 270) [width, height] = [height, width];
    return {
      duration: Number(j.format?.duration ?? v?.duration ?? a?.duration ?? 0),
      width, height, fps: d ? n / d : undefined, hasAudio: !!a,
    };
  } catch (e) {
    warn("ffprobe failed for", file, String(e.message || e).split("\n")[0]);
    return null;
  }
}
const readJson = (f) => {
  try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { if (fs.existsSync(f)) warn("bad JSON", f, e.message); return null; }
};
const num = (...vals) => { for (const v of vals) { const n = typeof v === "string" ? Number(v) : v; if (typeof n === "number" && Number.isFinite(n)) return n; } return undefined; };
const rel = (abs) => path.relative(VIDEO, abs).split(path.sep).join("/"); // "footage/S07.mp4"
// "S08", "S08b" (a second clip for one shot), "C1"
const shotId = (s) => { const m = /^(S\d{2})([a-z])?(?![a-z0-9])|^(C\d)/i.exec(String(s)); return m ? (m[3] ? m[3].toUpperCase() : m[1].toUpperCase() + (m[2] ?? "").toLowerCase()) : null; };

// Map {S07:{...}} | {shots:{S07:{...}}} | {shots:[{id:"S07",...}]} | [{id:"S07",...}] → {S07:{...}}
function byShot(json) {
  if (!json) return {};
  let src = json;
  if (!Array.isArray(src) && typeof src === "object") src = src.shots ?? src.clips ?? src.items ?? src;
  const out = {};
  if (Array.isArray(src)) {
    for (const it of src) { const id = shotId(it?.id ?? it?.shot ?? it?.name ?? it?.file ?? ""); if (id) out[id] = it; }
  } else if (src && typeof src === "object") {
    for (const [k, v] of Object.entries(src)) { const id = shotId(k); if (id && v && typeof v === "object") out[id] = v; }
  }
  return out;
}

// ---------- footage ----------
const manifestRaw = readJson(path.join(FOOTAGE, "manifest.json"));
const manifest = byShot(manifestRaw);
const footage = {};
if (fs.existsSync(FOOTAGE)) {
  for (const f of fs.readdirSync(FOOTAGE)) {
    const id = shotId(f);
    if (!id || !/\.(mp4|mov|webm|m4v)$/i.test(f)) continue;
    // Prefer the exact S07.mp4 over takes like S07_t2.mov unless the manifest names a file.
    const exact = /^S\d{2}[a-z]?\.(mp4|mov|webm|m4v)$/i.test(f);
    if (footage[id] && !exact) continue;
    footage[id] = { file: rel(path.join(FOOTAGE, f)) };
  }
}
for (const [id, m] of Object.entries(manifest)) {
  const named = m.file ?? m.src ?? m.path ?? m.video;
  if (named) {
    const abs = path.isAbsolute(named) ? named : path.join(FOOTAGE, named.replace(/^footage\//, ""));
    if (fs.existsSync(abs)) footage[id] = { file: rel(abs) };
    else warn(`manifest ${id}.file not found: ${named}`);
  }
}

function normPoint(x, y, w, h) {
  if (x == null || y == null) return {};
  // > 1 means pixels in the source frame; normalise to 0..1.
  const nx = x > 1.0001 && w ? x / w : x;
  const ny = y > 1.0001 && h ? y / h : y;
  return { x: nx, y: ny };
}
function normRect(r, w, h) {
  if (!r) return undefined;
  const [x, y, rw, rh] = Array.isArray(r) ? r : [r.x ?? r.left, r.y ?? r.top, r.w ?? r.width, r.h ?? r.height];
  if ([x, y, rw, rh].some((v) => typeof v !== "number")) return undefined;
  const px = [x, y, rw, rh].some((v) => v > 1.0001);
  return px && w && h ? [x / w, y / h, rw / w, rh / h] : [x, y, rw, rh];
}
function normMoments(m, info) {
  let list = m.moments ?? m.keyMoments ?? m.key_moments ?? m.keymoments ?? m.timestamps ?? m.events ?? m.marks ?? m.beats ?? [];
  if (!Array.isArray(list) && typeof list === "object") {
    list = Object.entries(list).map(([label, v]) => (typeof v === "number" ? { label, t: v } : { label, ...v }));
  }
  const w = info?.width ?? m.width, h = info?.height ?? m.height;
  const out = [];
  for (const k of list) {
    if (!k) continue;
    let t = num(k.t, k.time, k.at, k.ts, k.sec, k.seconds, k.start, k.timestamp);
    if (t == null && num(k.ms, k.t_ms, k.timeMs) != null) t = num(k.ms, k.t_ms, k.timeMs) / 1000;
    if (t == null) continue;
    const label = String(k.label ?? k.name ?? k.id ?? k.what ?? k.note ?? "");
    const type = String(k.type ?? k.kind ?? k.action ?? (/click|tap|press/i.test(label) ? "click" : "moment")).toLowerCase();
    const pt = normPoint(num(k.x, k.cx, k.point?.[0], k.point?.x), num(k.y, k.cy, k.point?.[1], k.point?.y), w, h);
    out.push({
      t, label, type, ...pt,
      rect: normRect(k.rect ?? k.box ?? k.bbox ?? k.region, w, h),
      zoom: num(k.zoom, k.scale),
      hold: num(k.hold, k.dur, k.duration),
      noZoom: k.zoom === false || k.noZoom === true || undefined,
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

const clips = {};
for (const id of new Set([...Object.keys(footage), ...Object.keys(manifest)])) {
  const m = manifest[id] ?? {};
  const fileRel = footage[id]?.file;
  const info = fileRel ? probe(path.join(VIDEO, fileRel)) : null;
  clips[id] = {
    file: fileRel ?? null,
    duration: info?.duration ?? null,
    width: info?.width ?? num(m.width) ?? null,
    height: info?.height ?? num(m.height) ?? null,
    fps: info?.fps ?? null,
    in: num(m.in, m.trimIn, m.trim_in, m.trim?.in, m.trim?.[0], m.start) ?? null,
    out: num(m.out, m.trimOut, m.trim_out, m.trim?.out, m.trim?.[1], m.end) ?? null,
    rate: num(m.rate, m.speed, m.playbackRate, m.playback_rate) ?? null,
    chrome: m.chrome ?? m.hasChrome ?? null, // true = recording already includes browser chrome
    moments: normMoments(m, info),
    note: m.note ?? m.label ?? m.description ?? null,
    extra: Object.fromEntries(Object.entries(m).filter(([k]) => /elapsed|clock|real/i.test(k))),
  };
}

// ---------- voiceover ----------
const VO_DIR = path.join(AUDIO, "vo");
const timingRaw = readJson(path.join(VO_DIR, "timing.json"));
const timing = byShot(timingRaw);
const vo = {};

function normWords(t) {
  if (!t) return [];
  let words = t.words ?? t.word_timings ?? t.wordTimings ?? t.timestamps ?? t.items ?? null;
  // ElevenLabs-style character alignment → words.
  const al = t.alignment ?? t.normalized_alignment ?? (t.characters ? t : null);
  if (!words && al?.characters) {
    words = []; let cur = null;
    al.characters.forEach((ch, i) => {
      const s = al.character_start_times_seconds[i], e = al.character_end_times_seconds[i];
      if (/\s/.test(ch)) { if (cur) words.push(cur); cur = null; return; }
      if (!cur) cur = { text: "", start: s, end: e };
      cur.text += ch; cur.end = e;
    });
    if (cur) words.push(cur);
  }
  if (!Array.isArray(words)) return [];
  const out = words.map((w) => ({
    text: String(w.text ?? w.word ?? w.w ?? w.token ?? "").trim(),
    start: num(w.start, w.start_time, w.startTime, w.s, w.t0, w.from, w.begin),
    end: num(w.end, w.end_time, w.endTime, w.e, w.t1, w.to),
  })).filter((w) => w.text && w.start != null);
  // Times in ms? (a clip's words rarely start after 100 s)
  if (out.length && out[out.length - 1].start > 200) for (const w of out) { w.start /= 1000; if (w.end != null) w.end /= 1000; }
  out.forEach((w, i) => { if (w.end == null) w.end = out[i + 1]?.start ?? w.start + 0.3; });
  return out;
}

const voFiles = {};
if (fs.existsSync(VO_DIR)) {
  for (const f of fs.readdirSync(VO_DIR)) {
    const id = shotId(f);
    if (!id || !AUDIO_EXT.test(f)) continue;
    // Prefer wav, and the exact "S05.wav" over variants.
    const score = (/^S\d{2}\.\w+$/i.test(f) ? 2 : 0) + (/\.wav$/i.test(f) ? 1 : 0);
    if (!voFiles[id] || score > voFiles[id].score) voFiles[id] = { f, score };
  }
}
for (const id of new Set([...Object.keys(voFiles), ...Object.keys(timing)])) {
  const t = timing[id] ?? {};
  // A sidecar S05.words.json (tts.py output) also counts as timing.
  const side = readJson(path.join(VO_DIR, `${id}.words.json`));
  const file = voFiles[id] ? path.join(VO_DIR, voFiles[id].f) : null;
  const info = file ? probe(file) : null;
  const words = normWords(t).length ? normWords(t) : normWords(side);
  if (!file) { warn(`timing for ${id} but no audio file; ignoring`); continue; }
  vo[id] = {
    file: rel(file),
    duration: info?.duration ?? num(t.duration, t.dur, t.length, t.seconds) ?? null,
    // Optional trim inside the VO file (leading/trailing silence), seconds.
    in: num(t.in, t.trimIn, t.speech_start, t.speechStart) ?? null,
    out: num(t.out, t.trimOut, t.speech_end, t.speechEnd) ?? null,
    text: t.text ?? side?.text ?? null,
    words,
    sentences: Array.isArray(t.sentences) ? t.sentences.map((x) => ({ text: String(x.text ?? ""), start: num(x.start), end: num(x.end) })).filter((x) => x.start != null && x.end != null) : [],
  };
}

// ---------- music + sfx ----------
// Integrated loudness (EBU R128), cached by size+mtime so rescans stay fast.
const LCACHE = path.join(APP, "src", "generated", "loudness-cache.json");
const lcache = readJson(LCACHE) ?? {};
function loudness(abs) {
  const st = fs.statSync(abs); const key = `${abs}:${st.size}:${st.mtimeMs}`;
  if (lcache[key] != null) return lcache[key];
  try {
    const r = execFileSync("sh", ["-c", `ffmpeg -hide_banner -nostats -i "${abs}" -af ebur128 -f null - 2>&1 | grep -A1 "Integrated loudness" | tail -1`], { encoding: "utf8" });
    const m = /I:\s*(-?[\d.]+)/.exec(r); const v = m ? Number(m[1]) : null;
    lcache[key] = v; fs.mkdirSync(path.dirname(LCACHE), { recursive: true }); fs.writeFileSync(LCACHE, JSON.stringify(lcache, null, 1));
    return v;
  } catch { return null; }
}
const listAudio = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => AUDIO_EXT.test(f)).sort() : []);
const music = listAudio(path.join(AUDIO, "music")).map((f) => {
  const abs = path.join(AUDIO, "music", f);
  return { file: rel(abs), name: f, duration: probe(abs)?.duration ?? null, lufs: loudness(abs) };
});
const sfx = listAudio(path.join(AUDIO, "sfx")).map((f) => {
  const abs = path.join(AUDIO, "sfx", f);
  return { file: rel(abs), name: f, duration: probe(abs)?.duration ?? null };
});

// ---------- v2 (StanLead film): audio/v2, footage/v2 ----------
const V2A = path.join(AUDIO, "v2");
const V2F = path.join(FOOTAGE, "v2");
function v2scan() {
  const out = { vo: {}, vouch: null, music: [], cues: [], sfx: [], footage: {} };
  // VO: B02.wav … B11.wav (+ timing.json, same normalisation as v1)
  const voDir = path.join(V2A, "vo");
  const t2 = byShotV2(readJson(path.join(voDir, "timing.json")));
  if (fs.existsSync(voDir)) {
    for (const f of fs.readdirSync(voDir)) {
      const m = /^(B\d{2})\.(wav|mp3|m4a)$/i.exec(f);
      if (!m) continue;
      const id = m[1].toUpperCase(), abs = path.join(voDir, f);
      if (out.vo[id] && /\.mp3$/i.test(f)) continue; // prefer wav
      const t = t2[id] ?? {};
      out.vo[id] = {
        file: rel(abs), duration: probe(abs)?.duration ?? num(t.duration) ?? null,
        in: num(t.in, t.speech_start) ?? null, out: num(t.out, t.speech_end) ?? null,
        // the audio agent's placement on the music edit ("1:15.6" → 75.6 s)
        scriptIn: (() => { const m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(String(t.script_in ?? t.film_in ?? "")); return m ? Number(m[1]) * 60 + Number(m[2]) : num(t.film_in) ?? null; })(),
        text: t.text ?? null, words: normWords(t),
        sentences: Array.isArray(t.sentences) ? t.sentences.map((x) => ({ text: String(x.text ?? ""), start: num(x.start), end: num(x.end) })).filter((x) => x.start != null) : [],
      };
    }
    // the example vouch voice (scratch TTS), if the audio agent makes one
    for (const f of fs.readdirSync(voDir)) {
      if (/^vouch.*\.(wav|mp3)$/i.test(f)) {
        const abs = path.join(voDir, f);
        const vt = readJson(path.join(voDir, f.replace(/\.(wav|mp3)$/i, "") + "-timing.json")) ?? readJson(path.join(voDir, "vouch-timing.json"));
        out.vouch = { file: rel(abs), duration: probe(abs)?.duration ?? null, words: normWords(vt ?? {}), text: vt?.text ?? null };
        break;
      }
    }
  }
  // the example vouch voice may sit at audio/v2/vouch-example.wav (+ vouch-timing.json)
  if (!out.vouch) {
    for (const f of fs.existsSync(V2A) ? fs.readdirSync(V2A) : []) {
      if (!/^vouch.*\.(wav|mp3)$/i.test(f)) continue;
      const abs = path.join(V2A, f);
      const vt = readJson(path.join(V2A, "vouch-timing.json"));
      const shot = vt?.shots?.[0] ?? vt ?? {};
      out.vouch = { file: rel(abs), duration: probe(abs)?.duration ?? null, words: normWords(shot), text: shot.text ?? null };
      break;
    }
  }
  // Music: top-level files in audio/v2/music (work/ and source/ are the audio agent's scratch)
  const mDir = path.join(V2A, "music");
  if (fs.existsSync(mDir)) {
    for (const f of fs.readdirSync(mDir).sort()) {
      if (!AUDIO_EXT.test(f)) continue;
      const abs = path.join(mDir, f);
      out.music.push({ file: rel(abs), name: f, duration: probe(abs)?.duration ?? null, lufs: loudness(abs) });
    }
    const cues = readJson(path.join(mDir, "cues.json"));
    out.cues = normCues(cues);
    out.cuesRaw = cues ?? null;
  }
  // SFX: index.json (file, duration, sync, suggested_gain_db, description)
  const sIdx = readJson(path.join(V2A, "sfx", "index.json"));
  if (Array.isArray(sIdx)) {
    out.sfx = sIdx.filter((x) => x?.file && fs.existsSync(path.join(V2A, "sfx", x.file)))
      .map((x) => ({ file: rel(path.join(V2A, "sfx", x.file)), name: x.file, duration: num(x.duration) ?? null, sync: num(x.sync) ?? 0, gainDb: num(x.suggested_gain_db, x.gain_db) ?? -12, description: x.description ?? "" }));
  }
  // Proof inserts: footage/v2/manifest.json (P1…P5, raw + -masked variants)
  const fm = readJson(path.join(V2F, "manifest.json"));
  const shots = fm ? (Array.isArray(fm) ? fm : fm.shots ?? fm.inserts ?? fm.clips ?? fm) : {};
  const entries = Array.isArray(shots) ? shots.map((x) => [x.id ?? x.name, x]) : Object.entries(shots);
  for (const [id, x] of entries) {
    if (!id || !x || typeof x !== "object") continue;
    const pick = (name) => { if (!name) return null; const abs = path.isAbsolute(name) ? name : path.join(V2F, String(name).replace(/^(video\/)?footage\/v2\//, "")); return fs.existsSync(abs) ? abs : null; };
    const masked = pick(x.masked ?? x.fileMasked ?? x.file_masked) ?? (x.file ? pick(String(x.file).replace(/(\.\w+)$/, "-masked$1")) : null);
    const raw = pick(x.file ?? x.src ?? x.raw);
    const abs = masked ?? raw;
    if (!abs) continue;
    const info = probe(abs);
    out.footage[id] = {
      file: rel(abs), masked: !!masked, duration: info?.duration ?? num(x.duration) ?? null, width: info?.width ?? null, height: info?.height ?? null,
      in: num(x.in, x.trimIn, x.start) ?? null, out: num(x.out, x.trimOut, x.end) ?? null,
      label: x.label ?? x.caption ?? null, beat: x.beat ?? null, live: !!(x.live ?? /live/i.test(String(x.label ?? x.source ?? ""))),
      moments: normMoments(x, info), note: x.description ?? x.note ?? null,
    };
  }
  return out;
}
function byShotV2(json) {
  if (!json) return {};
  let src = Array.isArray(json) ? json : json.shots ?? json.lines ?? json.beats ?? json;
  const o = {};
  if (Array.isArray(src)) { for (const it of src) { const id = String(it?.id ?? "").toUpperCase(); if (/^B\d{2}$/.test(id)) o[id] = it; } }
  else for (const [k, v] of Object.entries(src)) if (/^B\d{2}$/i.test(k) && v && typeof v === "object") o[k.toUpperCase()] = v;
  return o;
}
function normCues(j) {
  if (!j) return [];
  let list = Array.isArray(j) ? j : j.cues ?? j.markers ?? j.beats ?? j.hits ?? null;
  if (!list && typeof j === "object") list = Object.entries(j).filter(([, v]) => typeof v === "number" || (v && typeof v === "object")).map(([k, v]) => (typeof v === "number" ? { label: k, t: v } : { label: k, ...v }));
  if (!Array.isArray(list)) return [];
  return list.map((c) => (typeof c === "number" ? { t: c, label: "" } : { t: num(c.t, c.time, c.at, c.sec, c.seconds, c.start), label: String(c.label ?? c.name ?? c.beat ?? c.id ?? c.kind ?? ""), kind: c.kind ?? c.type ?? null }))
    .filter((c) => c.t != null).sort((a, b) => a.t - b.t);
}
const v2 = v2scan();

// ---------- deck walkthrough: footage/deck + audio/deck ----------
function deckScan() {
  const FD = path.join(FOOTAGE, "deck"), AD = path.join(AUDIO, "deck");
  const out = { video: null, schedule: [], steps: [] };
  const vid = path.join(FD, "deck-walk.mp4");
  if (fs.existsSync(vid)) { const i = probe(vid); out.video = { file: rel(vid), duration: i?.duration ?? null, width: i?.width ?? null, height: i?.height ?? null }; }
  const sch = readJson(path.join(FD, "schedule.json"));
  const schList = Array.isArray(sch) ? sch : sch?.steps ?? sch?.schedule ?? [];
  out.schedule = schList.map((x) => ({ deck: num(x.deck, x.slide), step: num(x.step) ?? 0, t: num(x.t, x.time, x.start, x.at) })).filter((x) => x.deck != null && x.t != null);
  const steps = readJson(path.join(AD, "steps.json"));
  const tim = readJson(path.join(AD, "timing.json"));
  const tList = tim ? (Array.isArray(tim) ? tim : tim.shots ?? tim.steps ?? []) : [];
  for (const st of Array.isArray(steps) ? steps : steps?.steps ?? []) {
    const f = st.file ? (path.isAbsolute(st.file) ? st.file : fs.existsSync(path.join(AD, st.file)) ? path.join(AD, st.file) : path.join(AD, "vo", path.basename(st.file))) : null;
    if (!f || !fs.existsSync(f)) continue;
    const key = path.basename(f).replace(/\.\w+$/, "");
    const t = tList.find((x) => String(x.id ?? "") === key || path.basename(String(x.file ?? "")).replace(/\.\w+$/, "") === key) ?? {};
    out.steps.push({ deck: num(st.deck), step: num(st.step) ?? 0, file: rel(f), text: st.text ?? t.text ?? "", duration: probe(f)?.duration ?? num(st.dur) ?? null, words: normWords(t) });
  }
  return out;
}
const deck = deckScan();
console.log(`[scan deck] video: ${deck.video ? deck.video.duration?.toFixed(1) + "s" : "none"} | schedule: ${deck.schedule.length} | vo steps: ${deck.steps.length} (${deck.steps.filter((x) => x.words.length).length} timed)`);

const result = { generatedAt: new Date().toISOString(), clips, vo, music, sfx, v2, deck };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const prev = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
const next = JSON.stringify(result, null, 1) + "\n";
// Don't touch the file (and retrigger studio hot reload) if only the timestamp changed.
const strip = (s) => s.replace(/"generatedAt":[^\n]*\n/, "");
if (strip(prev) !== strip(next)) fs.writeFileSync(OUT, next);

const have = (o) => Object.entries(o).filter(([, v]) => v.file).map(([k]) => k).join(" ") || "none";
console.log(`[scan v2] vo: ${Object.keys(v2.vo).join(" ") || "none"} | vouch: ${v2.vouch ? "yes" : "no"} | music: ${v2.music.length} | cues: ${v2.cues.length} | sfx: ${v2.sfx.length} | inserts: ${Object.keys(v2.footage).join(" ") || "none"}`);
console.log(`[scan] footage: ${have(clips)} | vo: ${have(vo)} | timing: ${Object.values(vo).filter((v) => v.words.length).length} shots | music: ${music.length} | sfx: ${sfx.length}`);
