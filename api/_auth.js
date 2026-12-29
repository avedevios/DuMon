export const COOKIE_NAME = "dumon_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export const USERS = {
  anton: { id: "anton", label: "Anton" },
  nastya: { id: "nastya", label: "Nastya" },
};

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
  const cookies = parseCookies(req.headers?.cookie);
  const user = USERS[cookies[COOKIE_NAME]];
  if (!user) return null;
  return { id: user.id, label: user.label };
}

export function createSessionCookie(userId) {
  const secure = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(userId)}`,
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
