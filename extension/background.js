// Born-After for the browser: the recruiter selects a letter wherever it arrived (mail, ATS, job portal) and the
// verdict appears beside it. The text goes to the same /api/check as the web app; nothing is stored.
const API = "https://hk-aarambh-the-hr-hackath.fly.dev";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: "check", title: "Check this letter with Born-After", contexts: ["selection"] });
});
chrome.contextMenus.onClicked.addListener((info, tab) => tab?.id && checkTab(tab.id, info.selectionText));
chrome.commands.onCommand.addListener(async (cmd, tab) => cmd === "check-selection" && tab?.id && checkTab(tab.id));
chrome.action.onClicked.addListener((tab) => tab?.id && checkTab(tab.id));

/** Reads the selection in the page (the context menu's copy drops line breaks), checks it and shows the panel. */
async function checkTab(tabId, fallback) {
  const [{ result: picked } = {}] = await chrome.scripting.executeScript({ target: { tabId }, func: () => String(getSelection() ?? "") });
  const text = (picked || fallback || "").trim();
  await show(tabId, { state: "busy" });
  if (text.length < 20) return show(tabId, { state: "error", message: "Select the letter's text first, then check it." });
  const { rulesOnly = false } = await chrome.storage.sync.get("rulesOnly");
  try {
    const res = await fetch(API + "/api/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ letters: [{ id: "1", text }], rulesOnly }),
    });
    const body = await res.json();
    if (!res.ok) return show(tabId, { state: "error", message: body.error || "The check failed." });
    // A selection holding several letters: show the one that needs most attention, and say how many there were.
    const rank = { verify: 0, check: 1, clear: 2 };
    const r = body.slice().sort((a, b) => (rank[a.verdict] ?? 1) - (rank[b.verdict] ?? 1))[0];
    return show(tabId, { state: "done", r, n: body.length, api: API });
  } catch {
    return show(tabId, { state: "error", message: "Born-After could not be reached. Try again." });
  }
}
self.checkTab = checkTab;

function show(tabId, data) {
  return chrome.scripting.executeScript({ target: { tabId }, func: panel, args: [data] });
}

/** Runs inside the page: one panel, top right, closed with × or Esc. */
function panel(data) {
  const ID = "born-after-panel";
  document.getElementById(ID)?.remove();
  const host = document.createElement("div");
  host.id = ID;
  const root = host.attachShadow({ mode: "open" });
  const V = { verify: ["Verify by hand", "#b42318", "#fef3f2"], check: ["Check", "#b54708", "#fffaeb"], clear: ["No conflict", "#067647", "#ecfdf3"] };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let inner = "";
  if (data.state === "busy") inner = '<div class="muted">Checking the register…</div>';
  else if (data.state === "error") inner = '<div class="muted">' + esc(data.message) + "</div>";
  else {
    const r = data.r;
    const [label, fg, bg] = V[r.verdict] || V.check;
    const top = r.flags.filter((f) => f.level !== "green").slice(0, 2);
    const ex = r.extracted || {};
    const started = ex.start ? ex.start.text || ex.start.iso : "no start date found";
    const m = r.match;
    inner =
      '<div class="verdict" style="color:' + fg + ";background:" + bg + '">' + label + "</div>" +
      '<div class="row"><b>' + esc(ex.employer || "No employer name found") + "</b><span>Start: " + esc(started) + "</span></div>" +
      (m ? '<div class="reg">Register: ' + esc(m.name) + " · " + esc(m.id) + " · registered " + esc(m.reg || "date not recorded") + " · " + esc(m.status) + "</div>" : "") +
      top.map((f) => '<p class="flag ' + f.level + '">' + esc(f.text) + "</p>").join("") +
      (data.n > 1 ? '<p class="muted">The selection holds ' + data.n + " letters; this is the one that needs most attention. Paste them in Born-After to see each.</p>" : "") +
      '<a href="' + data.api + '/" target="_blank" rel="noopener">Open Born-After for the register row and the steps to check by hand</a>';
  }
  root.innerHTML =
    "<style>" +
    ":host{all:initial}.box{position:fixed;top:16px;right:16px;z-index:2147483647;width:360px;max-width:calc(100vw - 32px);background:#fff;color:#101828;border:1px solid #d0d5dd;border-radius:12px;box-shadow:0 12px 32px rgba(16,24,40,.18);font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:14px 16px}" +
    ".head{display:flex;justify-content:space-between;align-items:center;font-weight:600;font-size:13px;color:#475467;margin-bottom:8px}.x{all:unset;cursor:pointer;font-size:18px;line-height:1;color:#667085;padding:2px 6px}" +
    ".verdict{display:inline-block;font-weight:700;font-size:15px;border-radius:999px;padding:3px 12px;margin-bottom:8px}.row{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.row span{color:#475467}" +
    ".reg{font-size:12px;color:#475467;margin:4px 0 6px}.flag{margin:6px 0;padding-left:10px;border-left:3px solid #d0d5dd}.flag.red{border-color:#d92d20}.flag.amber{border-color:#f79009}.muted{color:#475467}a{color:#155eef;font-size:12px}" +
    "</style>" +
    '<div class="box" role="dialog" aria-label="Born-After result"><div class="head"><span>Born-After · company register check</span><button class="x" aria-label="Close">×</button></div>' + inner + "</div>";
  root.querySelector(".x").addEventListener("click", () => host.remove());
  const onKey = (e) => { if (e.key === "Escape") { host.remove(); removeEventListener("keydown", onKey, true); } };
  addEventListener("keydown", onKey, true);
  document.documentElement.appendChild(host);
}
