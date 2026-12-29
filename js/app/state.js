export const PROFILES = {
  anton: { id: "anton", label: "Anton", initial: "A", avatarClass: "avatar-anton", dotColor: "#3b82f6" },
  nastya: { id: "nastya", label: "Nastya", initial: "N", avatarClass: "avatar-nastya", dotColor: "#ec4899" },
};

export const PALETTE = ["#3b82f6", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#06b6d4", "#ef4444", "#84cc16"];

export const state = {
  user: null,
  txType: "income",
  splitMode: "proportional",
  theme: (typeof window !== "undefined" && window.localStorage?.getItem?.("dumon_theme")) || "auto",
  editingId: null,
  transactions: [],
  documents: [],
  categories: { income: ["Salary", "Other"], expense: ["Credit Card", "Other"] },
};

export const $ = (id) => document.getElementById(id);
export const today = () => new Date().toISOString().slice(0, 10);
export const fmt = (n) => `$${(Number(n) || 0).toFixed(2)}`;
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function downloadFile(name, content, mime) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
