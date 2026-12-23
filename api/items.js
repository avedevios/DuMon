import { Redis } from "@upstash/redis";
import { getSessionUser } from "./_auth.js";

const ITEMS_KEY = "pilot:items";

function getRedis() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new Error("Missing KV REST API credentials");
  }
  return new Redis({ url, token });
}

export default async function handler(req, res) {
  const user = getSessionUser(req);
  if (!user) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const redis = getRedis();

    if (req.method === "GET") {
      const raw = await redis.lrange(ITEMS_KEY, 0, 49);
      const items = raw.map((entry) => (typeof entry === "string" ? JSON.parse(entry) : entry));
      return res.status(200).json({ items });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 100) {
        return res.status(400).json({ error: "Name is required (1-100 chars)" });
      }

      const item = {
        id: Date.now().toString(36),
        name,
        author: user.id,
        authorLabel: user.label,
        createdAt: new Date().toISOString(),
      };
      await redis.lpush(ITEMS_KEY, JSON.stringify(item));
      await redis.ltrim(ITEMS_KEY, 0, 49);
      return res.status(201).json({ item });
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("KV error:", err);
    return res.status(500).json({ error: "Database error" });
  }
}
