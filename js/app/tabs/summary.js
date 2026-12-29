import { state, $, today, fmt } from "../state.js";
import { computeClientSplit } from "../api.js";
import { renderPieChart } from "../charts.js";

export function renderSummary() {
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

export function initSummary({ api, loadAll, setStatus, showTab }) {
  document.querySelectorAll("#split-mode-toggle button").forEach((b) => {
    b.onclick = () => {
      state.splitMode = b.dataset.mode;
      document.querySelectorAll("#split-mode-toggle button").forEach((x) => {
        x.classList.toggle("active", x.dataset.mode === state.splitMode);
      });
      renderSummary();
    };
  });
  $("split-pct").oninput = renderSummary;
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
}
