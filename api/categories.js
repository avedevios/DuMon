import { getSessionUser } from "./_auth.js";
import { getRedis, getJson, setJson, parseBody, KEYS, DEFAULT_CATEGORIES } from "./_kv.js";

export default async function handler(req, res) {
  const user = getSessionUser(req);
  if (!user) return res.status(401).json({ error: "Unauthorized" });

  try {
    const redis = getRedis();

    if (req.method === "GET") {
      const categories = await getJson(redis, KEYS.categories, DEFAULT_CATEGORIES);
      return res.status(200).json({
        categories: {
          income: Array.isArray(categories?.income) && categories.income.length ? categories.income : DEFAULT_CATEGORIES.income,
          expense: Array.isArray(categories?.expense) && categories.expense.length ? categories.expense : DEFAULT_CATEGORIES.expense,
        },
      });
    }

    if (req.method === "PUT") {
      const body = parseBody(req);
      const clean = (arr, fallback) => {
        if (!Array.isArray(arr)) return fallback;
        const unique = [...new Set(arr.map((s) => String(s || "").trim().slice(0, 60)).filter(Boolean))];
        return unique.length ? unique : fallback;
      };
      const categories = {
        income: clean(body.income, DEFAULT_CATEGORIES.income),
        expense: clean(body.expense, DEFAULT_CATEGORIES.expense),
      };
      await setJson(redis, KEYS.categories, categories);
      return res.status(200).json({ categories });
    }

    res.setHeader("Allow", "GET, PUT");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("Categories API error:", err);
    return res.status(500).json({ error: "Database error" });
  }
}
