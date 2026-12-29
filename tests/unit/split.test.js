import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeSplit, round2 } from "../../api/_kv.js";
import { computeClientSplit } from "../../js/app/api.js";

function toTransactions({ antonIncome = 0, nastyaIncome = 0, antonAdvances = 0, nastyaAdvances = 0, totalExpenses = 0 }) {
  const list = [];
  if (antonIncome) list.push({ id: "ai", type: "income", user: "anton", amount: antonIncome, category: "Salary", used: false });
  if (nastyaIncome) list.push({ id: "ni", type: "income", user: "nastya", amount: nastyaIncome, category: "Salary", used: false });
  if (antonAdvances) list.push({ id: "aa", type: "advance", user: "anton", amount: antonAdvances, category: "Advance", used: false });
  if (nastyaAdvances) list.push({ id: "na", type: "advance", user: "nastya", amount: nastyaAdvances, category: "Advance", used: false });
  if (totalExpenses) list.push({ id: "ex", type: "expense", user: null, amount: totalExpenses, category: "Credit Card", used: false });
  return list;
}

function assertParity(server, client) {
  assert.equal(client.antonIncome, server.antonIncome);
  assert.equal(client.nastyaIncome, server.nastyaIncome);
  assert.equal(client.totalIncome, server.totalIncome);
  assert.equal(client.antonAdvances, server.antonAdvances);
  assert.equal(client.nastyaAdvances, server.nastyaAdvances);
  assert.equal(client.totalExpenses, server.totalExpenses);
  assert.equal(client.splitMode, server.splitMode);
  assert.equal(client.effectivePercent, server.percentage);
  assert.equal(client.antonShare, server.antonShare);
  assert.equal(client.nastyaShare, server.nastyaShare);
  assert.equal(client.combinedContribution, server.combinedContribution);
  assert.equal(client.difference, server.difference);
  assert.equal(client.antonFinalPay, server.antonFinalPay);
  assert.equal(client.nastyaFinalPay, server.nastyaFinalPay);
  assert.equal(client.warning, server.warning);
}

describe("round2", () => {
  it("rounds floating-point edge cases to 2 decimals", () => {
    assert.equal(round2(1.005), 1.01);
    assert.equal(round2(0.1 + 0.2), 0.3);
    assert.equal(round2(-12.345), -12.34);
  });
});

