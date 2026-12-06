// LinkedIn Connections.csv (#31), parsed in the browser. Pure. The export starts with a few
// "Notes:" lines before the header row; its columns are First Name, Last Name, URL, Email Address,
// Company, Position, Connected On (from Dec 20, 2026 without Company and Position; columns are read
// by name, so both shapes work). The email column is never read, so it can't be sent.
import type { Connection } from "../types";

// RFC 4180-ish: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const key = (h: string) => h.trim().toLowerCase();

export type ParsedConnections = { connections: Connection[]; skipped: number };

/** Throws when no header row is found (not a Connections.csv). */
export function parseConnections(text: string): ParsedConnections {
  const rows = parseCsv(text);
  const at = rows.findIndex(r => r.map(key).includes("first name") && r.map(key).includes("last name"));
  if (at < 0) throw new Error("This doesn't look like LinkedIn's Connections.csv (no First Name / Last Name header)");
  const col = (name: string) => rows[at].map(key).indexOf(name);
  const [first, last, url, company, position, on] = ["first name", "last name", "url", "company", "position", "connected on"].map(col);
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const out: Connection[] = [];
  let skipped = 0;
  for (const r of rows.slice(at + 1)) {
    if (r.every(c => !c.trim())) continue;
    const name = `${get(r, first)} ${get(r, last)}`.trim().replace(/\s+/g, " ");
    if (!name) { skipped++; continue; }
    const c: Connection = { name: name.slice(0, 120) };
    const add = (k: Exclude<keyof Connection, "name">, v: string, max: number) => { if (v) c[k] = v.slice(0, max); };
    add("company", get(r, company), 200);
    add("position", get(r, position), 200);
    add("connectedOn", get(r, on), 40);
    add("url", get(r, url), 300);
    out.push(c);
  }
  return { connections: out, skipped };
}
