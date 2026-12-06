#!/usr/bin/env node
// A local stand-in for the three LinkedIn pages the connections sync reads (D59), for the real-Chrome
// test (e2e-li-sync.mjs). Never linkedin.com: every page is built here, on localhost, from made-up
// people (profile links point at linkedin.com/in/fixture-… but are never opened).
// - /mynetwork/invite-connect/connections/: "237 connections" at the top, the list inside a nested
//   scroll container (the window never scrolls), more cards loaded by an IntersectionObserver on a
//   sentinel at the bottom of that container (after a fake 500 ms fetch), and after two automatic
//   loads LinkedIn's "Show more results" button instead. A background tab that never renders never
//   fires the observer: only the first 30 cards are ever there.
// - /search/results/people/?network=["F"]&origin=MEMBER_PROFILE_CANNED_SEARCH&page=N: the same
//   people, 10 a page; the first 4 cards render at once, the other 6 and the Next button only when
//   the bottom of the page is in view (lazy rendering). Next moves to the next page in place (history).
// - POST /api/crm/import, GET /api/health: StanLead's side, recording every person imported. GET/POST /api/li/jobs and
//   POST /api/li/ingest: the D56 graph jobs, for the indexer test (one "index" job, queued by /__mode {index: true}).
// - GET /__stats, POST /__reset, POST /__mode {stuck: n}: the test's controls (stuck: the
//   connections list stops at n cards and shows no button, so only the people search can finish).
//
//   node extension/test/li-fixture.mjs --port 47123
import { createServer } from "node:http";

export const TOTAL = 237;
const FIRST = 30, BATCH = 30, AUTO = 2, PER_PAGE = 10, EAGER = 4;

const FIRSTS = ["Ana", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hana", "Ivo", "Jun", "Kai", "Lea", "Mo", "Nia", "Oto", "Pia", "Quin", "Rui", "Sol", "Tia"];
const LASTS = ["Abara", "Brandt", "Chen", "Duarte", "Eze", "Fong", "Garza", "Holm", "Ito", "Jaber", "Kovac", "Lund"];
export const people = Array.from({ length: TOTAL }, (_, i) => ({
  name: `${FIRSTS[i % FIRSTS.length]} ${LASTS[Math.floor(i / FIRSTS.length) % LASTS.length]} ${i + 1}`,
  slug: `fixture-${i + 1}`,
  headline: `Role ${i + 1} at Company ${(i % 17) + 1}`,
  // D62: a constructed LinkedIn photo url (never loaded: it sits in data-delayed-url over a data: src); every 5th has LinkedIn's ghost.
  photo: (i + 1) % 5 === 0 ? undefined : `https://media.licdn.com/dms/image/v2/fixture-${i + 1}/profile-displayphoto-shrink_100_100/0/1`,
}));

// On every fixture page: reports each button press (real input or a script's .click()) and any press of a button Scout must never press.
const GUARD = `document.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; const t = (b.textContent || "").trim(), l = b.getAttribute("aria-label") || ""; const ok = /^show more results$/i.test(t) || l === "Next"; fetch("/__press?ok=" + (ok ? 1 : 0) + "&trusted=" + (e.isTrusted ? 1 : 0), { method: "POST" }); }, true);`;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function connectionsPage(stuck) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>(3) Connections | LinkedIn</title>
<style>
  body { margin: 0; overflow: hidden; font: 14px system-ui; }
  #global-nav { height: 52px; background: #fff; border-bottom: 1px solid #ddd; }
  #workspace { position: fixed; top: 53px; bottom: 0; left: 0; right: 0; overflow-y: auto; }
  main { max-width: 700px; margin: 0 auto; padding: 16px; }
  .mn-connection-card { display: flex; height: 64px; border-bottom: 1px solid #eee; align-items: center; gap: 12px; }
  .mn-connection-card__name { display: block; font-weight: 600; }
  .scaffold-finite-scroll__load-button { margin: 24px auto; display: block; padding: 8px 16px; }
</style></head><body>
<header id="global-nav"><nav><a href="/feed/">Home</a> <a href="/mynetwork/">My Network</a> <a href="/messaging/">Messaging</a></nav></header>
<div id="workspace"><main>
  <header class="mn-connections__header"><h1 class="t-18">${TOTAL} connections</h1></header>
  <ul id="list" class="mn-connection-cards"></ul>
  <div id="sentinel" style="height: 1px"></div>
  <div id="spinner" hidden>Loading…</div>
  <div id="more-slot"></div>
</main></div>
<script>${GUARD}
  const PEOPLE = ${JSON.stringify(people)};
  const BATCH = ${BATCH}, AUTO = ${AUTO}, STUCK = ${stuck || 0};
  const list = document.getElementById("list"), slot = document.getElementById("more-slot"), spinner = document.getElementById("spinner");
  let more = null;   // LinkedIn renders the button only when it is offered
  const showMore = () => { slot.innerHTML = '<button id="more" class="scaffold-finite-scroll__load-button" type="button"><span>Show more results</span></button>'; more = slot.firstChild; more.addEventListener("click", () => { slot.innerHTML = ""; more = null; auto = AUTO; load(); }); };
  let shown = 0, auto = AUTO, loading = false;
  const limit = () => STUCK ? Math.min(STUCK, PEOPLE.length) : PEOPLE.length;
  function add(n) {
    for (const p of PEOPLE.slice(shown, Math.min(shown + n, limit()))) {
      const li = document.createElement("li");
      li.className = "mn-connection-card";
      const img = p.photo ? '<img alt="" src="data:," data-delayed-url="' + p.photo + '">' : '<img class="ghost-person" alt="" src="data:,">';
      li.innerHTML = '<a class="mn-connection-card__link" href="https://www.linkedin.com/in/' + p.slug + '/">' + img + '<span class="mn-connection-card__name">' + p.name + '</span><span class="mn-connection-card__occupation">' + p.headline + '</span></a>' +
        '<button type="button" aria-label="Send a message to ' + p.name + '">Message</button>';
      list.appendChild(li);
    }
    shown = Math.min(shown + n, limit());
    window.__shown = shown;
  }
  function load() {
    if (loading || shown >= limit()) return;
    loading = true; spinner.hidden = false;
    setTimeout(() => {                       // the fetch
      add(BATCH); loading = false; spinner.hidden = true;
      if (shown < limit() && !STUCK && --auto <= 0) showMore();
    }, 500);
  }
  add(${FIRST});
  new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && !more && auto > 0) load(); },
    { root: document.getElementById("workspace") }).observe(document.getElementById("sentinel"));
