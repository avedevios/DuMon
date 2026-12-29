import { round2 } from "./state.js";

export async function api(url, opts = {}, onUnauthorized) {
  const res = await fetch(url, opts);
  if (res.status === 401) {
    if (onUnauthorized) onUnauthorized();
    throw new Error("Unauthorized");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export function computeClientSplit(transactions, splitMode, pctRaw) {
  const unused = transactions.filter((t) => !t.used);
  const sum = (fn) => round2(unused.filter(fn).reduce((a, t) => a + Number(t.amount || 0), 0));
  const antonIncome = sum((t) => t.type === "income" && t.user === "anton");
  const nastyaIncome = sum((t) => t.type === "income" && t.user === "nastya");
  const antonAdvances = sum((t) => t.type === "advance" && t.user === "anton");
  const nastyaAdvances = sum((t) => t.type === "advance" && t.user === "nastya");
  const totalExpenses = sum((t) => t.type === "expense");
  const totalIncome = round2(antonIncome + nastyaIncome);

  let antonShare = 0;
  let nastyaShare = 0;
  let effectivePercent = null;
  let warning = null;

  if (splitMode === "proportional") {
    if (totalIncome <= 0) warning = "Total income is 0; proportional split cannot divide by zero.";
    else {
      antonShare = round2(totalExpenses * (antonIncome / totalIncome));
      nastyaShare = round2(totalExpenses - antonShare);
    }
  } else if (splitMode === "percentage") {
    if (totalIncome <= 0) warning = "Total income is 0; percentage split requires positive income.";
    else {
      const pct = pctRaw !== "" && Number.isFinite(Number(pctRaw)) ? Number(pctRaw) : (totalExpenses / totalIncome) * 100;
      effectivePercent = Math.round(pct * 10000) / 10000;
      antonShare = round2(antonIncome * (pct / 100));
      nastyaShare = round2(nastyaIncome * (pct / 100));
    }
  } else if (splitMode === "min_offset") {
    if (antonIncome >= nastyaIncome) {
      antonShare = round2(antonIncome - nastyaIncome);
      nastyaShare = 0;
    } else {
      antonShare = 0;
      nastyaShare = round2(nastyaIncome - antonIncome);
    }
  }

  const combinedContribution = round2(antonShare + nastyaShare);
  const difference = round2(combinedContribution - totalExpenses);
  if (!warning && totalExpenses > totalIncome) warning = "Total expenses exceed combined income.";

  const incomeByCategory = {};
  const expenseByCategory = {};
  for (const t of unused) {
    const cat = t.category || "Other";
    if (t.type === "income") incomeByCategory[cat] = round2((incomeByCategory[cat] || 0) + Number(t.amount));
    if (t.type === "expense") expenseByCategory[cat] = round2((expenseByCategory[cat] || 0) + Number(t.amount));
  }

  return {
    unusedCount: unused.length,
    antonIncome,
    nastyaIncome,
    totalIncome,
    antonAdvances,
    nastyaAdvances,
    totalExpenses,
    splitMode,
    effectivePercent,
    antonShare,
    nastyaShare,
    combinedContribution,
    difference,
    antonFinalPay: round2(antonShare - antonAdvances),
    nastyaFinalPay: round2(nastyaShare - nastyaAdvances),
    warning,
    incomeByCategory,
    expenseByCategory,
  };
}
