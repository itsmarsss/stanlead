import { describe, expect, it } from "vitest";
import { blockedSiteOf, buildQueue, detectWall, isPublicPage, MAX_GAP_MS, MIN_GAP_MS, nextGap, originsFor, planMessage } from "./scout-plan";
import manifest from "../static/manifest.json";

const person = (personKey: string, urls: string[], lastSeen = 1) => ({ personKey, name: personKey, urls, lastSeen });

describe("site policy", () => {
  it("blocks the social sites whose terms forbid automation, and nothing else", () => {
    expect(blockedSiteOf("https://www.linkedin.com/in/cole")).toBe("linkedin");
    expect(blockedSiteOf("https://ca.linkedin.com/in/cole")).toBe("linkedin");
    expect(blockedSiteOf("https://m.facebook.com/cole")).toBe("facebook");
    expect(blockedSiteOf("https://twitter.com/cole")).toBe("x");
    expect(blockedSiteOf("https://x.com/cole")).toBe("x");
    expect(blockedSiteOf("https://www.instagram.com/maya/")).toBe("instagram");
    expect(blockedSiteOf("https://www.tiktok.com/@maya")).toBe("tiktok");
    for (const u of ["https://github.com/cole", "https://cole.substack.com/", "https://medium.com/@cole", "https://www.youtube.com/@cole/about", "https://box.com", "https://notx.com"])
      expect(blockedSiteOf(u)).toBeNull();
  });

  it("visits only public http(s) pages", () => {
    expect(isPublicPage("https://cole.dev/about")).toBe(true);
    for (const u of ["http://localhost:3000/x", "http://192.168.0.1/", "chrome://settings", "file:///etc/passwd", "https://printer.local/", "not a url"])
      expect(isPublicPage(u)).toBe(false);
  });
});

describe("buildQueue", () => {
  const people = [
    person("cole", ["https://www.linkedin.com/in/cole", "https://cole.dev/", "https://github.com/cole"], 5),
    person("paul", ["https://getsubmarine.com/blog/hallway-chat", "https://x.com/paul"], 1),
    person("ana", ["https://cole.dev", "http://localhost:3000/me"], 3),
  ];

  it("drops blocked sites by default; oldest first, one page per person per round; each url once", () => {
    expect(buildQueue(people).map(q => `${q.personKey} ${q.url}`)).toEqual([
      "paul https://getsubmarine.com/blog/hallway-chat",
      "ana https://cole.dev",          // ana is staler than cole, so the shared page is read for her
      "cole https://github.com/cole",
    ]);
  });

  it("includes a blocked site only when the user allowed it", () => {
    const q = buildQueue(people, { linkedin: true });
    expect(q.map(x => x.url)).toContain("https://www.linkedin.com/in/cole");
    expect(q.map(x => x.url)).not.toContain("https://x.com/paul");
  });

  it("stops at the session cap", () => {
    const many = Array.from({ length: 40 }, (_, i) => person(`p${i}`, [`https://p${i}.example/`]));
    expect(buildQueue(many)).toHaveLength(30);
    expect(buildQueue(many, {}, 5)).toHaveLength(5);
  });

  it("asks Chrome for exactly the origins it will visit", () => {
    expect(originsFor(buildQueue(people))).toEqual([
      "https://*.getsubmarine.com/*", "http://*.getsubmarine.com/*", "https://*.cole.dev/*", "http://*.cole.dev/*", "https://*.github.com/*", "http://*.github.com/*",
    ]);
  });

  it("asks only for patterns inside the manifest's optional host permissions (Chrome refuses anything else)", () => {
    const allowed = manifest.optional_host_permissions.map(p => p.split("://")[0]);
    const origins = originsFor([{ url: "https://cole.dev/" }, { url: "http://www.example.org/a" }]);
    expect(origins.length).toBeGreaterThan(0);
    for (const o of origins) {
      expect(o).not.toMatch(/^\*:/);
      expect(allowed).toContain(o.split("://")[0]);
    }
  });
});

describe("pace and walls", () => {
  it("waits 6–10 s between pages", () => {
    expect(nextGap(0)).toBe(MIN_GAP_MS);
    expect(nextGap(1)).toBe(MAX_GAP_MS);
    expect(nextGap(0.5)).toBe(8_000);
  });

  const page = (title: string, text = "x".repeat(4000), url = "https://cole.dev/") => ({ title, text, url });
  it("stops on login walls, captchas and rate limits", () => {
    expect(detectWall(page("Just a moment...", "Checking your browser"))?.kind).toBe("captcha");
    expect(detectWall(page("Cole", "Please verify you are human. Press and hold."))?.kind).toBe("captcha");
    expect(detectWall(page("429 Too Many Requests", "Too many requests"))?.kind).toBe("rate-limit");
    expect(detectWall(page("Sign In | LinkedIn"))?.kind).toBe("login");
    expect(detectWall(page("LinkedIn", "Join now to see what you are missing", "https://www.linkedin.com/authwall?trk=x"))?.kind).toBe("login");
    expect(detectWall(page("Medium", "Sign in to continue reading. Create an account."))?.kind).toBe("login");
  });

  it("lets ordinary pages through, even with a Sign in link or the word captcha deep in a long post", () => {
    expect(detectWall(page("A new chapter · Cole Atkinson", `Sign in\nAbout\n${"I wrote about my move to Lightspeed. ".repeat(100)}`))).toBeNull();
    expect(detectWall(page("Why captcha UX is broken", `${"long essay ".repeat(400)} captcha`))).toBeNull();
  });
});

describe("plan message", () => {
  const ctx = { owner: "https://github.com/me", base: "http://localhost:3000" };
  it("says what will be opened", () => {
    const people = [person("a", ["https://a.dev"]), person("b", ["https://b.dev", "https://github.com/b"])];
    expect(planMessage(people, buildQueue(people), ctx)).toBe("3 pages for 2 of your 2 saved people, on 3 sites.");
  });
  it("says why there's nothing to scout when every link is LinkedIn", () => {
    const people = [person("a", ["https://www.linkedin.com/in/a"]), person("b", ["https://linkedin.com/in/b"])];
    expect(planMessage(people, buildQueue(people), ctx)).toBe("Nothing to scout: your saved people only have LinkedIn links, which Scout skips. Add a personal site or GitHub, or allow LinkedIn in Options.");
  });
  it("names every skipped social site", () => {
    const people = [person("a", ["https://www.linkedin.com/in/a", "https://instagram.com/a"])];
    expect(planMessage(people, buildQueue(people), ctx)).toMatch(/only have LinkedIn and Instagram links.*allow those sites in Options/);
  });
  it("says no one is saved under this link (an owner mismatch shows here)", () => {
    expect(planMessage([], [], ctx)).toMatch(/no one is saved under https:\/\/github.com\/me on http:\/\/localhost:3000/);
  });
  it("says when no one has a public web page", () => {
    expect(planMessage([person("a", ["http://localhost:3000/x"])], [], ctx)).toMatch(/none of your saved people has a public web page/);
  });
});
