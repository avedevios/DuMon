import { toast } from "../ui/kit/index.js";
import { PROFILES, state, $, today } from "./state.js";
import { api as rawApi } from "./api.js";
import { initEntry, syncCategorySelect, renderUnused } from "./tabs/entry.js";
import { initSummary, renderSummary } from "./tabs/summary.js";
import { initDocs, renderDocs } from "./tabs/docs.js";
import { initSettings, applyTheme, renderCategories } from "./tabs/settings.js";

const TAB_ORDER = ["entry", "summary", "docs", "settings"];
const api = (url, opts) => rawApi(url, opts, () => showView("profiles"));

applyTheme(state.theme);

function setStatus(msg, variant) {
  $("status").textContent = msg || "";
  if (!msg) return;
  const resolvedVariant = variant || (msg.startsWith("Error:") ? "danger" : undefined);
  if (resolvedVariant === "danger" || resolvedVariant === "success") {
    toast(msg, undefined, { variant: resolvedVariant });
  }
}

function showView(name) {
  ["loading", "profiles", "app"].forEach((v) => { $(`view-${v}`).hidden = v !== name; });
}

function showTab(name) {
  const idx = TAB_ORDER.indexOf(name);
  if (idx >= 0) $("app-tabs").activeIndex = idx;
}

$("app-tabs").addEventListener("cv-tab-change", (e) => {
  const name = e.detail?.tab?.dataset?.tab;
  if (name === "summary") renderSummary();
  if (name === "docs") renderDocs();
  if (name === "settings") renderCategories();
});

async function loginAs(userId) {
  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: userId }),
    });
    if (res.ok) {
      const data = await res.json();
      await openApp(data.user);
      return;
    }
    const err = await res.json().catch(() => ({}));
    setStatus(`Error: ${err.error || "Login failed"}`, "danger");
  } catch {
    setStatus("Error: Network error", "danger");
  }
}

async function openApp(user) {
  state.user = user;
  const p = PROFILES[user.id] || { label: user.label, dotColor: "#3b82f6" };
  $("active-user-dot").style.background = p.dotColor;
  $("active-user-label").textContent = p.label;
  $("tx-date").value = today();
  $("doc-date").value = today();
  showView("app");
  await loadAll();
}

async function loadAll() {
  try {
    const [txData, docData, catData] = await Promise.all([
      api("/api/transactions"),
      api("/api/documents"),
      api("/api/categories"),
    ]);
    state.transactions = txData.transactions || [];
    state.documents = docData.documents || [];
    state.categories = catData.categories || { income: ["Salary", "Other"], expense: ["Credit Card", "Other"] };
    syncCategorySelect();
    renderUnused();
    renderSummary();
    renderDocs();
    renderCategories();
    setStatus(`${state.transactions.filter((t) => !t.used).length} unused entry(s)`);
  } catch (err) {
    if (err.message !== "Unauthorized") setStatus(`Error: ${err.message}`, "danger");
  }
}

document.querySelectorAll("[data-user]").forEach((b) => { b.onclick = () => loginAs(b.dataset.user); });
$("switch-btn").onclick = async () => { await fetch("/api/logout", { method: "POST" }).catch(() => {}); showView("profiles"); };

initEntry({ api, loadAll, setStatus, showTab });
initSummary({ api, loadAll, setStatus, showTab });
initDocs({ api, loadAll, setStatus });
initSettings({ api, setStatus, syncCategorySelect });

(async function init() {
  try {
    const res = await fetch("/api/me");
    if (res.ok) {
      const data = await res.json();
      await openApp(data.user);
      return;
    }
  } catch {}
  showView("profiles");
})();
