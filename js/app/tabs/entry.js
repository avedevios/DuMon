import { PROFILES, state, $, today, fmt, escapeHtml } from "../state.js";

let ctx = {};

const TYPE_VARIANT = {
  income: "success",
  expense: "danger",
  advance: "warning",
};

export function setTxType(type) {
  state.txType = type;
  const radio = document.querySelector(`#type-toggle input[value="${type}"]`);
  if (radio) radio.checked = true;
  $("category-field").hidden = type === "advance";
  syncCategorySelect();
}

export function syncCategorySelect(selected) {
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

export function renderUnused() {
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
    const variant = TYPE_VARIANT[t.type] || "neutral";
    const left = document.createElement("div");
    left.className = "tx-left";
    left.innerHTML = `<div class="tx-title"><span class="cv-badge" data-variant="${variant}">${escapeHtml(t.type)}</span><span>${escapeHtml(t.category || "")}</span></div>
      <div class="tx-meta">${escapeHtml(owner)} · ${escapeHtml(t.date)}${t.description ? " · " + escapeHtml(t.description) : ""}</div>`;
    const right = document.createElement("div");
    right.className = "tx-right";
    right.innerHTML = `<div class="tx-amount ${colorClass}">${t.type === "income" ? "+" : "-"}${fmt(t.amount)}</div>`;
    const actions = document.createElement("div");
    actions.className = "tx-actions";
    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.dataset.variant = "secondary";
    editBtn.className = "cv-small";
    editBtn.textContent = "Edit";
    editBtn.onclick = () => startEdit(t);
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.dataset.variant = "danger";
    delBtn.className = "cv-outline cv-small";
    delBtn.textContent = "Del";
    delBtn.onclick = () => deleteTx(t.id);
    actions.append(editBtn, delBtn);
    right.appendChild(actions);
    li.append(left, right);
    list.appendChild(li);
  }
}

export function startEdit(t) {
  state.editingId = t.id;
  setTxType(t.type);
  $("tx-amount").value = t.amount;
  $("tx-date").value = t.date;
  $("tx-desc").value = t.description || "";
  syncCategorySelect(t.category);
  $("tx-submit").textContent = "Update Entry";
  $("tx-cancel-edit").hidden = false;
  ctx.showTab("entry");
}

export function cancelEdit() {
  state.editingId = null;
  $("tx-form").reset();
  $("tx-date").value = today();
  $("tx-submit").textContent = "Save Entry";
  $("tx-cancel-edit").hidden = true;
  setTxType(state.txType);
}

async function deleteTx(id) {
  try {
    await ctx.api(`/api/transactions?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await ctx.loadAll();
  } catch (err) {
    ctx.setStatus(`Error: ${err.message}`, "danger");
  }
}

export function initEntry(deps) {
  ctx = deps;
  document.querySelectorAll('#type-toggle input[name="tx-type"]').forEach((r) => {
    r.onchange = () => { if (r.checked) setTxType(r.value); };
  });
  $("tx-cancel-edit").onclick = cancelEdit;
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
        await ctx.api("/api/transactions", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: state.editingId, ...payload }),
        });
      } else {
        await ctx.api("/api/transactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }
      cancelEdit();
      await ctx.loadAll();
    } catch (err) {
      ctx.setStatus(`Error: ${err.message}`, "danger");
    }
  };
}
