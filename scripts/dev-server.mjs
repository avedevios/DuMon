import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const ROOT = process.cwd();
const PID_FILE = path.join(ROOT, ".dev-server.pid");
const LOG_FILE = path.join(ROOT, "dev-server.log");
const PORT = Number(process.env.PORT || 3000);
const MOCK_KV = process.env.MOCK_KV ?? "1";

function readPid() {
  if (!fs.existsSync(PID_FILE)) return null;
  const pid = Number(fs.readFileSync(PID_FILE, "utf8").trim());
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

function isAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function removePidFile() {
  if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function probeServer() {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${PORT}/`, (res) => {
      res.resume();
      resolve(true);
    });
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

function tailLog(lines = 50) {
  if (!fs.existsSync(LOG_FILE)) return "";
  const content = fs.readFileSync(LOG_FILE, "utf8").trimEnd();
  if (!content) return "";
  return content.split("\n").slice(-lines).join("\n");
}

function killPid(pid, signal) {
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      // Process already exited
    }
  }
}

async function start() {
  const existing = readPid();
  if (existing && isAlive(existing)) {
    console.log(`Already running at http://localhost:${PORT} (PID ${existing})`);
    return;
  }
  removePidFile();

  const logFd = fs.openSync(LOG_FILE, "w");
  let child;
  try {
    child = spawn("vercel", ["dev", "--yes", "--listen", String(PORT)], {
      cwd: ROOT,
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: { ...process.env, MOCK_KV },
    });
  } catch (err) {
    fs.closeSync(logFd);
    console.error(`Failed to spawn vercel dev: ${err.message}`);
    process.exit(1);
  }

  let spawnError = null;
  child.on("error", (err) => {
    spawnError = err;
  });

  if (!child.pid) {
    fs.closeSync(logFd);
    console.error("Failed to start vercel dev (no PID returned)");
    process.exit(1);
  }

  fs.writeFileSync(PID_FILE, `${child.pid}\n`, "utf8");
  child.unref();
  fs.closeSync(logFd);

  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (spawnError) {
      removePidFile();
      console.error(`Failed to start vercel dev: ${spawnError.message}`);
      process.exit(1);
    }
    if (!isAlive(child.pid)) {
      removePidFile();
      console.error("Dev server exited before becoming ready. Recent logs:");
      const log = tailLog(30);
      if (log) console.error(log);
      process.exit(1);
    }
    if (await probeServer()) {
      console.log(`DuMon dev server running at http://localhost:${PORT} (PID ${child.pid}, MOCK_KV=${MOCK_KV})`);
      return;
    }
    await sleep(300);
  }

  console.error(`Timed out waiting for http://localhost:${PORT}/. Check logs with: npm run dev:logs`);
  process.exit(1);
}

async function stop() {
  const pid = readPid();
  if (!pid || !isAlive(pid)) {
    removePidFile();
    console.log("Not running");
    return;
  }

  killPid(pid, "SIGTERM");
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline && isAlive(pid)) {
    await sleep(150);
  }
  if (isAlive(pid)) {
    killPid(pid, "SIGKILL");
    await sleep(150);
  }
  removePidFile();
  console.log(`Stopped (PID ${pid})`);
}

function status() {
  const pid = readPid();
  if (pid && isAlive(pid)) {
    console.log(`Running at http://localhost:${PORT} (PID ${pid})`);
  } else {
    removePidFile();
    console.log("Stopped");
  }
}

function logs() {
  const output = tailLog(50);
  if (!output) {
    console.log("No logs yet");
    return;
  }
  console.log(output);
}

const cmd = process.argv[2] || "start";
if (cmd === "start") {
  await start();
} else if (cmd === "stop") {
  await stop();
} else if (cmd === "restart") {
  await stop();
  await start();
} else if (cmd === "status") {
  status();
} else if (cmd === "logs") {
  logs();
} else {
  console.error(`Unknown command: ${cmd}. Use start | stop | restart | status | logs`);
  process.exit(1);
}
