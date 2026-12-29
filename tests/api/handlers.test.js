import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import loginHandler from "../../api/login.js";
import logoutHandler from "../../api/logout.js";
import meHandler from "../../api/me.js";
import transactionsHandler from "../../api/transactions.js";
import documentsHandler from "../../api/documents.js";
import categoriesHandler from "../../api/categories.js";
import { createSessionCookie } from "../../api/_auth.js";

const origMockKv = process.env.MOCK_KV;
const origSecret = process.env.SESSION_SECRET;

function makeCookie(userId = "anton") {
  return createSessionCookie(userId).split(";")[0];
}

async function callHandler(handler, { method = "GET", body, query = {}, cookie } = {}) {
  const headers = new Map();
  let statusCode = 200;
  let jsonBody = null;

  const req = {
    method,
    body,
    query,
    headers: cookie ? { cookie } : {},
  };
  const res = {
    setHeader(key, val) {
      headers.set(key.toLowerCase(), val);
      return res;
    },
    status(code) {
      statusCode = code;
      return res;
    },
    json(data) {
      jsonBody = data;
      return res;
    },
  };

  await handler(req, res);
  return { status: statusCode, body: jsonBody, headers };
}

beforeEach(() => {
  process.env.MOCK_KV = "1";
  process.env.SESSION_SECRET = "api-test-secret";
  globalThis.__dumonMockKv = undefined;
});

afterEach(() => {
  if (origMockKv === undefined) delete process.env.MOCK_KV;
  else process.env.MOCK_KV = origMockKv;
  if (origSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = origSecret;
  globalThis.__dumonMockKv = undefined;
});

describe("auth endpoints", () => {
  it("POST /api/login rejects GET and unknown users, sets cookie on valid user", async () => {
    assert.equal((await callHandler(loginHandler, { method: "GET" })).status, 405);
    assert.equal((await callHandler(loginHandler, { method: "POST", body: { user: "bob" } })).status, 400);

    const res = await callHandler(loginHandler, { method: "POST", body: { user: "anton" } });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { user: { id: "anton", label: "Anton" } });
    assert.ok(res.headers.get("set-cookie")?.includes("dumon_session="));
  });

  it("GET /api/me enforces session cookie", async () => {
    assert.equal((await callHandler(meHandler, { method: "GET" })).status, 401);
    const res = await callHandler(meHandler, { method: "GET", cookie: makeCookie("nastya") });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { user: { id: "nastya", label: "Nastya" } });
  });

  it("POST /api/logout rejects GET and clears cookie", async () => {
    assert.equal((await callHandler(logoutHandler, { method: "GET" })).status, 405);
    const res = await callHandler(logoutHandler, { method: "POST" });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
    assert.ok(res.headers.get("set-cookie")?.includes("Max-Age=0"));
  });
});

