import { PROFILES, state, $, today } from "./state.js";
import { api as rawApi } from "./api.js";
import { initEntry, syncCategorySelect, renderUnused } from "./tabs/entry.js";
import { initSummary, renderSummary } from "./tabs/summary.js";
import { initDocs, renderDocs } from "./tabs/docs.js";
import { initSettings, applyTheme, renderCategories } from "./tabs/settings.js";

const api = (url, opts) => rawApi(url, opts, () => showView("profiles"));

applyTheme(state.theme);

function setStatus(msg) {
  $("status").textContent = msg || "";
}

function showView(name) {
  ["loading", "profiles", "app"].forEach((v) => $(`view-${v}`).classList.toggle("hidden", v !== name));
}

function showTab(name) {
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  ["entry", "summary", "docs", "settings"].forEach((t) => $(`tab-${t}`).classList.toggle("hidden", t !== name));
  if (name === "summary") renderSummary();
  if (name === "docs") renderDocs();
  if (name === "settings") renderCategories();
}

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
    setStatus(`Error: ${err.error || "Login failed"}`);
  } catch {
    setStatus("Network error");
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
    if (err.message !== "Unauthorized") setStatus(`Error: ${err.message}`);
  }
}

document.querySelectorAll("[data-user]").forEach((b) => { b.onclick = () => loginAs(b.dataset.user); });
$("switch-btn").onclick = async () => { await fetch("/api/logout", { method: "POST" }).catch(() => {}); showView("profiles"); };
document.querySelectorAll("#nav button").forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });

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
