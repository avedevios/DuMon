import { PROFILES, state, $, today, fmt, escapeHtml, downloadFile } from "./state.js";
import { api as rawApi, computeClientSplit } from "./api.js";
import { renderPieChart } from "./charts.js";

const api = (url, opts) => rawApi(url, opts, () => showView("profiles"));

function applyTheme(theme) {
  state.theme = ["light", "dark", "auto"].includes(theme) ? theme : "auto";
  document.documentElement.dataset.theme = state.theme;
  try { localStorage.setItem("dumon_theme", state.theme); } catch {}
  document.querySelectorAll("#theme-toggle button").forEach((b) => {
    b.classList.toggle("active", b.dataset.theme === state.theme);
  });
}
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

function setTxType(type) {
  state.txType = type;
  document.querySelectorAll("#type-toggle .type-btn").forEach((b) => {
    b.className = "type-btn";
    if (b.dataset.type === type) b.classList.add(`active-${type}`);
  });
  $("category-field").classList.toggle("hidden", type === "advance");
  syncCategorySelect();
}

function syncCategorySelect(selected) {
  const sel = $("tx-category");
  const list = state.txType === "expense" ? state.categories.expense : state.categories.income;
  sel.innerHTML = "";
  for (const c of list) {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c;
    if (selected && selected === c) opt.selected = true;
    sel.appendChild(opt);
  }
}

function renderUnused() {
  const list = $("unused-list");
  list.innerHTML = "";
  const unused = state.transactions.filter((t) => !t.used);
  if (!unused.length) {
    list.innerHTML = `<li class="tx-item"><span class="tx-meta">No unused entries yet.</span></li>`;
    return;
  }
  for (const t of unused) {
    const li = document.createElement("li");
    li.className = "tx-item";
    const owner = t.type === "expense" ? "Shared" : (PROFILES[t.user]?.label || t.user);
    const colorClass = t.type === "income" ? "val-income" : t.type === "expense" ? "val-expense" : "val-advance";
    const left = document.createElement("div");
    left.className = "tx-left";
    left.innerHTML = `<div class="tx-title"><span class="badge">${t.type}</span><span>${escapeHtml(t.category || "")}</span></div>
      <div class="tx-meta">${escapeHtml(owner)} · ${escapeHtml(t.date)}${t.description ? " · " + escapeHtml(t.description) : ""}</div>`;
    const right = document.createElement("div");
    right.className = "tx-right";
    right.innerHTML = `<div class="tx-amount ${colorClass}">${t.type === "income" ? "+" : "-"}${fmt(t.amount)}</div>`;
    const actions = document.createElement("div");
    actions.className = "tx-actions";
    const editBtn = document.createElement("button");
    editBtn.className = "btn-secondary";
    editBtn.textContent = "Edit";
    editBtn.onclick = () => startEdit(t);
    const delBtn = document.createElement("button");
    delBtn.className = "btn-danger";
    delBtn.textContent = "Del";
    delBtn.onclick = () => deleteTx(t.id);
    actions.append(editBtn, delBtn);
    right.appendChild(actions);
    li.append(left, right);
    list.appendChild(li);
  }
}

function startEdit(t) {
  state.editingId = t.id;
  setTxType(t.type);
  $("tx-amount").value = t.amount;
  $("tx-date").value = t.date;
  $("tx-desc").value = t.description || "";
  syncCategorySelect(t.category);
  $("tx-submit").textContent = "Update Entry";
  $("tx-cancel-edit").classList.remove("hidden");
  showTab("entry");
}

function cancelEdit() {
  state.editingId = null;
  $("tx-form").reset();
  $("tx-date").value = today();
  $("tx-submit").textContent = "Save Entry";
  $("tx-cancel-edit").classList.add("hidden");
  setTxType(state.txType);
}

