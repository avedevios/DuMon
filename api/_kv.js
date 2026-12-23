import { Redis } from "@upstash/redis";

export const KEYS = {
  transactions: "transactions",
  documents: "documents",
  categories: "categories",
};

export const DEFAULT_CATEGORIES = {
  income: ["Salary", "Other"],
  expense: ["Credit Card", "Other"],
};

export function getRedis() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new Error("Missing KV REST API credentials");
  }
  return new Redis({ url, token });
}

export async function getJson(redis, key, fallback) {
  const raw = await redis.get(key);
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }
  return raw;
}

export async function setJson(redis, key, value) {
  await redis.set(key, JSON.stringify(value));
}

export function parseBody(req) {
  if (!req.body) return {};
  return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body;
}

export function computeSplit({
  antonIncome,
  nastyaIncome,
  antonAdvances,
  nastyaAdvances,
  totalExpenses,
  splitMode,
  percentage,
}) {
  const totalIncome = round2(antonIncome + nastyaIncome);
  let antonShare = 0;
  let nastyaShare = 0;
  let effectivePercent = null;
  let warning = null;

  if (splitMode === "proportional") {
    if (totalIncome <= 0) {
      warning = "Total income is 0; proportional split cannot divide by zero.";
    } else {
      antonShare = round2(totalExpenses * (antonIncome / totalIncome));
      nastyaShare = round2(totalExpenses - antonShare);
    }
  } else if (splitMode === "percentage") {
    if (totalIncome <= 0) {
      warning = "Total income is 0; percentage split requires positive income.";
      effectivePercent = 0;
    } else {
      const autoPct = (totalExpenses / totalIncome) * 100;
      const pct = Number.isFinite(Number(percentage)) ? Number(percentage) : autoPct;
      effectivePercent = round4(pct);
      antonShare = round2(antonIncome * (pct / 100));
      nastyaShare = round2(nastyaIncome * (pct / 100));
    }
  } else if (splitMode === "min_offset") {
    if (antonIncome >= nastyaIncome) {
      antonShare = round2(antonIncome - nastyaIncome);
      nastyaShare = 0;
    } else {
      antonShare = 0;
      nastyaShare = round2(nastyaIncome - antonIncome);
    }
  }

  const combinedContribution = round2(antonShare + nastyaShare);
  const difference = round2(combinedContribution - totalExpenses);
  if (!warning && totalExpenses > totalIncome) {
    warning = "Total expenses exceed combined income.";
  }

  return {
    antonIncome: round2(antonIncome),
    nastyaIncome: round2(nastyaIncome),
    totalIncome,
    antonAdvances: round2(antonAdvances),
    nastyaAdvances: round2(nastyaAdvances),
    totalExpenses: round2(totalExpenses),
    splitMode,
    percentage: effectivePercent,
    antonShare,
    nastyaShare,
    combinedContribution,
    difference,
    antonFinalPay: round2(antonShare - antonAdvances),
    nastyaFinalPay: round2(nastyaShare - nastyaAdvances),
    warning,
  };
}

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function round4(n) {
  return Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;
}
