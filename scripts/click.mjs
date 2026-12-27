#!/usr/bin/env node
/**
 * @module click
 * Fast local CDP clicker for an active Chrome tab via DevToolsActivePort.
 * Keeps a background Unix-socket bridge alive so Chrome asks permission only once.
 *
 * Usage:
 *   node scripts/click.mjs Anton
 *   node scripts/click.mjs Switch Anton
 *   node scripts/click.mjs --selector "button.primary"
 *   node scripts/click.mjs --url localhost:3000 Anton
 *   node scripts/click.mjs --stop
 */
import { spawn } from "node:child_process";
import { chmodSync, existsSync, readFileSync, unlinkSync } from "node:fs";
import net from "node:net";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const uid = userInfo().uid;
const SOCK_PATH = `/tmp/dumon-cdp-${uid}.sock`;
const PORT_FILES = [
  process.env.CHROME_DEVTOOLS_PORT_FILE,
  join(homedir(), "Library/Application Support/Google/Chrome/DevToolsActivePort"),
  join(homedir(), ".config/google-chrome/DevToolsActivePort"),
].filter(Boolean);

function readWsEndpoint() {
  for (const file of PORT_FILES) {
    if (!existsSync(file)) continue;
    const lines = readFileSync(file, "utf8").trim().split(/\r?\n/);
    const port = Number(lines[0]);
    const path = lines[1]?.trim();
    if (Number.isInteger(port) && port > 0 && port < 65536 && path?.startsWith("/")) {
      return `ws://127.0.0.1:${port}${path}`;
    }
  }
  throw new Error(
    "DevToolsActivePort not found. Enable remote debugging at chrome://inspect/#remote-debugging"
  );
}

// --- Background CDP Bridge Daemon ---
async function runDaemon() {
  const wsUrl = readWsEndpoint();
  if (existsSync(SOCK_PATH)) {
    try {
      unlinkSync(SOCK_PATH);
    } catch {}
  }

  let nextId = 1;
  const pending = new Map();
  let cachedTargetId = null;
  let cachedSessionId = null;

  const ws = new WebSocket(wsUrl);

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out waiting for Chrome remote debugging approval (30s)")), 30000);
    ws.addEventListener("open", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
    ws.addEventListener("error", (err) => {
      clearTimeout(timer);
      reject(err?.error || new Error("WebSocket connection failed"));
    }, { once: true });
  });

  ws.addEventListener("message", (event) => {
    let msg;
    try {
      msg = JSON.parse(typeof event.data === "string" ? event.data : event.data.toString());
    } catch {
      return;
    }
    if (msg.method === "Target.detachedFromTarget" && msg.params?.sessionId === cachedSessionId) {
      cachedSessionId = null;
      cachedTargetId = null;
      return;
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || "CDP error"));
      else resolve(msg.result);
    }
  });

  ws.addEventListener("close", () => shutdown(0));

  function cdpSend(method, params = {}, sessionId = undefined) {
    return new Promise((resolve, reject) => {
      if (ws.readyState !== WebSocket.OPEN) {
        return reject(new Error("CDP WebSocket closed"));
      }
      const id = nextId++;
      const payload = sessionId ? { id, sessionId, method, params } : { id, method, params };
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify(payload));
    });
  }

  async function getSession(urlFilter) {
    const { targetInfos } = await cdpSend("Target.getTargets");
    const page = targetInfos.find(
      (t) => t.type === "page" && t.url.includes(urlFilter)
    );
    if (!page) {
      throw new Error(`No open Chrome tab matching "${urlFilter}"`);
    }
    if (cachedSessionId && cachedTargetId === page.targetId) {
      return cachedSessionId;
    }
    const { sessionId } = await cdpSend("Target.attachToTarget", {
      targetId: page.targetId,
      flatten: true,
    });
    cachedTargetId = page.targetId;
    cachedSessionId = sessionId;
    return sessionId;
  }

  async function clickItem(sessionId, mode, target) {
    const expression = `
      (async () => {
        const mode = ${JSON.stringify(mode)};
        const raw = ${JSON.stringify(target)};
        const q = raw.trim().toLowerCase();
        const deadline = performance.now() + 2000;
        const isVisible = (el) => !!(el && (el.offsetParent !== null || el.getClientRects().length > 0));

        let lastText = null;
        while (performance.now() < deadline) {
          let match = null;
          if (mode === "selector") {
            const el = document.querySelector(raw);
            if (isVisible(el)) match = el;
          } else {
            const nodes = [...document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"], summary, label')].filter(isVisible);
            match =
              nodes.find((el) => (el.innerText || el.textContent || el.value || "").trim().toLowerCase() === q) ||
              nodes.find((el) => (el.innerText || el.textContent || el.value || "").trim().toLowerCase().includes(q));
          }
          if (match) {
            const label = (match.innerText || match.textContent || match.value || raw).trim().replace(/\\s+/g, " ").slice(0, 60);
            match.click();
            return { ok: true, label, tag: match.tagName.toLowerCase() };
          }
          await new Promise((r) => setTimeout(r, 25));
        }
        return { ok: false, error: \`Element not found: "\${raw}"\` };
      })()
    `;
    const evalRes = await cdpSend(
      "Runtime.evaluate",
      { expression, awaitPromise: true, returnByValue: true },
      sessionId
    );
    if (evalRes.exceptionDetails) {
      throw new Error(evalRes.exceptionDetails.text || "Script evaluation failed");
    }
    return evalRes.result?.value || { ok: false, error: "Empty evaluation response" };
  }

  let idleTimer = null;
  function bumpIdle() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => shutdown(0), 30 * 60 * 1000);
  }
  bumpIdle();

  const server = net.createServer((conn) => {
    bumpIdle();
    let buf = "";
    conn.setEncoding("utf8");
    conn.on("data", async (chunk) => {
      buf += chunk;
      const nl = buf.indexOf("\n");
      if (nl === -1) return;
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);

      let req;
      try {
        req = JSON.parse(line);
      } catch {
        conn.end(JSON.stringify({ ok: false, error: "Invalid JSON" }) + "\n");
        return;
      }

      if (req.action === "ping") {
        conn.end(JSON.stringify({ ok: true }) + "\n");
        return;
      }
      if (req.action === "stop") {
        conn.end(JSON.stringify({ ok: true, stopped: true }) + "\n", () => shutdown(0));
        return;
      }

      try {
        const sessionId = await getSession(req.urlFilter || "localhost:3000");
        const results = [];
        for (const step of req.steps || []) {
          const t0 = performance.now();
          const r = await clickItem(sessionId, step.mode, step.target);
          r.ms = Number((performance.now() - t0).toFixed(2));
          results.push(r);
          if (!r.ok) break;
        }
        conn.end(JSON.stringify({ ok: results.every((r) => r.ok), results }) + "\n");
      } catch (err) {
        cachedSessionId = null;
        conn.end(JSON.stringify({ ok: false, error: err.message }) + "\n");
      }
    });
  });

  function shutdown(code = 0) {
    try {
      server.close();
    } catch {}
    try {
      if (existsSync(SOCK_PATH)) unlinkSync(SOCK_PATH);
    } catch {}
    try {
      ws.close();
    } catch {}
    process.exit(code);
  }

  process.on("SIGINT", () => shutdown(0));
  process.on("SIGTERM", () => shutdown(0));

  server.listen(SOCK_PATH, () => {
    try {
      chmodSync(SOCK_PATH, 0o600);
    } catch {}
  });
}