async function deleteTx(id) {
  try {
    await api(`/api/transactions?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadAll();
  } catch (err) {
    setStatus(`Error: ${err.message}`);
  }
}

function renderSummary() {
  const s = computeClientSplit(state.transactions, state.splitMode, $("split-pct").value.trim());
  $("sum-anton-inc").textContent = fmt(s.antonIncome);
  $("sum-nastya-inc").textContent = fmt(s.nastyaIncome);
  $("sum-expenses").textContent = fmt(s.totalExpenses);
  $("pct-field").classList.toggle("hidden", s.splitMode !== "percentage");

  const warnEl = $("split-warning");
  warnEl.classList.toggle("hidden", !s.warning);
  warnEl.textContent = s.warning || "";

  const pctLine = s.splitMode === "percentage" && s.effectivePercent !== null
    ? `<div class="split-row"><span>Applied %</span><strong>${s.effectivePercent}%</strong></div>`
    : "";

  $("split-box").innerHTML = `
    ${pctLine}
    <div class="split-row"><span>Anton share (gross)</span><span>${fmt(s.antonShare)}</span></div>
    <div class="split-row"><span>Anton advances</span><span class="val-advance">-${fmt(s.antonAdvances)}</span></div>
    <div class="split-row total"><span>Anton final pay</span><span class="val-income">${fmt(s.antonFinalPay)}</span></div>
    <div class="split-row" style="margin-top:0.5rem;"><span>Nastya share (gross)</span><span>${fmt(s.nastyaShare)}</span></div>
    <div class="split-row"><span>Nastya advances</span><span class="val-advance">-${fmt(s.nastyaAdvances)}</span></div>
    <div class="split-row total"><span>Nastya final pay</span><span class="val-income">${fmt(s.nastyaFinalPay)}</span></div>
    <div class="split-row" style="margin-top:0.5rem;"><span>Combined contribution</span><span>${fmt(s.combinedContribution)}</span></div>
    <div class="split-row"><span>Diff vs expenses</span><span>${s.difference >= 0 ? "+" : ""}${fmt(s.difference)}</span></div>
  `;
  $("finalize-btn").disabled = s.unusedCount === 0;
  renderPieChart($("chart-expenses"), s.expenseByCategory);
  renderPieChart($("chart-income"), s.incomeByCategory);
}

function renderDocs() {
  $("rollback-btn").classList.toggle("hidden", state.documents.length === 0);
  const bars = $("trend-bars");
  if (!state.documents.length) {
    bars.innerHTML = `<p style="margin:0;font-size:0.82rem;">Finalize a document to see monthly trends.</p>`;
  } else {
    const max = Math.max(...state.documents.map((d) => Math.max(d.totalIncome || 0, d.totalExpenses || 0, 1)));
    bars.innerHTML = state.documents.slice(0, 6).map((d) => {
      const inW = Math.round(((d.totalIncome || 0) / max) * 100);
      const exW = Math.round(((d.totalExpenses || 0) / max) * 100);
      return `<div class="bar-row">
        <div style="display:flex;justify-content:space-between;"><span>${escapeHtml(d.date)}</span><span>+${fmt(d.totalIncome)} / -${fmt(d.totalExpenses)}</span></div>
        <div class="bar-track"><div class="bar-in" style="width:${inW}%"></div><div class="bar-ex" style="width:${exW}%"></div></div>
      </div>`;
    }).join("");
  }

  const list = $("docs-list");
  list.innerHTML = "";
  for (const d of state.documents) {
    const li = document.createElement("li");
    li.className = "tx-item";
    li.style.cursor = "pointer";
    li.innerHTML = `<div class="tx-left">
        <div class="tx-title">${escapeHtml(d.date)} <span class="badge">${escapeHtml(d.splitMode)}</span></div>
        <div class="tx-meta">Anton: ${fmt(d.antonFinalPay)} · Nastya: ${fmt(d.nastyaFinalPay)}</div>
      </div>
      <div class="tx-right"><div class="tx-amount">${fmt(d.totalExpenses)}</div></div>`;
    li.onclick = () => showDocDetail(d);
    list.appendChild(li);
  }
}

function showDocDetail(d) {
  const box = $("doc-detail");
  box.classList.remove("hidden");
  box.innerHTML = `
    <h3>Document ${escapeHtml(d.date)} (${escapeHtml(d.splitMode)})</h3>
    <div class="split-row"><span>Anton income / adv</span><span>${fmt(d.antonIncome)} / -${fmt(d.antonAdvances)}</span></div>
    <div class="split-row"><span>Nastya income / adv</span><span>${fmt(d.nastyaIncome)} / -${fmt(d.nastyaAdvances)}</span></div>
    <div class="split-row"><span>Total expenses</span><span class="val-expense">${fmt(d.totalExpenses)}</span></div>
    <div class="split-row"><span>Anton final pay</span><span class="val-income">${fmt(d.antonFinalPay)}</span></div>
    <div class="split-row"><span>Nastya final pay</span><span class="val-income">${fmt(d.nastyaFinalPay)}</span></div>
    <div class="charts-grid">
      <div class="chart-card"><h3>Expenses</h3><div id="det-exp"></div></div>
      <div class="chart-card"><h3>Income</h3><div id="det-inc"></div></div>
    </div>
  `;
  renderPieChart($("det-exp"), d.expenseByCategory);
  renderPieChart($("det-inc"), d.incomeByCategory);
}

function renderCategories() {
  for (const kind of ["income", "expense"]) {
    const wrap = $(`cats-${kind}`);
    wrap.innerHTML = "";
    for (const cat of state.categories[kind]) {
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = cat + " ";
      if (state.categories[kind].length > 1) {
        const del = document.createElement("button");
        del.textContent = "×";
        del.onclick = () => saveCategories(kind, state.categories[kind].filter((c) => c !== cat));
        chip.appendChild(del);
      }
      wrap.appendChild(chip);
    }
  }
}

async function saveCategories(kind, nextList) {
  try {
    const payload = { ...state.categories, [kind]: nextList };
    const data = await api("/api/categories", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    state.categories = data.categories;
    renderCategories();
    syncCategorySelect();
  } catch (err) {
    setStatus(`Error: ${err.message}`);
  }
}

// Wire events
document.querySelectorAll("[data-user]").forEach((b) => { b.onclick = () => loginAs(b.dataset.user); });
$("switch-btn").onclick = async () => { await fetch("/api/logout", { method: "POST" }).catch(() => {}); showView("profiles"); };
document.querySelectorAll("#nav button").forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });
document.querySelectorAll("#type-toggle .type-btn").forEach((b) => { b.onclick = () => setTxType(b.dataset.type); });
document.querySelectorAll("#split-mode-toggle button").forEach((b) => {
  b.onclick = () => {
    state.splitMode = b.dataset.mode;
    document.querySelectorAll("#split-mode-toggle button").forEach((x) => x.classList.toggle("active", x.dataset.mode === state.splitMode));
    renderSummary();
  };
});
document.querySelectorAll("#theme-toggle button").forEach((b) => {
  b.onclick = () => applyTheme(b.dataset.theme);
});
$("tx-cancel-edit").onclick = cancelEdit;
$("split-pct").oninput = renderSummary;

$("tx-form").onsubmit = async (e) => {
  e.preventDefault();
  const payload = {
    type: state.txType,
    date: $("tx-date").value,
    amount: Number($("tx-amount").value),
    category: state.txType === "advance" ? "Advance" : $("tx-category").value,
    description: $("tx-desc").value.trim(),
  };
  try {
    if (state.editingId) {
      await api("/api/transactions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: state.editingId, ...payload }),
      });
    } else {
      await api("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    }
    cancelEdit();
    await loadAll();
  } catch (err) {
    setStatus(`Error: ${err.message}`);
  }
};

$("finalize-btn").onclick = async () => {
  const pct = $("split-pct").value.trim();
  try {
    await api("/api/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: $("doc-date").value || today(),
        splitMode: state.splitMode,
        percentage: pct !== "" ? Number(pct) : undefined,
      }),
    });
    await loadAll();
    showTab("docs");
  } catch (err) {
    setStatus(`Error: ${err.message}`);
  }
};

$("rollback-btn").onclick = async () => {
  try {
    await api("/api/documents", { method: "DELETE" });
    $("doc-detail").classList.add("hidden");
    await loadAll();
  } catch (err) {
    setStatus(`Error: ${err.message}`);
  }
};

$("btn-add-cat-income").onclick = () => {
  const v = $("add-cat-income").value.trim();
  if (!v) return;
  $("add-cat-income").value = "";
  saveCategories("income", [...state.categories.income, v]);
};
$("btn-add-cat-expense").onclick = () => {
  const v = $("add-cat-expense").value.trim();
  if (!v) return;
  $("add-cat-expense").value = "";
  saveCategories("expense", [...state.categories.expense, v]);
};
$("export-json").onclick = () => downloadFile("dumon-backup.json", JSON.stringify({ transactions: state.transactions, documents: state.documents, categories: state.categories }, null, 2), "application/json");
$("export-csv").onclick = () => {
  const header = "id,type,user,date,amount,category,description,used,documentId";
  const rows = state.transactions.map((t) => [t.id, t.type, t.user || "", t.date, t.amount, `"${(t.category || "").replace(/"/g, '""')}"`, `"${(t.description || "").replace(/"/g, '""')}"`, t.used, t.documentId || ""].join(","));
  downloadFile("dumon-transactions.csv", [header, ...rows].join("\n"), "text/csv");
};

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
