// Options: the StanLead base URL, the owner link, and Forget everything (confirmed in-page).
import { forgetEverything } from "./api";
import { ensureAccess, loadSettings, normalizeBase, saveSettings, DEFAULT_BASE } from "./settings";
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
