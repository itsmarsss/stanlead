// D54: the LinkedIn loop with fake deps: no browser, no linkedin.com.
import { describe, expect, it } from "vitest";
import { allowedLinkedInUrl, type LiPerson, type PageCmd, type PageRead, type PageReply } from "./li-read";
import { LinkedInRunner, type LiEvent, type LiTarget } from "./li-runner";

const P = (n: string): LiPerson => ({ name: n, url: `https://www.linkedin.com/in/${n.toLowerCase().replace(/ /g, "-")}/` });
const PROFILE = "https://www.linkedin.com/in/lorinda-chaney/";
const MUTUALS = "https://www.linkedin.com/search/results/people/?facetConnectionOf=%5B%22x%22%5D";
const T: LiTarget = { runId: "r_1", dId: "lorinda", name: "Lorinda Chaney", org: "Shopify", linkedinUrl: PROFILE };

const read = (url: string, o: Partial<PageRead> = {}): PageReply => ({
  ok: true, url, title: "LinkedIn", text: "x".repeat(5000), kind: allowedLinkedInUrl(url).ok ? (allowedLinkedInUrl(url) as { kind: PageRead["kind"] }).kind : "other",
  connections: [], results: [], controls: { showMore: false, next: false }, ...o,
});

function harness(pages: (url: string, n: number) => PageReply) {
  const opened: string[] = [], posts: { t: LiTarget; mutuals: LiPerson[] }[] = [], events: LiEvent[] = [], cmds: PageCmd[] = [];
  let url = "", n = 0;
  const r = new LinkedInRunner({
    open: async u => { opened.push(u); url = u; n = 0; },
    page: async c => { cmds.push(c); if (c.op === "read") return pages(url, n++); if (c.op === "click") return { ok: true, clicked: c.control }; return { ok: true, scrolled: true }; },
    close: async () => {},
    importBatch: async p => ({ saved: p.length }),
    postMutuals: async (t, mutuals) => { posts.push({ t, mutuals }); return { added: mutuals.length, matched: 0, tapped: mutuals.length, paths: 1 }; },
    sleep: async () => {},
    emit: e => events.push(e),
  });
  return { r, opened, posts, events, cmds };
}

describe("LinkedInRunner.mutuals", () => {
  it("reads two pages of mutuals, posts once, and reports per target", async () => {
    const h = harness((url, n) => url === PROFILE
      ? read(url, { profile: { name: "Lorinda Chaney", mutualCount: 3, mutualsUrl: MUTUALS } })
      : n === 0 ? read(url, { results: [P("Paul Neuhart"), P("Cole Ashworth")], controls: { showMore: false, next: true } })
      : read(url, { results: [P("Ana de la Cruz")], controls: { showMore: false, next: false } }));
    await h.r.mutuals([T]);
    expect(h.opened).toEqual([PROFILE, MUTUALS]);
    expect(h.posts).toHaveLength(1);
    expect(h.posts[0].mutuals.map(m => m.name)).toEqual(["Paul Neuhart", "Cole Ashworth", "Ana de la Cruz"]);
    expect(h.cmds.filter(c => c.op === "click")).toEqual([{ op: "click", control: "next" }]);
    expect(h.r.results).toEqual([{ dId: "lorinda", name: "Lorinda Chaney", found: 3, paths: 1, profileUrl: PROFILE,
      mutuals: [P("Paul Neuhart"), P("Cole Ashworth"), P("Ana de la Cruz")] }]);
    expect(h.r.state).toBe("done");
  });
  it("a list longer than the profile's count keeps only the people the profile names", async () => {
    const h = harness(url => url === PROFILE
      ? read(url, { profile: { name: "Lorinda Chaney", mutualCount: 1, mutualsUrl: MUTUALS, mutualHint: ["Dietrich van Loorn"] } })
      : read(url, { results: [P("Dietrich van Loorn"), P("Oskar Ahn-Clifford"), P("Byron Wolcott")] }));
    await h.r.mutuals([T]);
    expect(h.posts[0].mutuals.map(m => m.name)).toEqual(["Dietrich van Loorn"]);
    expect(h.r.results[0]).toMatchObject({ found: 1, note: expect.stringMatching(/showed 3 people .* says 1/) });
  });
  it("never posts the profile's hint names when the list can't be read", async () => {
    const h = harness(url => url === PROFILE
      ? read(url, { profile: { name: "Lorinda Chaney", mutualCount: 3, mutualsUrl: MUTUALS, mutualHint: ["Dietrich van Loorn"] } })
      : read(url, { results: [] }));
    await h.r.mutuals([T]);
    expect(h.posts[0].mutuals).toEqual([]);
    expect(h.r.results[0]).toMatchObject({ found: 0, note: expect.stringMatching(/couldn't read the list/) });
  });
  it("posts only name, headline and url (the server's schema), keeping location for the chat", async () => {
    const h = harness(url => url === PROFILE
      ? read(url, { profile: { name: "Lorinda Chaney", mutualCount: 1, mutualsUrl: MUTUALS } })
      : read(url, { results: [{ ...P("Dietrich van Loorn"), headline: "CTO at Wealthsimple", location: "Toronto, Ontario, Canada" }] }));
    await h.r.mutuals([T]);
    expect(h.posts[0].mutuals).toEqual([{ ...P("Dietrich van Loorn"), headline: "CTO at Wealthsimple" }]);
    expect(h.r.results[0].mutuals?.[0].location).toBe("Toronto, Ontario, Canada");
  });
  it("stops at a LinkedIn wall and sends nothing from it", async () => {
    const h = harness(url => ({ ok: true, url, title: "Security Verification | LinkedIn", text: "Let's do a quick security check", kind: "other", connections: [], results: [], controls: { showMore: false, next: false } }));
    await h.r.mutuals([T]);
    expect(h.posts).toHaveLength(0);
    expect(h.r.state).toBe("stopped");
    expect(h.r.status).toMatch(/Stopped at LinkedIn's sign-in or security check/);
  });
  it("never opens a forbidden url, even if a page links one", async () => {
    const h = harness(url => read(url, { profile: { name: "Lorinda Chaney", mutualCount: 2, mutualsUrl: "https://www.linkedin.com/messaging/thread/1/" } }));
    await h.r.mutuals([T]);
    expect(h.opened).toEqual([PROFILE]);
    expect(h.opened.every(u => allowedLinkedInUrl(u).ok)).toBe(true);
    expect(h.posts).toHaveLength(0);
    expect(h.r.status).toMatch(/refused/);
  });
  it("notes a target LinkedIn can't find by exact name", async () => {
    const h = harness(url => read(url, { results: [P("Lorinda Chung")] }));
    await h.r.mutuals([{ ...T, linkedinUrl: undefined }]);
    expect(h.r.results[0]).toMatchObject({ found: 0, note: "no LinkedIn result with exactly that name" });
    expect(h.posts).toHaveLength(0);
  });
});

describe("LinkedInRunner.sync", () => {
  it("reads connections until nothing new appears and saves them in batches", async () => {
    const CONN = "https://www.linkedin.com/mynetwork/invite-connect/connections/";
    const h = harness((url, n) => read(url, { connections: n === 0 ? [P("Paul Neuhart"), P("Cole Ashworth")] : n === 1 ? [P("Paul Neuhart"), P("Ana de la Cruz")] : [P("Ana de la Cruz")] }));
    await h.r.sync(100);
    expect(h.opened).toEqual([CONN]);
    expect(h.r.read).toBe(3);
    expect(h.r.saved).toBe(3);
    expect(h.r.state).toBe("done");
  });
});
