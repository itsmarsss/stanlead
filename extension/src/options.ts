// Options: the StanLead base URL, the owner link, Forget everything (confirmed in-page), and the
// opt-in social-site helpers (D52).
import { forgetEverything } from "./api";
import { BLOCKED_SITES, TOS_WARNING, type BlockedSite } from "./scout-plan";
import { disableLiButton, enableLiButton, ensureAccess, loadHelpers, loadSettings, normalizeBase, saveHelpers, saveSettings, DEFAULT_BASE, LI_NOTICE, type Helpers } from "./settings";
import { $ } from "./dom";

const base = $<HTMLInputElement>("base"), owner = $<HTMLInputElement>("owner");
const saved = $("saved"), confirmBox = $("confirm"), forgetStatus = $("forget-status");

void loadSettings().then(s => { base.value = s.base; owner.value = s.owner; });

$<HTMLFormElement>("form").addEventListener("submit", async e => {
  e.preventDefault();
  const b = normalizeBase(base.value || DEFAULT_BASE);
  if (!b) { saved.textContent = "Use an https:// address, or http://localhost."; base.focus(); return; }
  const o = owner.value.trim();
  if (o && !/^https?:\/\/\S+$/.test(o)) { saved.textContent = "Your StanLead link should be a full URL."; owner.focus(); return; }
  const granted = await ensureAccess(b);
  await saveSettings({ base: b, owner: o });
  base.value = b;
  saved.textContent = granted ? "Saved." : `Saved, but Chrome wasn't given access to ${b}. You'll be asked again when you save someone.`;
});

$("forget").addEventListener("click", async () => {
  const s = await loadSettings();
  if (!s.owner) { forgetStatus.textContent = "Set your StanLead link first."; return; }
  $("confirm-owner").textContent = s.owner;
  confirmBox.hidden = false; forgetStatus.textContent = "";
  $("confirm-no").focus();
});
$("confirm-no").addEventListener("click", () => { confirmBox.hidden = true; $("forget").focus(); });
$("confirm-yes").addEventListener("click", async () => {
  const s = await loadSettings();
  confirmBox.hidden = true;
  try {
    if (!(await ensureAccess(s.base))) throw new Error(`no access to ${s.base}`);
    await forgetEverything(s.base, s.owner);
    forgetStatus.textContent = "Done. StanLead forgot everyone you saved.";
  } catch (err) {
    forgetStatus.textContent = `Couldn't delete: ${(err as Error).message}.`;
  }
  $("forget").focus();
});
confirmBox.addEventListener("keydown", e => { if (e.key === "Escape") $<HTMLButtonElement>("confirm-no").click(); });

// ---- LinkedIn and other social sites (D52): every helper is off until turned on here ----

const liBox = $<HTMLInputElement>("li-button"), warn = $("warn"), socialStatus = $("social-status");
let helpers: Helpers = { scoutAllow: {}, liButton: false, warned: {} };
let pending: { key: string; label: string; apply: () => Promise<void>; box: HTMLInputElement } | null = null;

const sites = Object.keys(BLOCKED_SITES) as BlockedSite[];
const allowBoxes = new Map<BlockedSite, HTMLInputElement>();
$("allow-list").replaceChildren(...sites.map(k => {
  const label = document.createElement("label");
  label.className = "toggle";
  const box = document.createElement("input");
  box.type = "checkbox"; box.id = `allow-${k}`;
  allowBoxes.set(k, box);
  label.append(box, document.createTextNode(`Allow Scout on ${BLOCKED_SITES[k].label}`));
  return label;
}));

async function sync(): Promise<void> {
  helpers = await loadHelpers();
  liBox.checked = helpers.liButton;
  for (const [k, box] of allowBoxes) box.checked = !!helpers.scoutAllow[k];
}

/** Turning a helper on shows the warning once (per site), then applies; off applies at once. */
function onToggle(key: string, label: string, box: HTMLInputElement, apply: (on: boolean) => Promise<void>) {
  box.addEventListener("change", async () => {
    socialStatus.textContent = "";
    if (!box.checked) { await apply(false); return; }
    if (helpers.warned[key]) { await apply(true); return; }
    box.checked = false;
    pending = { key, label, box, apply: () => apply(true) };
    // D54: Scout on LinkedIn reads her own LinkedIn (connections, mutuals): its own notice.
    $("warn-text").textContent = key === "scout-linkedin" ? LI_NOTICE : `${label}: ${TOS_WARNING}`;
    warn.hidden = false;
    $("warn-no").focus();
  });
}

onToggle("linkedin-button", "LinkedIn Save button", liBox, async on => {
  if (on) {
    const ok = await enableLiButton();
    if (!ok) { liBox.checked = false; socialStatus.textContent = "Chrome wasn't given access to linkedin.com, so the button is off."; return; }
    helpers.liButton = true; liBox.checked = true;
    socialStatus.textContent = "On. Reload any open LinkedIn profile to see the button.";
  } else {
    await disableLiButton();
    helpers.liButton = false;
    socialStatus.textContent = "Off. The button is gone and StanLead no longer has access to linkedin.com.";
  }
  await saveHelpers(helpers);
});
for (const [k, box] of allowBoxes) {
  onToggle(`scout-${k}`, `Scout on ${BLOCKED_SITES[k].label}`, box, async on => {
    helpers.scoutAllow = { ...helpers.scoutAllow, [k]: on };
    box.checked = on;
    await saveHelpers(helpers);
    socialStatus.textContent = on
      ? (k === "linkedin" ? "Scout may open LinkedIn pages you saved, and the Scout panel's LinkedIn card can sync your connections and check mutuals. Chrome asks for access when you start." : `Scout may open ${BLOCKED_SITES[k].label} pages you saved. Chrome asks for access when you next start Scout.`)
      : `Scout skips ${BLOCKED_SITES[k].label} again.`;
  });
}

$("warn-yes").addEventListener("click", async () => {
  if (!pending) return;
  const p = pending; pending = null; warn.hidden = true;
  helpers.warned = { ...helpers.warned, [p.key]: true };
  p.box.checked = true;
  await p.apply();   // still inside this click, so Chrome's permission prompt can show
  p.box.focus();
});
$("warn-no").addEventListener("click", () => { const p = pending; pending = null; warn.hidden = true; p?.box.focus(); });
warn.addEventListener("keydown", e => { if (e.key === "Escape") $<HTMLButtonElement>("warn-no").click(); });

void sync();
