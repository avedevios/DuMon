import crypto from "node:crypto";

export const COOKIE_NAME = "dumon_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export const USERS = {
  anton: { id: "anton", label: "Anton", pinEnv: "PIN_ANTON" },
  nastya: { id: "nastya", label: "Nastya", pinEnv: "PIN_NASTYA" },
};

function getSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("Missing SESSION_SECRET environment variable");
  }
  return secret;
}

function sign(payload, secret) {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyPin(userId, pin) {
  const user = USERS[userId];
  if (!user) return false;
  const expected = process.env[user.pinEnv];
  if (!expected) return false;
  return safeEqual(pin, expected);
}

export function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

export function getSessionUser(req) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) return null;
  const cookies = parseCookies(req.headers?.cookie);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;

  const dotIdx = token.indexOf(".");
  if (dotIdx === -1) return null;
  const payload = token.slice(0, dotIdx);
  const signature = token.slice(dotIdx + 1);
  if (!safeEqual(signature, sign(payload, secret))) return null;

  const user = USERS[payload];
  if (!user) return null;
  return { id: user.id, label: user.label };
}

export function createSessionCookie(userId) {
  const secret = getSecret();
  const token = `${userId}.${sign(userId, secret)}`;
  const secure = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${MAX_AGE_SECONDS}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie() {
  const secure = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}
