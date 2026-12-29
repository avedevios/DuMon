import { state, $, fmt, escapeHtml } from "../state.js";
import { renderPieChart } from "../charts.js";

function showDocDetail(d) {
  const box = $("doc-detail");
  box.hidden = false;
  box.innerHTML = `
    <h3 class="cv-text-sm cv-muted cv-mb-2">Document ${escapeHtml(d.date)} (${escapeHtml(d.splitMode)})</h3>
    <div class="split-row"><span>Anton income / adv</span><span>${fmt(d.antonIncome)} / -${fmt(d.antonAdvances)}</span></div>
    <div class="split-row"><span>Nastya income / adv</span><span>${fmt(d.nastyaIncome)} / -${fmt(d.nastyaAdvances)}</span></div>
    <div class="split-row"><span>Total expenses</span><span class="val-expense">${fmt(d.totalExpenses)}</span></div>
    <div class="split-row"><span>Anton final pay</span><span class="val-income">${fmt(d.antonFinalPay)}</span></div>
    <div class="split-row"><span>Nastya final pay</span><span class="val-income">${fmt(d.nastyaFinalPay)}</span></div>
    <div class="charts-grid">
      <div class="chart-card"><h3 class="cv-text-sm cv-muted cv-mb-2">Expenses</h3><div id="det-exp"></div></div>
      <div class="chart-card"><h3 class="cv-text-sm cv-muted cv-mb-2">Income</h3><div id="det-inc"></div></div>
    </div>
  `;
  renderPieChart($("det-exp"), d.expenseByCategory);
  renderPieChart($("det-inc"), d.incomeByCategory);
}

export function renderDocs() {
  $("rollback-btn").hidden = state.documents.length === 0;
  const bars = $("trend-bars");
  if (!state.documents.length) {
    bars.innerHTML = `<p class="cv-m-0 cv-text-sm cv-muted">Finalize a document to see monthly trends.</p>`;
  } else {
    const max = Math.max(...state.documents.map((d) => Math.max(d.totalIncome || 0, d.totalExpenses || 0, 1)));
    bars.innerHTML = state.documents.slice(0, 6).map((d) => {
      const inW = Math.round(((d.totalIncome || 0) / max) * 100);
      const exW = Math.round(((d.totalExpenses || 0) / max) * 100);
      return `<div class="bar-row">
        <div class="cv-flex cv-between"><span>${escapeHtml(d.date)}</span><span>+${fmt(d.totalIncome)} / -${fmt(d.totalExpenses)}</span></div>
        <div class="bar-track"><div class="bar-in" style="width:${inW}%"></div><div class="bar-ex" style="width:${exW}%"></div></div>
      </div>`;
    }).join("");
  }

  const list = $("docs-list");
  list.innerHTML = "";
  for (const d of state.documents) {
    const li = document.createElement("li");
    li.className = "tx-item cv-list-row";
    li.innerHTML = `<div class="tx-left">
        <div class="tx-title">${escapeHtml(d.date)} <span class="cv-badge" data-variant="neutral">${escapeHtml(d.splitMode)}</span></div>
        <div class="tx-meta">Anton: ${fmt(d.antonFinalPay)} · Nastya: ${fmt(d.nastyaFinalPay)}</div>
      </div>
      <div class="tx-right"><div class="tx-amount">${fmt(d.totalExpenses)}</div></div>`;
    li.onclick = () => showDocDetail(d);
    list.appendChild(li);
  }
}

export function initDocs({ api, loadAll, setStatus }) {
  $("rollback-btn").onclick = async () => {
    try {
      await api("/api/documents", { method: "DELETE" });
      $("doc-detail").hidden = true;
      await loadAll();
    } catch (err) {
      setStatus(`Error: ${err.message}`, "danger");
    }
  };
}