// --- CLI Client ---
function sendRequest(payload) {
  return new Promise((resolve, reject) => {
    const client = net.createConnection(SOCK_PATH);
    let out = "";
    client.setEncoding("utf8");
    client.on("connect", () => client.write(JSON.stringify(payload) + "\n"));
    client.on("data", (chunk) => {
      out += chunk;
    });
    client.on("end", () => {
      try {
        resolve(JSON.parse(out.trim()));
      } catch (err) {
        reject(new Error(`Invalid daemon response: ${out}`));
      }
    });
    client.on("error", reject);
  });
}

async function ensureDaemon() {
  if (existsSync(SOCK_PATH)) {
    try {
      const pong = await sendRequest({ action: "ping" });
      if (pong?.ok) return;
    } catch {}
  }

  const selfPath = fileURLToPath(import.meta.url);
  const child = spawn(process.execPath, [selfPath, "--daemon"], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();

  const deadline = Date.now() + 32000;
  let notified = false;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 80));
    if (!notified && Date.now() + 30500 < deadline) {
      // silent fast path
    }
    if (Date.now() - (deadline - 32000) > 1500 && !notified) {
      notified = true;
      console.error("Waiting for one-time 'Allow' on Chrome remote debugging prompt...");
    }
    if (existsSync(SOCK_PATH)) {
      try {
        const pong = await sendRequest({ action: "ping" });
        if (pong?.ok) return;
      } catch {}
    }
  }
  throw new Error("Failed to start CDP bridge daemon");
}

function parseArgs(argv) {
  let urlFilter = "localhost:3000";
  let mode = "text";
  const steps = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--daemon") return { daemon: true };
    if (arg === "--stop") return { stop: true };
    if (arg === "--help" || arg === "-h") return { help: true };
    if (arg === "--url") {
      const val = argv[++i];
      if (!val || val.length > 200) throw new Error("Invalid --url value");
      urlFilter = val;
      continue;
    }
    if (arg === "--selector" || arg === "-s") {
      const val = argv[++i];
      if (!val || val.length > 200) throw new Error("Invalid --selector value");
      steps.push({ mode: "selector", target: val });
      continue;
    }
    if (!arg || arg.length > 200) throw new Error("Invalid click target");
    steps.push({ mode, target: arg });
  }
  return { urlFilter, steps };
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.daemon) {
    await runDaemon();
    return;
  }
  if (parsed.help || (!parsed.stop && parsed.steps.length === 0)) {
    console.log(
      "Usage:\n  npm run click -- Anton\n  npm run click -- Switch Anton\n  npm run click -- --selector \"button\" \n  npm run click -- --url localhost:3000 Anton\n  npm run click -- --stop"
    );
    process.exit(parsed.help ? 0 : 1);
  }
  if (parsed.stop) {
    if (!existsSync(SOCK_PATH)) {
      console.log("CDP bridge is not running.");
      return;
    }
    await sendRequest({ action: "stop" });
    console.log("CDP bridge stopped.");
    return;
  }

  const tStart = performance.now();
  await ensureDaemon();
  const res = await sendRequest({
    action: "click",
    urlFilter: parsed.urlFilter,
    steps: parsed.steps,
  });
  const totalMs = (performance.now() - tStart).toFixed(2);

  if (!res.ok) {
    const errMsg = res.error || res.results?.find((r) => !r.ok)?.error || "Click failed";
    console.error(`[${totalMs} ms] ERROR: ${errMsg}`);
    process.exit(1);
  }
  for (const r of res.results) {
    console.log(`[cdp ${r.ms} ms] clicked <${r.tag}> "${r.label}"`);
  }
  console.log(`Total CLI time: ${totalMs} ms`);
}

main().catch((err) => {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
});
