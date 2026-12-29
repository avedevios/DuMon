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

const MOCK_TRANSACTIONS = [
  {
    id: "mock-tx-1",
    type: "income",
    user: "anton",
    createdBy: "anton",
    date: "2026-12-01",
    amount: 4000,
    category: "Salary",
    description: "Mock salary (Anton)",
    used: false,
    documentId: null,
    createdAt: "2026-12-01T10:00:00.000Z",
  },
  {
    id: "mock-tx-2",
    type: "income",
    user: "nastya",
    createdBy: "nastya",
    date: "2026-12-02",
    amount: 3000,
    category: "Salary",
    description: "Mock salary (Nastya)",
    used: false,
    documentId: null,
    createdAt: "2026-12-02T10:00:00.000Z",
  },
  {
    id: "mock-tx-3",
    type: "expense",
    user: "anton",
    createdBy: "anton",
    date: "2026-12-05",
    amount: 1400,
    category: "Credit Card",
    description: "Mock groceries & utilities",
    used: false,
    documentId: null,
    createdAt: "2026-12-05T12:00:00.000Z",
  },
  {
    id: "mock-tx-4",
    type: "advance",
    user: "nastya",
    createdBy: "nastya",
    date: "2026-12-10",
    amount: 200,
    category: "Other",
    description: "Mock advance",
    used: false,
    documentId: null,
    createdAt: "2026-12-10T15:00:00.000Z",
  },
];

const MOCK_DOCUMENTS = [
  {
    id: "mock-doc-1",
    date: "2026-11-30",
    antonIncome: 3800,
    nastyaIncome: 2900,
    antonAdvances: 0,
    nastyaAdvances: 150,
    totalExpenses: 1200,
    splitMode: "proportional",
    percentage: null,
    antonShare: 680.6,
    nastyaShare: 519.4,
    antonFinalPay: 680.6,
    nastyaFinalPay: 369.4,
    incomeByCategory: { Salary: 6700 },
    expenseByCategory: { "Credit Card": 1200 },
    transactionIds: [],
  },
];

function getMockRedis() {
  if (!globalThis.__dumonMockKv) {
    globalThis.__dumonMockKv = new Map([
      [KEYS.categories, JSON.stringify(DEFAULT_CATEGORIES)],
      [KEYS.transactions, JSON.stringify(MOCK_TRANSACTIONS)],
      [KEYS.documents, JSON.stringify(MOCK_DOCUMENTS)],
    ]);
  }
  const store = globalThis.__dumonMockKv;
  return {
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async set(key, value) {
      store.set(key, value);
      return "OK";
    },
  };
}

export function getRedis() {
  if (process.env.MOCK_KV === "1") {
    return getMockRedis();
  }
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