describe("/api/transactions", () => {
  it("requires authentication", async () => {
    assert.equal((await callHandler(transactionsHandler, { method: "GET" })).status, 401);
  });

  it("supports GET, POST, PUT, DELETE and validates inputs", async () => {
    const cookie = makeCookie("anton");

    const listRes = await callHandler(transactionsHandler, { method: "GET", cookie });
    assert.equal(listRes.status, 200);
    assert.ok(listRes.body.transactions.length > 0);

    // Invalid POST cases
    assert.equal((await callHandler(transactionsHandler, { method: "POST", cookie, body: { type: "bad", date: "2026-12-20", amount: 10 } })).status, 400);
    assert.equal((await callHandler(transactionsHandler, { method: "POST", cookie, body: { type: "expense", date: "20-12-2026", amount: 10 } })).status, 400);
    assert.equal((await callHandler(transactionsHandler, { method: "POST", cookie, body: { type: "expense", date: "2026-12-20", amount: -5 } })).status, 400);

    // Valid POST
    const createRes = await callHandler(transactionsHandler, {
      method: "POST",
      cookie,
      body: { type: "expense", date: "2026-12-20", amount: 123.456, category: "Food", description: "Lunch" },
    });
    assert.equal(createRes.status, 201);
    const created = createRes.body.transaction;
    assert.equal(created.amount, 123.46);
    assert.equal(created.user, null);
    assert.equal(created.used, false);

    // PUT unknown id
    assert.equal((await callHandler(transactionsHandler, { method: "PUT", cookie, body: { id: "missing", amount: 50 } })).status, 404);

    // Valid PUT
    const updateRes = await callHandler(transactionsHandler, {
      method: "PUT",
      cookie,
      body: { id: created.id, amount: 200, description: "Dinner" },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.transaction.amount, 200);
    assert.equal(updateRes.body.transaction.description, "Dinner");

    // DELETE unknown id
    assert.equal((await callHandler(transactionsHandler, { method: "DELETE", cookie, query: { id: "missing" } })).status, 404);

    // Valid DELETE
    const delRes = await callHandler(transactionsHandler, { method: "DELETE", cookie, query: { id: created.id } });
    assert.equal(delRes.status, 200);
    assert.deepEqual(delRes.body, { deleted: created.id });
  });

  it("returns 409 when editing or deleting a used transaction", async () => {
    const cookie = makeCookie("anton");
    await callHandler(documentsHandler, { method: "POST", cookie, body: { date: "2026-12-29", splitMode: "proportional" } });
    const listRes = await callHandler(transactionsHandler, { method: "GET", cookie });
    const usedTx = listRes.body.transactions.find((t) => t.used);
    assert.ok(usedTx);

    assert.equal((await callHandler(transactionsHandler, { method: "PUT", cookie, body: { id: usedTx.id, amount: 999 } })).status, 409);
    assert.equal((await callHandler(transactionsHandler, { method: "DELETE", cookie, query: { id: usedTx.id } })).status, 409);
  });
});

describe("/api/documents", () => {
  it("finalizes unused transactions, rejects empty finalize, and rolls back latest doc", async () => {
    const cookie = makeCookie("anton");

    const finalizeRes = await callHandler(documentsHandler, {
      method: "POST",
      cookie,
      body: { date: "2026-12-29", splitMode: "proportional" },
    });
    assert.equal(finalizeRes.status, 201);
    const doc = finalizeRes.body.document;
    assert.equal(doc.date, "2026-12-29");
    assert.ok(doc.transactionIds.length > 0);

    // All transactions now used -> second finalize fails with 400
    assert.equal((await callHandler(documentsHandler, { method: "POST", cookie, body: { date: "2026-12-30" } })).status, 400);

    // Rollback latest document restores transactions
    const rollbackRes = await callHandler(documentsHandler, { method: "DELETE", cookie });
    assert.equal(rollbackRes.status, 200);
    assert.deepEqual(rollbackRes.body, { rolledBack: doc.id });

    const txRes = await callHandler(transactionsHandler, { method: "GET", cookie });
    assert.ok(txRes.body.transactions.every((t) => t.used === false && t.documentId === null));
  });
});

describe("/api/categories", () => {
  it("returns defaults and deduplicates/trims/falls back on PUT", async () => {
    const cookie = makeCookie("anton");

    const getRes = await callHandler(categoriesHandler, { method: "GET", cookie });
    assert.equal(getRes.status, 200);
    assert.deepEqual(getRes.body.categories, {
      income: ["Salary", "Other"],
      expense: ["Credit Card", "Other"],
    });

    const putRes = await callHandler(categoriesHandler, {
      method: "PUT",
      cookie,
      body: {
        income: [" Salary ", "Bonus", "Bonus", ""],
        expense: [],
      },
    });
    assert.equal(putRes.status, 200);
    assert.deepEqual(putRes.body.categories, {
      income: ["Salary", "Bonus"],
      expense: ["Credit Card", "Other"],
    });
  });
});
