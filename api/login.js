import { USERS, createSessionCookie, verifyPin } from "./_auth.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const userId = typeof body.user === "string" ? body.user.trim().toLowerCase() : "";
    const pin = typeof body.pin === "string" ? body.pin.trim() : "";

    if (!USERS[userId]) {
      return res.status(400).json({ error: "Unknown user" });
    }
    if (!/^\d{4}$/.test(pin)) {
      return res.status(400).json({ error: "PIN must be 4 digits" });
    }
    if (!verifyPin(userId, pin)) {
      return res.status(401).json({ error: "Invalid PIN" });
    }

    res.setHeader("Set-Cookie", createSessionCookie(userId));
    return res.status(200).json({
      user: { id: USERS[userId].id, label: USERS[userId].label },
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ error: "Auth error" });
  }
}
