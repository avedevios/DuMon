import { state, $, downloadFile } from "../state.js";

let ctx = {};

export function applyTheme(theme) {
  state.theme = ["light", "dark", "auto"].includes(theme) ? theme : "auto";
  document.documentElement.dataset.theme = state.theme;
  try { localStorage.setItem("dumon_theme", state.theme); } catch {}
  const radio = document.querySelector(`#theme-toggle input[value="${state.theme}"]`);
  if (radio) radio.checked = true;
}

export function renderCategories() {
  for (const kind of ["income", "expense"]) {
    const wrap = $(`cats-${kind}`);
    wrap.innerHTML = "";
    for (const cat of state.categories[kind]) {
      const chip = document.createElement("span");
      chip.className = "cv-badge";
      chip.dataset.variant = "neutral";
      chip.textContent = cat + " ";
      if (state.categories[kind].length > 1) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "chip-del";
        del.setAttribute("aria-label", `Remove ${cat}`);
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
    const data = await ctx.api("/api/categories", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    state.categories = data.categories;
    renderCategories();
    ctx.syncCategorySelect();
  } catch (err) {
    ctx.setStatus(`Error: ${err.message}`, "danger");
  }
}

export function initSettings(deps) {
  ctx = deps;
  document.querySelectorAll('#theme-toggle input[name="theme"]').forEach((r) => {
    r.onchange = () => { if (r.checked) applyTheme(r.value); };
  });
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
  $("export-json").onclick = () => {
    downloadFile(
      "dumon-backup.json",
      JSON.stringify({ transactions: state.transactions, documents: state.documents, categories: state.categories }, null, 2),
      "application/json",
    );
  };
  $("export-csv").onclick = () => {
    const header = "id,type,user,date,amount,category,description,used,documentId";
    const rows = state.transactions.map((t) => [
      t.id, t.type, t.user || "", t.date, t.amount,
      `"${(t.category || "").replace(/"/g, '""')}"`,
      `"${(t.description || "").replace(/"/g, '""')}"`,
      t.used, t.documentId || "",
    ].join(","));
    downloadFile("dumon-transactions.csv", [header, ...rows].join("\n"), "text/csv");
  };
}
