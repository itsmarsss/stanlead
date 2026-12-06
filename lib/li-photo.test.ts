// D62: LinkedIn photos are urls her browser read, stored additively (newest non-empty wins), carried
// to runs as the person's photoUrl, and never fetched by the server.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CrmImportBody, importConnections, listPeople, savePerson } from "./crm";
import { db, type CrmRow } from "./db";
import { resetEnvForTests } from "./env";
import { LiIngestBody } from "./li-graph";
import { adoptPhoto, liPhotoUrl } from "./li-photo";
import { ingest, lookup } from "./li-store";
import { mergeRows } from "./owners";
import type { Person } from "./types";

const OWNER = "web:linkedin.com/in/sam-example";
const PHOTO = (v: string) => `https://media.licdn.com/dms/image/v2/C4E03AQ${v}/profile-displayphoto-shrink_100_100/0/1?e=1&v=beta&t=x`;
const ANA = "https://www.linkedin.com/in/ana-77/";

beforeEach(() => { vi.stubEnv("MEMORY", "1"); resetEnvForTests(); });
afterEach(() => { db().exec("DELETE FROM known_people; DELETE FROM crm_evidence; DELETE FROM li_people; DELETE FROM li_links;"); });

describe("LinkedIn photos (D62)", () => {
  it("bodies keep a media.licdn.com photo and drop anything else, never failing the batch", () => {
    const body = CrmImportBody.parse({ owner: OWNER, source: "linkedin", people: [
      { name: "Ana de la Cruz", url: ANA, photo: PHOTO("a") },
      { name: "Bo Chen", url: "https://www.linkedin.com/in/bo/", photo: "https://evil.example/face.jpg" },
      { name: "Cy Park", url: "https://www.linkedin.com/in/cy/", photo: "data:image/gif;base64,AAAA" },
    ] });
    expect(body.people.map(p => p.photo)).toEqual([PHOTO("a"), undefined, undefined]);
    const li = LiIngestBody.parse({ owner: OWNER, people: [{ url: ANA, name: "Ana de la Cruz", degree: 2, photo: "https://static.licdn.com/aero-v1/sc/h/ghost" }] });
    expect(li.people[0].photo).toBeUndefined();
    expect(liPhotoUrl(`https://media.licdn.com/dms/image/${"x".repeat(1_000)}`)).toBeUndefined();
  });

  it("an import stores the photo on her CRM row and her graph; a newer one wins, a missing one keeps it", () => {
    importConnections(OWNER, [{ name: "Ana de la Cruz", url: ANA, photo: PHOTO("a") }], 1);
    expect(listPeople(OWNER)[0].photoUrl).toBe(PHOTO("a"));
    expect(lookup(OWNER, { url: ANA })[0].photoUrl).toBe(PHOTO("a"));
    importConnections(OWNER, [{ name: "Ana de la Cruz", url: ANA }], 2);
    expect(listPeople(OWNER)[0].photoUrl).toBe(PHOTO("a"));
    expect(lookup(OWNER, { url: ANA })[0].photoUrl).toBe(PHOTO("a"));
    importConnections(OWNER, [{ name: "Ana de la Cruz", url: ANA, photo: PHOTO("b") }], 3);
    expect(listPeople(OWNER)[0].photoUrl).toBe(PHOTO("b"));
    ingest(OWNER, { people: [{ url: ANA, name: "Ana de la Cruz", degree: 2, photo: PHOTO("c") }] }, 4);
    expect(lookup(OWNER, { url: ANA })[0]).toMatchObject({ degree: 1, photoUrl: PHOTO("c") });
  });

  it("a save carries the profile's photo and keeps it on a later save without one", () => {
    savePerson(OWNER, { owner: OWNER, person: { name: "Ana de la Cruz", url: ANA, photo: PHOTO("a") }, closeness: 2 }, 1);
    savePerson(OWNER, { owner: OWNER, person: { name: "Ana de la Cruz", url: ANA }, note: "met at Creator Week" }, 2);
    expect(listPeople(OWNER)[0]).toMatchObject({ photoUrl: PHOTO("a"), note: "met at Creator Week" });
  });

  it("an alias merge keeps the newer row's photo", () => {
    const row = (over: Partial<CrmRow>): CrmRow => ({ ownerKey: OWNER, personKey: "ana", name: "Ana de la Cruz", source: "save", firstSeen: 1, lastSeen: 1, ...over });
    expect(mergeRows(row({ lastSeen: 1, photoUrl: PHOTO("old") }), row({ lastSeen: 5, photoUrl: PHOTO("new") })).photoUrl).toBe(PHOTO("new"));
    expect(mergeRows(row({ lastSeen: 9, photoUrl: PHOTO("keep") }), row({ lastSeen: 5, photoUrl: PHOTO("other") })).photoUrl).toBe(PHOTO("keep"));
    expect(mergeRows(row({ lastSeen: 9 }), row({ lastSeen: 5, photoUrl: PHOTO("only") })).photoUrl).toBe(PHOTO("only"));
  });

  it("a run's person takes the photo only when they have none (their target card too)", () => {
    const d: Person = { id: "d", name: "Ana de la Cruz", aliases: [], handles: [], urls: [] };
    const snap = { people: { d }, targets: [{ person: { ...d } }] };
    expect(adoptPhoto(snap, "d", "https://evil.example/x.jpg")).toBe(false);
    expect(adoptPhoto(snap, "d", PHOTO("a"))).toBe(true);
    expect(snap.people.d.photoUrl).toBe(PHOTO("a"));
    expect(snap.targets[0].person.photoUrl).toBe(PHOTO("a"));
    expect(adoptPhoto(snap, "d", PHOTO("b"))).toBe(false);
    expect(snap.people.d.photoUrl).toBe(PHOTO("a"));
  });
});
