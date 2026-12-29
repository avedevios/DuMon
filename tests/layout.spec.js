import { test, expect } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const HTML = fs.readFileSync(path.resolve("index.html"), "utf8");

let server;
let baseUrl;

const mockTransactions = [
  { id: "1", type: "income", user: "anton", date: "2026-12-01", amount: 5000, category: "Salary", description: "December salary", used: false },
  { id: "2", type: "income", user: "nastya", date: "2026-12-02", amount: 3000, category: "Salary", description: "December salary", used: false },
  { id: "3", type: "expense", user: "anton", date: "2026-12-05", amount: 1200, category: "Credit Card", description: "Groceries & bills", used: false },
  { id: "4", type: "advance", user: "nastya", date: "2026-12-06", amount: 250, category: "Advance", description: "Paid cash", used: false },
];

const mockDocuments = [
  {
    id: "doc-1",
    date: "2026-11-30",
    splitMode: "proportional",
    antonIncome: 4800,
    nastyaIncome: 2800,
    totalIncome: 7600,
    antonAdvances: 0,
    nastyaAdvances: 100,
    totalExpenses: 1800,
    antonFinalPay: 1136.84,
    nastyaFinalPay: 563.16,
    incomeByCategory: { Salary: 7600 },
    expenseByCategory: { "Credit Card": 1800 },
  },
];

const mockCategories = { income: ["Salary", "Bonus", "Other"], expense: ["Credit Card", "Rent", "Other"] };

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = req.url?.split("?")[0] || "/";
    if (url === "/api/me") {
      res.writeHead(401, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "Unauthorized" }));
    }
    if (url === "/api/login" && req.method === "POST") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ user: { id: "anton", label: "Anton" } }));
    }
    if (url === "/api/logout") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ok: true }));
    }
    if (url === "/api/transactions") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ transactions: mockTransactions }));
    }
    if (url === "/api/documents") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ documents: mockDocuments }));
    }
    if (url === "/api/categories") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ categories: mockCategories }));
    }
    if (url.endsWith(".css") || url.endsWith(".js")) {
      const filePath = path.resolve(process.cwd(), "." + url);
      if (filePath.startsWith(process.cwd() + path.sep) && fs.existsSync(filePath)) {
        const mime = url.endsWith(".css") ? "text/css; charset=utf-8" : "application/javascript; charset=utf-8";
        res.writeHead(200, { "Content-Type": mime });
        return res.end(fs.readFileSync(filePath));
      }
      res.writeHead(404);
      return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(HTML);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", () => {
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
    resolve();
  }));
});

test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

async function assertNoOverflow(page, label) {
  const issues = await page.evaluate(() => {
    const problems = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth + 1) {
      problems.push(`Horizontal scroll: scrollWidth=${doc.scrollWidth} > clientWidth=${doc.clientWidth}`);
    }
    const card = document.querySelector("#view-app:not(.hidden), #view-profiles:not(.hidden)");
    if (card) {
      if (card.scrollWidth > card.clientWidth + 1) {
        problems.push(`Card horizontal scroll: scrollWidth=${card.scrollWidth} > clientWidth=${card.clientWidth}`);
      }
      const cardRect = card.getBoundingClientRect();
      const els = card.querySelectorAll("input, select, button, .segmented, .stat, .tx-item, .chart-card");
      for (const el of els) {
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden" || el.offsetParent === null) continue;
        const r = el.getBoundingClientRect();
        if (r.right > cardRect.right + 2) {
          problems.push(`Overflow right: <${el.tagName.toLowerCase()} id="${el.id}" class="${el.className}"> right=${r.right.toFixed(1)} > card.right=${cardRect.right.toFixed(1)}`);
        }
        if (r.left < cardRect.left - 2) {
          problems.push(`Overflow left: <${el.tagName.toLowerCase()} id="${el.id}" class="${el.className}"> left=${r.left.toFixed(1)} < card.left=${cardRect.left.toFixed(1)}`);
        }
        if ((el.tagName === "INPUT" || el.tagName === "SELECT") && r.width < 80) {
          problems.push(`Too narrow control: <${el.tagName.toLowerCase()} id="${el.id}"> width=${r.width.toFixed(1)}`);
        }
        if (el.tagName === "INPUT" || el.tagName === "SELECT") {
          const parent = el.closest(".field");
          if (parent) {
            const pr = parent.getBoundingClientRect();
            if (Math.abs(r.width - pr.width) > 2) {
              problems.push(`Width mismatch vs .field: <${el.tagName.toLowerCase()} id="${el.id}"> width=${r.width.toFixed(1)} vs parent=${pr.width.toFixed(1)}`);
            }
            if (r.right > pr.right + 1 || r.left < pr.left - 1) {
              problems.push(`Escapes .field bounds: <${el.tagName.toLowerCase()} id="${el.id}"> [${r.left.toFixed(1)}, ${r.right.toFixed(1)}] vs [${pr.left.toFixed(1)}, ${pr.right.toFixed(1)}]`);
            }
          }
        }
      }
    }
    return problems;
  });
  expect(issues, `Layout issues on ${label}`).toEqual([]);
}

test("layout, PIN-less login, split mode toggle, and theme switcher", async ({ page }, testInfo) => {
  await page.goto(baseUrl);
  await expect(page.locator("#view-profiles")).toBeVisible();
  await assertNoOverflow(page, `${testInfo.project.name}/profiles`);

  // Direct login without PIN
  await page.click('[data-user="anton"]');
  await expect(page.locator("#view-app")).toBeVisible();
  await assertNoOverflow(page, `${testInfo.project.name}/entry`);

  // Summary tab & split mode segmented control
  await page.click('#nav button[data-tab="summary"]');
  await expect(page.locator("#split-mode-toggle")).toBeVisible();
  await assertNoOverflow(page, `${testInfo.project.name}/summary`);
  await page.click('#split-mode-toggle button[data-mode="percentage"]');
  await expect(page.locator("#pct-field")).toBeVisible();
  await assertNoOverflow(page, `${testInfo.project.name}/summary-percentage`);

  // Docs tab
  await page.click('#nav button[data-tab="docs"]');
  await expect(page.locator("#docs-list")).toBeVisible();
  await assertNoOverflow(page, `${testInfo.project.name}/docs`);

  // Settings tab & theme switcher (default auto)
  await page.click('#nav button[data-tab="settings"]');
  await expect(page.locator('#theme-toggle button[data-theme="auto"]')).toHaveClass(/active/);
  await assertNoOverflow(page, `${testInfo.project.name}/settings-auto`);

  await page.click('#theme-toggle button[data-theme="light"]');
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await assertNoOverflow(page, `${testInfo.project.name}/settings-light`);

  await page.click('#theme-toggle button[data-theme="dark"]');
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await assertNoOverflow(page, `${testInfo.project.name}/settings-dark`);
});
