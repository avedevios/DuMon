#!/usr/bin/env node
/**
 * Full safe UI click scenario for DuMon using scripts/click.mjs.
 * Clicks through profiles, tabs, entry types, summary modes, and themes.
 * Skips state-mutating actions (Save Entry, Finalize, Rollback, Add, Export).
 *
 * Usage:
 *   node scripts/scenario.mjs
 *   node scripts/scenario.mjs --delay 600
 *   node scripts/scenario.mjs --step
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const clickScript = join(dir, "click.mjs");

const delayIdx = process.argv.indexOf("--delay");
const delayMs = delayIdx !== -1 ? Number(process.argv[delayIdx + 1]) || 400 : 400;
const stepMode = process.argv.includes("--step");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rl = stepMode ? createInterface({ input: process.stdin, output: process.stdout }) : null;

const steps = [
  // Profiles
  "Anton",
  "Switch",
  "Nastya",
  "Switch",
  "Anton",
  // Entry tab & types
  "Entry",
  "Expense",
  "Advance",
  "Income",
  // Summary tab & modes
  "Summary",
  "Fixed %",
  "Min Offset",
  "Proportional",
  // Docs tab
  "Docs",
  // Settings tab & themes
  "Settings",
  "Dark",
  "Light",
  "Auto",
  // Return to Entry
  "Entry",
];

console.log(`Running scenario (${steps.length} clicks, ${delayMs}ms delay)...`);
// Reset to profile picker if currently logged in
spawnSync(process.execPath, [clickScript, "Switch"], { stdio: "ignore" });
await sleep(200);
for (let i = 0; i < steps.length; i++) {
  const step = steps[i];
  const res = spawnSync(process.execPath, [clickScript, step], {
    stdio: "inherit",
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
  if (i < steps.length - 1) {
    if (stepMode) {
      await rl.question(`[${i + 1}/${steps.length}] Next: "${steps[i + 1]}" — press Enter...`);
    } else if (delayMs > 0) {
      await sleep(delayMs);
    }
  }
}
if (rl) rl.close();
