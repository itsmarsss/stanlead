# StanLead Chrome extension

**Save** the person on the page you're looking at to your StanLead network, and watch **Scout** refresh your saved people from public pages. Design: `dev/docs/08-personal-crm.md` §4–§5.

- Build: `corepack pnpm ext:build` → `extension/dist/` and `extension/stanlead-extension.zip`.
- Tests: `corepack pnpm exec vitest run extension` (also part of `pnpm test`). Extractors are pure (`src/extract.ts`) and run on saved HTML in `test/fixtures/`.
- Permissions: `activeTab`, `storage`, `sidePanel`, `scripting`. Host access only to `http://localhost:3000`; any other StanLead address (your HTTPS deploy) is asked for once, for that origin only, when you set it in Options.

## Load it (5 steps)

1. Run `corepack pnpm ext:build` and start StanLead (`corepack pnpm dev`).
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the `extension/dist` folder.
5. Open the extension's **Options** (right-click the StanLead icon → Options): set the base URL (`http://localhost:3000` or your HTTPS deploy) and **Your StanLead link** (the first link you gave StanLead, e.g. your GitHub or Stan Store URL). Pin the icon.

## 30-second demo

1. (0–5 s) Open a creator's public page, e.g. a personal site or YouTube channel. "I just met her at a meetup."
2. (5–15 s) Press **Alt+Shift+S**. The popup already shows her name, role, org and handle, read from this page only. Click **Know a bit**, type a note ("met at CreatorCon"), open **What will be sent** to show it's the one record and nothing else.
3. (15–20 s) **Save** → "Saved · 12 in your network". Click the link: she's in the lab's People list.
4. (20–30 s) Click **Scout** in the popup. The side panel opens: "Scout reads public pages only. It never logs in or browses social sites for you." Press **Refresh my people from the open web** and let the log scroll: pages visited, what changed, nudges.

## What it reads and sends

- Reads the open tab **once, when you click**: title, URL, `og:title`, `og:description`, `og:site_name`, `meta description`, and the profile header on LinkedIn (name, headline, current company, the visible "N mutual connections" line), Instagram, TikTok, YouTube, X, Substack, Medium and beehiiv. Anything else falls back to og tags and the page's `h1`.
- Sends **one** request, `POST /api/crm/save`, only when you press Save, with exactly the JSON shown under "What will be sent". Then one `GET /api/crm/people` for the count.
- No background page, no history, no `tabs` permission, no `<all_urls>`. The extension never requests a page itself; Scout's browsing happens on the StanLead server, over public pages only.
