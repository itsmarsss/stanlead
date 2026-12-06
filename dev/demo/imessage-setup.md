# Real iMessage setup (#59): 15 minutes at the Mac

The code is done (`MESSAGING=bluebubbles`). This is everything a person does at the team Mac, then a smoke test, then the stage fallback. Background: `dev/docs/07-cache-ops-testing.md` § Hosting → Real iMessage.

## Before you sit down

- [ ] Generate the webhook secret: `openssl rand -hex 24`. Keep it in the team password manager as `SMS_WEBHOOK_SECRET`.
- [ ] Have the dedicated StanLead Apple ID's login ready (never a personal account).
- [ ] Know the hosted app URL: `https://<app>.up.railway.app` (below: `$APP`).
- [ ] `pnpm run doctor` (with the server's `PORT` exported, if it isn't 3000) passes `PUBLIC_BASE_URL` and shows no `PUBLIC_BASE_URL port` warning.

## At the Mac (about 15 minutes)

1. [ ] **Power:** plug in. System Settings → General → Software Update → Automatic updates **off**.
2. [ ] **Messages:** sign into the StanLead Apple ID (Messages → Settings → iMessage). Attach a phone number if possible; otherwise people text the email address. Send one text by hand to your own phone to wake it up.
3. [ ] **Install** BlueBubbles Server from the GitHub releases (`BlueBubblesApp/bluebubbles-server`, the `.dmg`). The Homebrew cask is disabled: drag to Applications, then **right-click → Open** the first time.
4. [ ] **Permissions** when asked: Full Disk Access, Accessibility, Automation → Messages. No SIP changes, no Private API.
5. [ ] **In BlueBubbles:**
   - set a server **password** (store it as `BLUEBUBBLES_PASSWORD`);
   - Proxy service: **Cloudflare** (or ngrok); copy the public URL (store it as `BLUEBUBBLES_URL`, no trailing path);
   - API & Webhooks → add a webhook, event **New Messages**, URL `$APP/api/sms/inbound?secret=<SMS_WEBHOOK_SECRET>`.
6. [ ] **Railway** → service variables: `MESSAGING=bluebubbles`, `BLUEBUBBLES_URL`, `BLUEBUBBLES_PASSWORD`, `SMS_WEBHOOK_SECRET`. Redeploy and wait for `GET $APP/api/health` → `ok: true`.
7. [ ] **Stay awake:** open Terminal, run `caffeinate -dimsu`, leave the window open through judging. Don't close the lid.

## Smoke test

1. **The BlueBubbles API sends at all** (the macOS 26 question; run on any machine):

   ```sh
   curl -s -X POST "$BLUEBUBBLES_URL/api/v1/message/text?password=$BLUEBUBBLES_PASSWORD" \
     -H 'content-type: application/json' \
     -d '{"chatGuid":"iMessage;-;+1YOURNUMBER","message":"StanLead smoke test","method":"apple-script","tempGuid":"temp-smoke-1"}'
   ```

   Expect `"status":200` and the text on your phone as a blue bubble. If it errors with a missing chat, text the StanLead Apple ID from your phone once and retry. **Post the result on issue #59** (works / doesn't on macOS 26). If it doesn't work, the alternatives are a paid iMessage API (Sendblue, Loop Message) or Twilio SMS.

2. **The webhook reaches the app** (replace the number with yours):

   ```sh
   curl -s -X POST "$APP/api/sms/inbound?secret=$SMS_WEBHOOK_SECRET" -H 'content-type: application/json' \
     -d '{"type":"new-message","data":{"guid":"smoke-'$(date +%s)'","text":"new","isFromMe":false,"handle":{"address":"+1YOURNUMBER"}}}'
   ```

   Expect `{"ok":true,"handled":true}` and, within a few seconds, "Fresh start. What do you want to land: a brand deal, a podcast slot, a collab?…" on your phone. A wrong secret returns 403.

3. **The real round trip:** from an iPhone, text the StanLead Apple ID a goal, answer the profile question, reply with numbers, and check the Path Card link opens on the phone. Record it (60 s, for #34). Then text the same thing twice fast and check you get one reply per text, not two.

If replies never arrive: set `LOG_LEVEL=debug` on Railway and send a text; the logs show the first webhook payload shape the app couldn't map (keys only). Check the BlueBubbles webhook URL and that the Cloudflare URL hasn't changed (it changes when BlueBubbles restarts).

## On stage

- **Local server on another port** (`PORT=3161 pnpm start`): set `PUBLIC_BASE_URL=http://localhost:3161` too (or leave it unset), else every Text StanLead and card link points at :3000. `PORT=3161 pnpm run doctor` warns when they disagree.
- Keep the fake phone open in a browser tab as the fallback: set `MESSAGING=sim` and `ALLOW_MOCK=1` on a second deploy or the local demo laptop, and open `/dev/phone`. Same conversation, no Mac.
- Keep the volume demo-sized: Apple may flag a new Apple ID that sends lots of texts quickly.
- The Mac stays plugged in with `caffeinate` running until judging ends.
