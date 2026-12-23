import crypto from "node:crypto";
import { getSessionUser } from "./_auth.js";
import { getRedis, getJson, setJson, parseBody, KEYS, round2 } from "./_kv.js";

const VALID_TYPES = new Set(["income", "expense", "advance"]);

export default async function handler(req, res) {
  const user = getSessionUser(req);
  if (!user) return res.status(401).json({ error: "Unauthorized" });

  try {
    const redis = getRedis();

    if (req.method === "GET") {
      const transactions = await getJson(redis, KEYS.transactions, []);
      return res.status(200).json({ transactions });
    }

    if (req.method === "POST") {
      const body = parseBody(req);
      const type = String(body.type || "").trim();
      if (!VALID_TYPES.has(type)) {
        return res.status(400).json({ error: "Invalid type (income, expense, advance)" });
      }
      const date = String(body.date || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({ error: "Valid date (YYYY-MM-DD) is required" });
      }
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ error: "Amount must be a positive number" });
      }
      const category = typeof body.category === "string" ? body.category.trim().slice(0, 60) : "";
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 200) : "";

      const tx = {
        id: crypto.randomUUID(),
        type,
        user: type === "expense" ? null : user.id,
        createdBy: user.id,
        date,
        amount: round2(amount),
        category: category || (type === "expense" ? "Other" : type === "income" ? "Other" : "Advance"),
        description,
        used: false,
        documentId: null,
        createdAt: new Date().toISOString(),
      };

      const transactions = await getJson(redis, KEYS.transactions, []);
      transactions.unshift(tx);
      await setJson(redis, KEYS.transactions, transactions);
      return res.status(201).json({ transaction: tx });
    }

    if (req.method === "PUT") {
      const body = parseBody(req);
      const id = String(body.id || "").trim();
      if (!id) return res.status(400).json({ error: "Transaction id is required" });

      const transactions = await getJson(redis, KEYS.transactions, []);
      const idx = transactions.findIndex((t) => t.id === id);
      if (idx === -1) return res.status(404).json({ error: "Transaction not found" });
      if (transactions[idx].used) {
        return res.status(409).json({ error: "Cannot edit a transaction already used in a document" });
      }

      const date = body.date !== undefined ? String(body.date).trim() : transactions[idx].date;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({ error: "Valid date (YYYY-MM-DD) is required" });
      }
      const amount = body.amount !== undefined ? Number(body.amount) : transactions[idx].amount;
      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ error: "Amount must be a positive number" });
      }
      const category =
        body.category !== undefined
          ? String(body.category || "").trim().slice(0, 60)
          : transactions[idx].category;
      const description =
        body.description !== undefined
          ? String(body.description || "").trim().slice(0, 200)
          : transactions[idx].description;

      transactions[idx] = {
        ...transactions[idx],
        date,
        amount: round2(amount),
        category: category || "Other",
        description,
      };
      await setJson(redis, KEYS.transactions, transactions);
      return res.status(200).json({ transaction: transactions[idx] });
    }

    if (req.method === "DELETE") {
      const id = String(req.query?.id || parseBody(req).id || "").trim();
      if (!id) return res.status(400).json({ error: "Transaction id is required" });

      const transactions = await getJson(redis, KEYS.transactions, []);
      const idx = transactions.findIndex((t) => t.id === id);
      if (idx === -1) return res.status(404).json({ error: "Transaction not found" });
      if (transactions[idx].used) {
        return res.status(409).json({ error: "Cannot delete a transaction already used in a document" });
      }

      transactions.splice(idx, 1);
      await setJson(redis, KEYS.transactions, transactions);
      return res.status(200).json({ deleted: id });
    }

    res.setHeader("Allow", "GET, POST, PUT, DELETE");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("Transactions API error:", err);
    return res.status(500).json({ error: "Database error" });
  }
}