describe("computeSplit & computeClientSplit", () => {
  it("splits proportionally and deducts advances", () => {
    const input = { antonIncome: 5000, nastyaIncome: 3000, antonAdvances: 200, nastyaAdvances: 100, totalExpenses: 1600 };
    const server = computeSplit({ ...input, splitMode: "proportional" });
    const client = computeClientSplit(toTransactions(input), "proportional", "");

    assert.equal(server.antonShare, 1000);
    assert.equal(server.nastyaShare, 600);
    assert.equal(server.antonFinalPay, 800);
    assert.equal(server.nastyaFinalPay, 500);
    assert.equal(server.difference, 0);
    assert.equal(server.warning, null);
    assertParity(server, client);
  });

  it("handles rounding so proportional shares sum exactly to totalExpenses", () => {
    const input = { antonIncome: 1, nastyaIncome: 2, totalExpenses: 100 };
    const server = computeSplit({ ...input, antonAdvances: 0, nastyaAdvances: 0, splitMode: "proportional" });
    const client = computeClientSplit(toTransactions(input), "proportional", "");

    assert.equal(server.antonShare, 33.33);
    assert.equal(server.nastyaShare, 66.67);
    assert.equal(server.combinedContribution, 100);
    assert.equal(server.difference, 0);
    assertParity(server, client);
  });

  it("supports explicit percentage mode", () => {
    const input = { antonIncome: 4000, nastyaIncome: 2000, antonAdvances: 0, nastyaAdvances: 0, totalExpenses: 1500 };
    const server = computeSplit({ ...input, splitMode: "percentage", percentage: 25 });
    const client = computeClientSplit(toTransactions(input), "percentage", "25");

    assert.equal(server.percentage, 25);
    assert.equal(server.antonShare, 1000);
    assert.equal(server.nastyaShare, 500);
    assert.equal(server.difference, 0);
    assertParity(server, client);
  });

  it("auto-calculates percentage when omitted/blank", () => {
    const input = { antonIncome: 4000, nastyaIncome: 4000, antonAdvances: 0, nastyaAdvances: 0, totalExpenses: 2000 };
    const server = computeSplit({ ...input, splitMode: "percentage" });
    const client = computeClientSplit(toTransactions(input), "percentage", "");

    assert.equal(server.percentage, 25);
    assert.equal(server.antonShare, 1000);
    assert.equal(server.nastyaShare, 1000);
    assertParity(server, client);
  });

  it("handles min_offset when Anton earns more", () => {
    const input = { antonIncome: 5000, nastyaIncome: 3000, antonAdvances: 500, nastyaAdvances: 0, totalExpenses: 2000 };
    const server = computeSplit({ ...input, splitMode: "min_offset" });
    const client = computeClientSplit(toTransactions(input), "min_offset", "");

    assert.equal(server.antonShare, 2000);
    assert.equal(server.nastyaShare, 0);
    assert.equal(server.antonFinalPay, 1500);
    assert.equal(server.nastyaFinalPay, 0);
    assertParity(server, client);
  });

  it("handles min_offset when Nastya earns more", () => {
    const input = { antonIncome: 2500, nastyaIncome: 4000, antonAdvances: 0, nastyaAdvances: 300, totalExpenses: 1500 };
    const server = computeSplit({ ...input, splitMode: "min_offset" });
    const client = computeClientSplit(toTransactions(input), "min_offset", "");

    assert.equal(server.antonShare, 0);
    assert.equal(server.nastyaShare, 1500);
    assert.equal(server.antonFinalPay, 0);
    assert.equal(server.nastyaFinalPay, 1200);
    assertParity(server, client);
  });

  it("warns when total income is 0", () => {
    const input = { antonIncome: 0, nastyaIncome: 0, antonAdvances: 0, nastyaAdvances: 0, totalExpenses: 500 };
    const propServer = computeSplit({ ...input, splitMode: "proportional" });
    const propClient = computeClientSplit(toTransactions(input), "proportional", "");
    assert.match(propServer.warning, /Total income is 0/);
    assertParity(propServer, propClient);

    const pctServer = computeSplit({ ...input, splitMode: "percentage" });
    const pctClient = computeClientSplit(toTransactions(input), "percentage", "");
    assert.match(pctServer.warning, /Total income is 0/);
    assert.equal(pctServer.percentage, 0);
    assert.equal(pctClient.effectivePercent, null);
  });

  it("warns when expenses exceed combined income", () => {
    const input = { antonIncome: 1000, nastyaIncome: 500, antonAdvances: 0, nastyaAdvances: 0, totalExpenses: 2000 };
    const server = computeSplit({ ...input, splitMode: "proportional" });
    const client = computeClientSplit(toTransactions(input), "proportional", "");

    assert.equal(server.warning, "Total expenses exceed combined income.");
    assertParity(server, client);
  });

  it("ignores used transactions in computeClientSplit and aggregates categories", () => {
    const txs = [
      { id: "1", type: "income", user: "anton", amount: 1000, category: "Salary", used: false },
      { id: "2", type: "income", user: "anton", amount: 9999, category: "Salary", used: true },
      { id: "3", type: "expense", user: null, amount: 200, category: "Rent", used: false },
      { id: "4", type: "expense", user: null, amount: 50, category: "Rent", used: false },
    ];
    const res = computeClientSplit(txs, "proportional", "");
    assert.equal(res.unusedCount, 3);
    assert.equal(res.antonIncome, 1000);
    assert.equal(res.totalExpenses, 250);
    assert.deepEqual(res.incomeByCategory, { Salary: 1000 });
    assert.deepEqual(res.expenseByCategory, { Rent: 250 });
  });
});