</script></body></html>`;
}

function searchCard(p) {
  return `<li class="reusable-search__result-container"><div class="entity-result"><div class="entity-result__item"><div class="entity-result__content">
  <span class="entity-result__title-text t-16"><a class="app-aware-link" href="https://www.linkedin.com/in/${p.slug}/?miniProfileUrn=x">
    <span dir="ltr"><span aria-hidden="true">${esc(p.name)}</span><span class="visually-hidden">View ${esc(p.name)}’s profile</span></span></a>
    <span class="entity-result__badge t-14"><span aria-hidden="true">• 1st</span></span></span>
  <div class="entity-result__primary-subtitle t-14">${esc(p.headline)}</div>
  <div class="entity-result__secondary-subtitle t-14">Toronto, Ontario, Canada</div>
</div><div class="entity-result__actions"><button type="button" aria-label="Message ${esc(p.name)}">Message</button></div></div></div></li>`;
}

function searchPage() {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Search | LinkedIn</title>
<style>
  body { margin: 0; font: 14px system-ui; }
  main { max-width: 700px; margin: 0 auto; padding: 16px; }
  .reusable-search__result-container { height: 200px; border-bottom: 1px solid #eee; }
  .artdeco-pagination { display: flex; gap: 8px; padding: 24px 0 400px; }
</style></head><body>
<header id="global-nav" style="height: 52px"><nav><a href="/feed/">Home</a></nav></header>
<main class="scaffold-layout__main"><div class="search-results-container">
  <h2 class="pb2 t-14">About ${TOTAL} results</h2>
  <ul id="results" class="reusable-search__entity-result-list"></ul>
  <div id="lazy" style="height: 1px"></div>
  <div id="pager"></div>
</div></main>
<script>${GUARD}
  const PEOPLE = ${JSON.stringify(people)}, PER = ${PER_PAGE}, EAGER = ${EAGER};
  const CARD = ${searchCard.toString()};
  const esc = ${esc.toString()};
  const results = document.getElementById("results"), pager = document.getElementById("pager");
  let rest = [];
  function render() {
    const n = Number(new URL(location.href).searchParams.get("page") || 1);
    const slice = PEOPLE.slice((n - 1) * PER, n * PER);
    results.innerHTML = slice.slice(0, EAGER).map(CARD).join("");
    rest = slice.slice(EAGER);
    pager.innerHTML = "";
    window.__page = n;
    window.__watch?.();
    if (!slice.length) results.innerHTML = "<li>No results found</li>";
  }
  function hydrate() {
    if (!rest.length && pager.innerHTML) return;
    results.insertAdjacentHTML("beforeend", rest.map(CARD).join(""));
    rest = [];
    const n = window.__page, last = n * PER >= PEOPLE.length;
    pager.innerHTML = '<div class="artdeco-pagination"><button type="button" aria-label="Previous"' + (n === 1 ? " disabled" : "") + '>Previous</button>' +
      '<button type="button" aria-label="Next" class="artdeco-pagination__button--next"' + (last ? " disabled" : "") + '><span>Next</span></button></div>';
    pager.querySelector('[aria-label="Next"]').addEventListener("click", () => {
      const u = new URL(location.href); u.searchParams.set("page", String(window.__page + 1));
      history.pushState({}, "", u.href);
      results.innerHTML = ""; pager.innerHTML = "";
      setTimeout(render, 400);                   // the fetch
    });
  }
  render();
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && results.children.length) hydrate(); });
  const watch = () => { const lazy = document.getElementById("lazy"); io.unobserve(lazy); io.observe(lazy); };
  window.__watch = watch;
  watch();
</script></body></html>`;
}

