import { PALETTE, escapeHtml } from "./state.js";

export function renderPieChart(container, map) {
  const entries = Object.entries(map || {}).filter(([, v]) => v > 0);
  const total = entries.reduce((a, [, v]) => a + v, 0);
  if (!entries.length || total <= 0) {
    container.innerHTML = `<p class="cv-mt-2 cv-mb-2 cv-text-xs cv-muted">No data</p>`;
    return;
  }
  let cum = 0;
  const r = 42;
  const cx = 50;
  const cy = 50;
  const slices = entries.map(([label, val], idx) => {
    const frac = val / total;
    const color = PALETTE[idx % PALETTE.length];
    if (frac >= 0.9999) {
      return { svg: `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />`, label, val, color, pct: 100 };
    }
    const a1 = cum * 2 * Math.PI - Math.PI / 2;
    cum += frac;
    const a2 = cum * 2 * Math.PI - Math.PI / 2;
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2);
    const y2 = cy + r * Math.sin(a2);
    const large = frac > 0.5 ? 1 : 0;
    return {
      svg: `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z" fill="${color}" />`,
      label,
      val,
      color,
      pct: Math.round(frac * 100),
    };
  });
  container.innerHTML = `
    <svg viewBox="0 0 100 100" width="120" height="120" aria-label="Pie chart">
      ${slices.map((s) => s.svg).join("")}
    </svg>
    <div class="legend">
      ${slices.map((s) => `<div class="legend-item"><span><span class="swatch" style="background:${s.color}"></span>${escapeHtml(s.label)}</span><strong>${s.pct}%</strong></div>`).join("")}
    </div>
  `;
}
