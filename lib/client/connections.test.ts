import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectionsBody } from "../schemas";
import { makeApi } from "./api";
import { parseConnections, parseCsv } from "./connections";

// Synthetic, shaped like LinkedIn's export: a "Notes:" preamble, a blank line, then the header.
const CSV = [
  "Notes:",
  '"When exporting your connection data, you may notice that some of the email addresses are missing. You will only see email addresses for connections who have allowed it, see https://help.example/answer, ok"',
  "",
  "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
  "Sam,Ortiz,https://www.linkedin.com/in/sam-ortiz-example,sam@mail.example,Glow Recipe,Brand Manager,15 Mar 2023",
  'Priya,Shah,https://www.linkedin.com/in/priya-shah-example,,"Topicals, Inc.","Head of ""Creator"" Partnerships",02 Jan 2021',
  "Lee,,https://www.linkedin.com/in/lee-example,lee@mail.example,,,01 Feb 2020",
  ",,,,,,",
].join("\r\n");

describe("parseCsv", () => {
  it("handles quotes, doubled quotes, commas inside quotes and CRLF", () => {
    expect(parseCsv('a,"b,c","say ""hi"""\r\nd,e,f')).toEqual([["a", "b,c", 'say "hi"'], ["d", "e", "f"]]);
    expect(parseCsv('x,"multi\nline"\n')).toEqual([["x", "multi\nline"]]);
  });
});

describe("parseConnections (#31)", () => {
  it("skips the Notes lines, reads the columns by name, and never reads the email", () => {
    const { connections, skipped } = parseConnections(CSV);
    expect(skipped).toBe(0);
    expect(connections).toEqual([
      { name: "Sam Ortiz", company: "Glow Recipe", position: "Brand Manager", connectedOn: "15 Mar 2023", url: "https://www.linkedin.com/in/sam-ortiz-example" },
      { name: "Priya Shah", company: "Topicals, Inc.", position: 'Head of "Creator" Partnerships', connectedOn: "02 Jan 2021", url: "https://www.linkedin.com/in/priya-shah-example" },
      { name: "Lee", connectedOn: "01 Feb 2020", url: "https://www.linkedin.com/in/lee-example" },
    ]);
    expect(JSON.stringify(connections)).not.toMatch(/@mail\.example|email/i);
  });

  it("reads the export without Company / Position columns (from Dec 20, 2026)", () => {
    const csv = ["Notes:", '"Some note"', "", "First Name,Last Name,URL,Email Address,Connected On",
      "Sam,Ortiz,https://www.linkedin.com/in/sam-ortiz-example,sam@mail.example,15 Mar 2023",
      "Priya,Shah,,,02 Jan 2021"].join("\r\n");
    const { connections, skipped } = parseConnections(csv);
    expect(skipped).toBe(0);
    expect(connections).toEqual([
      { name: "Sam Ortiz", connectedOn: "15 Mar 2023", url: "https://www.linkedin.com/in/sam-ortiz-example" },
      { name: "Priya Shah", connectedOn: "02 Jan 2021" },
    ]);
    expect(ConnectionsBody.safeParse({ connections }).success).toBe(true);
    expect(JSON.stringify(connections)).not.toMatch(/@mail\.example/);
  });

  it("rejects a file that isn't a connections export", () => {
    expect(() => parseConnections("Name,Phone\nSam,123")).toThrow(/Connections\.csv/);
  });
});

describe("the connections request payload (#31)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("has no email field, even if the caller's objects carry one, and passes the strict schema", async () => {
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent.push(String(init.body));
      return Response.json({ ok: true, events: [], matched: 0, added: 0 });
    });
    const { connections } = parseConnections(CSV);
    const leaky = connections.map(c => ({ ...c, email: "sam@mail.example" }));
    await makeApi({ mock: false }).connections("r_1", leaky);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toMatch(/email|@mail\.example/i);
    expect(ConnectionsBody.safeParse(JSON.parse(sent[0])).success).toBe(true);
  });

  it("the server schema rejects a row with an email", () => {
    const r = ConnectionsBody.safeParse({ connections: [{ name: "Sam Ortiz", email: "sam@mail.example" }] });
    expect(r.success).toBe(false);
  });
});
