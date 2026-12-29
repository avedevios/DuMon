import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { computeSplit, round2 } from "../../api/_kv.js";

const HTML = fs.readFileSync(path.resolve("index.html"), "utf8");

function initialData() {
  return {
    user: null,
    transactions: [
      { id: "1", type: "income", user: "anton", date: "2026-12-01", amount: 5000, category: "Salary", description: "December salary", used: false, documentId: null },
      { id: "2", type: "income", user: "nastya", date: "2026-12-02", amount: 3000, category: "Salary", description: "December salary", used: false, documentId: null },
      { id: "3", type: "expense", user: null, date: "2026-12-05", amount: 1200, category: "Credit Card", description: "Groceries & bills", used: false, documentId: null },
      { id: "4", type: "advance", user: "nastya", date: "2026-12-06", amount: 250, category: "Advance", description: "Paid cash", used: false, documentId: null },
    ],
    documents: [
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
        transactionIds: [],
      },
    ],
    categories: {
      income: ["Salary", "Bonus", "Other"],
      expense: ["Credit Card", "Rent", "Other"],
    },
  };
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      try { resolve(JSON.parse(raw || "{}")); } catch { resolve({}); }
    });
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

export async function startTestServer() {
  let state = initialData();

  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = parsedUrl.pathname;

    if (pathname === "/api/me") {
      if (!state.user) return sendJson(res, 401, { error: "Unauthorized" });
      return sendJson(res, 200, { user: state.user });
    }

    if (pathname === "/api/login" && req.method === "POST") {
      const body = await readJsonBody(req);
      const id = String(body.user || "").toLowerCase();
      if (id !== "anton" && id !== "nastya") return sendJson(res, 400, { error: "Unknown user" });
      state.user = { id, label: id === "anton" ? "Anton" : "Nastya" };
      return sendJson(res, 200, { user: state.user });
    }

    if (pathname === "/api/logout" && req.method === "POST") {
      state.user = null;
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === "/api/transactions") {
      if (req.method === "GET") {
        return sendJson(res, 200, { transactions: state.transactions });
      }
      if (req.method === "POST") {
        const body = await readJsonBody(req);
        const tx = {
          id: crypto.randomUUID(),
          type: body.type,
          user: body.type === "expense" ? null : (state.user?.id || "anton"),
          createdBy: state.user?.id || "anton",
          date: body.date,
          amount: round2(body.amount),
          category: body.category || "Other",
          description: body.description || "",
          used: false,
          documentId: null,
        };
        state.transactions.unshift(tx);
        return sendJson(res, 201, { transaction: tx });
      }
      if (req.method === "PUT") {
        const body = await readJsonBody(req);
        const idx = state.transactions.findIndex((t) => t.id === body.id);
        if (idx === -1) return sendJson(res, 404, { error: "Transaction not found" });
        state.transactions[idx] = {
          ...state.transactions[idx],
          date: body.date ?? state.transactions[idx].date,
          amount: round2(body.amount ?? state.transactions[idx].amount),
          category: body.category ?? state.transactions[idx].category,
          description: body.description ?? state.transactions[idx].description,
        };
        return sendJson(res, 200, { transaction: state.transactions[idx] });
      }
      if (req.method === "DELETE") {
        const id = parsedUrl.searchParams.get("id");
        const idx = state.transactions.findIndex((t) => t.id === id);
        if (idx === -1) return sendJson(res, 404, { error: "Transaction not found" });
        state.transactions.splice(idx, 1);
        return sendJson(res, 200, { deleted: id });
      }
    }

    if (pathname === "/api/documents") {
      if (req.method === "GET") {
        return sendJson(res, 200, { documents: state.documents });
      }
      if (req.method === "POST") {
        const body = await readJsonBody(req);
        const unused = state.transactions.filter((t) => !t.used);
        if (!unused.length) return sendJson(res, 400, { error: "No unused transactions to finalize" });
        const sumBy = (fn) => unused.filter(fn).reduce((acc, t) => acc + Number(t.amount || 0), 0);
        const calc = computeSplit({
          antonIncome: sumBy((t) => t.type === "income" && t.user === "anton"),
          nastyaIncome: sumBy((t) => t.type === "income" && t.user === "nastya"),
          antonAdvances: sumBy((t) => t.type === "advance" && t.user === "anton"),
          nastyaAdvances: sumBy((t) => t.type === "advance" && t.user === "nastya"),
          totalExpenses: sumBy((t) => t.type === "expense"),
          splitMode: body.splitMode || "proportional",
          percentage: body.percentage,
        });
        const docId = crypto.randomUUID();
        const incomeByCategory = {};
        const expenseByCategory = {};
        for (const t of unused) {
          const cat = t.category || "Other";
          if (t.type === "income") incomeByCategory[cat] = round2((incomeByCategory[cat] || 0) + Number(t.amount));
          if (t.type === "expense") expenseByCategory[cat] = round2((expenseByCategory[cat] || 0) + Number(t.amount));
        }
        const doc = {
          id: docId,
          date: body.date,
          ...calc,
          incomeByCategory,
          expenseByCategory,
          transactionIds: unused.map((t) => t.id),
        };
        const idSet = new Set(doc.transactionIds);
        state.transactions = state.transactions.map((t) => (idSet.has(t.id) ? { ...t, used: true, documentId: docId } : t));
        state.documents.unshift(doc);
        return sendJson(res, 201, { document: doc });
      }
      if (req.method === "DELETE") {
        if (!state.documents.length) return sendJson(res, 404, { error: "No documents" });
        const [latest, ...rest] = state.documents;
        state.documents = rest;
        state.transactions = state.transactions.map((t) =>
          t.documentId === latest.id ? { ...t, used: false, documentId: null } : t
        );
        return sendJson(res, 200, { rolledBack: latest.id });
      }
    }

    if (pathname === "/api/categories") {
      if (req.method === "GET") {
        return sendJson(res, 200, { categories: state.categories });
      }
      if (req.method === "PUT") {
        const body = await readJsonBody(req);
        state.categories = {
          income: Array.isArray(body.income) && body.income.length ? body.income : state.categories.income,
          expense: Array.isArray(body.expense) && body.expense.length ? body.expense : state.categories.expense,
        };
        return sendJson(res, 200, { categories: state.categories });
      }
    }

    if (pathname.endsWith(".css") || pathname.endsWith(".js")) {
      const filePath = path.resolve(process.cwd(), "." + pathname);
      if (filePath.startsWith(process.cwd() + path.sep) && fs.existsSync(filePath)) {
        const mime = pathname.endsWith(".css") ? "text/css; charset=utf-8" : "application/javascript; charset=utf-8";
        res.writeHead(200, { "Content-Type": mime });
        return res.end(fs.readFileSync(filePath));
      }
      res.writeHead(404);
      return res.end("Not found");
    }

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(HTML);
  });

  const baseUrl = await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
  });

  return {
    baseUrl,
    reset() {
      state = initialData();
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
