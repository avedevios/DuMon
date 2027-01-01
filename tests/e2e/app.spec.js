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

test("add, edit, and delete transaction", async ({ page }) => {
  await page.goto(srv.baseUrl);
  await page.click('[data-user="anton"]');
  await expect(page.locator("#view-app")).toBeVisible();
  await page.click('#nav [role="tab"][data-tab="entry"]');

  // Add expense
  await page.click('#type-toggle label[data-type="expense"]');
  await page.fill("#tx-amount", "150");
  await page.fill("#tx-date", "2026-12-20");
  await page.selectOption("#tx-category", "Rent");
  await page.fill("#tx-desc", "Internet bill");
  await page.click("#tx-submit");

  const newItem = page.locator("#unused-list .tx-item", { hasText: "Internet bill" });
  await expect(newItem).toBeVisible();
  await expect(newItem).toContainText("$150.00");

  // Edit expense
  await newItem.getByRole("button", { name: "Edit" }).click();
  await expect(page.locator("#tx-submit")).toHaveText("Update Entry");
  await page.fill("#tx-amount", "175");
  await page.fill("#tx-desc", "Internet & TV");
  await page.click("#tx-submit");

  const updatedItem = page.locator("#unused-list .tx-item", { hasText: "Internet & TV" });
  await expect(updatedItem).toBeVisible();
  await expect(updatedItem).toContainText("$175.00");

  // Delete expense
  await updatedItem.getByRole("button", { name: "Del" }).click();
  await expect(page.locator("#unused-list .tx-item", { hasText: "Internet & TV" })).toHaveCount(0);
});

test("finalize month and rollback latest document", async ({ page }) => {
  await page.goto(srv.baseUrl);
  await page.click('[data-user="anton"]');
  await expect(page.locator("#split-mode-toggle")).toBeVisible();

  // Switch split modes and finalize
  await page.click('#split-mode-toggle label[data-mode="min_offset"]');
  await page.fill("#doc-date", "2026-12-29");
  await page.click("#finalize-btn");

  // Lands on Docs tab with 2 documents
  await expect(page.locator("#docs-list .tx-item")).toHaveCount(2);
  await expect(page.locator("#docs-list .tx-item").first()).toContainText("2026-12-29");
  await expect(page.locator("#docs-list .tx-item").first()).toContainText("min_offset");

  // Rollback restores transactions
  await page.click("#rollback-btn");
  await expect(page.locator("#docs-list .tx-item")).toHaveCount(1);

  await page.click('#nav [role="tab"][data-tab="entry"]');
  await expect(page.locator("#unused-list .tx-item")).toHaveCount(4);
});

test("add category in settings", async ({ page }) => {
  await page.goto(srv.baseUrl);
  await page.click('[data-user="anton"]');
  await page.click('#nav [role="tab"][data-tab="settings"]');

  await page.fill("#add-cat-expense", "Travel");
  await page.click("#btn-add-cat-expense");
  await expect(page.locator("#cats-expense .cv-badge", { hasText: "Travel" })).toBeVisible();

  // Available in Entry form
  await page.click('#nav [role="tab"][data-tab="entry"]');
  await page.click('#type-toggle label[data-type="expense"]');
  await expect(page.locator('#tx-category option[value="Travel"]')).toHaveCount(1);
});
