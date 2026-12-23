import crypto from "node:crypto";
import { getSessionUser } from "./_auth.js";
import { getRedis, getJson, setJson, parseBody, KEYS, computeSplit } from "./_kv.js";

const VALID_MODES = new Set(["proportional", "percentage", "min_offset"]);

export default async function handler(req, res) {
  const user = getSessionUser(req);
  if (!user) return res.status(401).json({ error: "Unauthorized" });

  try {
    const redis = getRedis();

    if (req.method === "GET") {
      const documents = await getJson(redis, KEYS.documents, []);
      return res.status(200).json({ documents });
    }

    if (req.method === "POST") {
      const body = parseBody(req);
      const date = String(body.date || new Date().toISOString().slice(0, 10)).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({ error: "Valid date (YYYY-MM-DD) is required" });
      }
      const splitMode = VALID_MODES.has(body.splitMode) ? body.splitMode : "proportional";
      const percentage =
        body.percentage !== undefined && body.percentage !== null && body.percentage !== ""
          ? Number(body.percentage)
          : undefined;

      const transactions = await getJson(redis, KEYS.transactions, []);
      const unused = transactions.filter((t) => !t.used);
      if (unused.length === 0) {
        return res.status(400).json({ error: "No unused transactions to finalize" });
      }

      const sumBy = (fn) => unused.filter(fn).reduce((acc, t) => acc + Number(t.amount || 0), 0);
      const antonIncome = sumBy((t) => t.type === "income" && t.user === "anton");
      const nastyaIncome = sumBy((t) => t.type === "income" && t.user === "nastya");
      const antonAdvances = sumBy((t) => t.type === "advance" && t.user === "anton");
      const nastyaAdvances = sumBy((t) => t.type === "advance" && t.user === "nastya");
      const totalExpenses = sumBy((t) => t.type === "expense");

      const calc = computeSplit({
        antonIncome,
        nastyaIncome,
        antonAdvances,
        nastyaAdvances,
        totalExpenses,
        splitMode,
        percentage,
      });

      const docId = crypto.randomUUID();
      const includedIds = unused.map((t) => t.id);

      const incomeByCategory = {};
      const expenseByCategory = {};
      for (const t of unused) {
        const cat = t.category || "Other";
        if (t.type === "income") {
          incomeByCategory[cat] = Math.round(((incomeByCategory[cat] || 0) + Number(t.amount)) * 100) / 100;
        } else if (t.type === "expense") {
          expenseByCategory[cat] = Math.round(((expenseByCategory[cat] || 0) + Number(t.amount)) * 100) / 100;
        }
      }

      const doc = {
        id: docId,
        date,
        createdBy: user.id,
        createdAt: new Date().toISOString(),
        ...calc,
        incomeByCategory,
        expenseByCategory,
        transactionIds: includedIds,
      };

      const idSet = new Set(includedIds);
      const updatedTransactions = transactions.map((t) =>
        idSet.has(t.id) ? { ...t, used: true, documentId: docId } : t
      );

      const documents = await getJson(redis, KEYS.documents, []);
      documents.unshift(doc);

      await Promise.all([
        setJson(redis, KEYS.documents, documents),
        setJson(redis, KEYS.transactions, updatedTransactions),
      ]);

      return res.status(201).json({ document: doc });
    }

    if (req.method === "DELETE") {
      // Rollback ONLY the most recent finalized document
      const documents = await getJson(redis, KEYS.documents, []);
      if (documents.length === 0) {
        return res.status(404).json({ error: "No finalized documents to roll back" });
      }
      const [latest, ...rest] = documents;
      const transactions = await getJson(redis, KEYS.transactions, []);
      const restored = transactions.map((t) =>
        t.documentId === latest.id ? { ...t, used: false, documentId: null } : t
      );

      await Promise.all([
        setJson(redis, KEYS.documents, rest),
        setJson(redis, KEYS.transactions, restored),
      ]);

      return res.status(200).json({ rolledBack: latest.id });
    }

    res.setHeader("Allow", "GET, POST, DELETE");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("Documents API error:", err);
    return res.status(500).json({ error: "Database error" });
  }
}
