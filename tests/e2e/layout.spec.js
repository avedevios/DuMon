import { test, expect } from "@playwright/test";
import { startTestServer } from "./server.js";

let srv;

test.beforeAll(async () => {
  srv = await startTestServer();
});

test.beforeEach(() => {
  srv.reset();
});

test.afterAll(async () => {
  if (srv) await srv.close();
});

async function assertNoOverflow(page, label) {
  const issues = await page.evaluate(() => {
    const problems = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth + 1) {
      problems.push(`Horizontal scroll: scrollWidth=${doc.scrollWidth} > clientWidth=${doc.clientWidth}`);
    }
    const card = document.querySelector("#view-app:not([hidden]), #view-profiles:not([hidden])");
    if (card) {
      if (card.scrollWidth > card.clientWidth + 1) {
        problems.push(`Card horizontal scroll: scrollWidth=${card.scrollWidth} > clientWidth=${card.clientWidth}`);
      }
      const cardRect = card.getBoundingClientRect();
      const els = card.querySelectorAll("input, select, button, .cv-segmented, .stat, .tx-item, .chart-card");
      for (const el of els) {
        if (el.type === "radio") continue;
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
          const parent = el.closest("[data-field]");
          if (parent) {
            const pr = parent.getBoundingClientRect();
            if (Math.abs(r.width - pr.width) > 2) {
              problems.push(`Width mismatch vs [data-field]: <${el.tagName.toLowerCase()} id="${el.id}"> width=${r.width.toFixed(1)} vs parent=${pr.width.toFixed(1)}`);
            }
            if (r.right > pr.right + 1 || r.left < pr.left - 1) {
              problems.push(`Escapes [data-field] bounds: <${el.tagName.toLowerCase()} id="${el.id}"> [${r.left.toFixed(1)}, ${r.right.toFixed(1)}] vs [${pr.left.toFixed(1)}, ${pr.right.toFixed(1)}]`);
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
  await page.goto(srv.baseUrl);
  await expect(page.locator("#view-profiles")).toBeVisible();
  await assertNoOverflow(page, `${testInfo.project.name}/profiles`);

  // Direct login without PIN lands on Summary tab
  await page.click('[data-user="anton"]');
  await expect(page.locator("#view-app")).toBeVisible();
  await expect(page.locator("#split-mode-toggle")).toBeVisible();
  const navPos = await page.evaluate(() => {
    const nav = document.querySelector("#nav");
    const header = document.querySelector(".app-header");
    return {
      position: getComputedStyle(nav).position,
      navTop: nav.getBoundingClientRect().top,
      headerBottom: header.getBoundingClientRect().bottom,
    };
  });
  expect(navPos.position).toBe("fixed");
  expect(navPos.navTop).toBeGreaterThan(navPos.headerBottom);
  await assertNoOverflow(page, `${testInfo.project.name}/summary`);
  await page.click('#split-mode-toggle label[data-mode="percentage"]');
  await expect(page.locator("#pct-field")).toBeVisible();
  await assertNoOverflow(page, `${testInfo.project.name}/summary-percentage`);

  // Entry tab
  await page.click('#nav [role="tab"][data-tab="entry"]');
  await expect(page.locator("#tx-form")).toBeVisible();
  await assertNoOverflow(page, `${testInfo.project.name}/entry`);

  // Docs tab
  await page.click('#nav [role="tab"][data-tab="docs"]');
  await expect(page.locator("#docs-list")).toBeVisible();
  await assertNoOverflow(page, `${testInfo.project.name}/docs`);

  // Settings tab & theme switcher (default auto)
  await page.click('#nav [role="tab"][data-tab="settings"]');
  await expect(page.locator('#theme-toggle input[value="auto"]')).toBeChecked();
  await assertNoOverflow(page, `${testInfo.project.name}/settings-auto`);

  await page.click('#theme-toggle label[data-theme="light"]');
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await assertNoOverflow(page, `${testInfo.project.name}/settings-light`);

  await page.click('#theme-toggle label[data-theme="dark"]');
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await assertNoOverflow(page, `${testInfo.project.name}/settings-dark`);
});