export function startFixture(port = 47123) {
  const imported = new Map();
  let stuck = 0, imports = 0, violations = 0, presses = 0, trusted = 0, indexJob = false, claimed = false;
  const ingested = new Map(), jobReports = [];
  const send = (res, code, type, body) => { res.writeHead(code, { "content-type": type, "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" }); res.end(body); };
  const body = req => new Promise(r => { let s = ""; req.on("data", c => { s += c; }); req.on("end", () => { try { r(JSON.parse(s || "{}")); } catch { r({}); } }); });
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, `http://localhost:${port}`);
    if (req.method === "OPTIONS") return send(res, 204, "text/plain", "");
    if (u.pathname === "/mynetwork/invite-connect/connections/") return send(res, 200, "text/html; charset=utf-8", connectionsPage(stuck));
    if (u.pathname === "/search/results/people/") return send(res, 200, "text/html; charset=utf-8", searchPage());
    if (u.pathname === "/control") return send(res, 200, "text/html; charset=utf-8", "<!doctype html><title>Control</title><h1>The tab she is looking at</h1>");
    if (u.pathname === "/api/health") return send(res, 200, "application/json", JSON.stringify({ ok: true }));
    if (u.pathname === "/api/crm/import" && req.method === "POST") {
      const b = await body(req);
      imports++;
      let added = 0;
      for (const p of b.people ?? []) { if (!imported.has(p.url)) added++; imported.set(p.url, p); }
      return send(res, 200, "application/json", JSON.stringify({ saved: (b.people ?? []).length, added, merged: (b.people ?? []).length - added }));
    }
    if (u.pathname === "/__press" && req.method === "POST") { if (u.searchParams.get("ok") === "1") { presses++; if (u.searchParams.get("trusted") === "1") trusted++; } else violations++; return send(res, 204, "text/plain", ""); }
    if (u.pathname === "/api/li/jobs" && req.method === "GET") { const give = indexJob && !claimed; claimed = claimed || give; return send(res, 200, "application/json", JSON.stringify({ jobs: give ? [{ id: "lij_e2e", kind: "index", keyword: "Fixture", degree: 2, maxPages: 5 }] : [] })); }
    if (u.pathname === "/api/li/jobs" && req.method === "POST") { jobReports.push(await body(req)); return send(res, 200, "application/json", JSON.stringify({ ok: true })); }
    if (u.pathname === "/api/li/ingest" && req.method === "POST") { for (const p of (await body(req)).people ?? []) ingested.set(p.url, p); return send(res, 200, "application/json", JSON.stringify({ ok: true })); }
    if (u.pathname === "/__stats") return send(res, 200, "application/json", JSON.stringify({ imported: imported.size, photos: [...imported.values()].filter(p => p.photo).length, photosRight: [...imported.values()].filter(p => p.photo && p.photo.includes(`/${p.url.split("/in/")[1].replace(/\/$/, "")}/`)).length, imports, stuck, violations, presses, trusted, ingested: ingested.size, job: jobReports.filter(r => r.id === "lij_e2e").at(-1) ?? null }));
    if (u.pathname === "/__reset" && req.method === "POST") { imported.clear(); imports = 0; stuck = 0; violations = 0; presses = 0; trusted = 0; indexJob = false; claimed = false; ingested.clear(); jobReports.length = 0; return send(res, 200, "application/json", "{}"); }
    if (u.pathname === "/__mode" && req.method === "POST") { const b = await body(req); stuck = Number(b.stuck) || 0; indexJob = !!b.index; return send(res, 200, "application/json", "{}"); }
    send(res, 404, "text/plain", "not in the fixture");
  });
  return new Promise(r => server.listen(port, () => r(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const i = process.argv.indexOf("--port");
  const port = i >= 0 ? Number(process.argv[i + 1]) : 47123;
  await startFixture(port);
  console.log(`LinkedIn fixture on http://localhost:${port}`);
}
