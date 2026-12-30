import cron from "node-cron";
import fs from "node:fs";
import path from "node:path";
import { openDb } from "../lib/db";
import { loadSettings } from "../lib/settings";
import { HackerNewsHiringAdapter, XPublicSearchAdapter, type SourceAdapter } from "./adapters";
import { guarded, log, runCycle } from "./runner";

export function acquireLock(file: string): boolean {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try { fs.writeFileSync(file, String(process.pid), { flag: "wx" }); return true; } catch {
    const pid = Number(fs.readFileSync(file, "utf8"));
    try { process.kill(pid, 0); return false; } catch (e) { if ((e as NodeJS.ErrnoException).code === "EPERM") return false; }
    fs.writeFileSync(file, String(process.pid)); return true;
  }
}
export const releaseLock = (file: string) => { try { if (Number(fs.readFileSync(file, "utf8")) === process.pid) fs.unlinkSync(file); } catch {} };

const BANNER = `
+------------------------------------------------------------------------------+
| Tech & AI Hiring Radar — local-first job discovery engine                    |
| Rule-based detection · no LLM APIs · no cloud database · no telemetry        |
| Next.js:        http://localhost:3000                                        |
| Worker lock:    data/worker.lock (single instance enforced)                  |
+------------------------------------------------------------------------------+
`;

if (process.argv[1]?.endsWith("worker.ts")) {
  const cfg = loadSettings(); const lock = "./data/worker.lock";
  if (!cfg.workerEnabled) { log("info", "worker disabled in config/settings.json"); process.exit(0); }
  if (!acquireLock(lock)) { log("error", "another worker instance is running"); process.exit(1); }
  const all: SourceAdapter[] = [new XPublicSearchAdapter(), new HackerNewsHiringAdapter()];
  const adapters = all.filter((a) => cfg.enabledSources.includes(a.name));
  const db = openDb(cfg.dbPath); const last = new Map<string, number>();
  const tick = guarded(() => runCycle(db, adapters, cfg, last));
  const n = cfg.fetchIntervalMinutes;
  const expr = n < 60 ? `*/${n} * * * *` : `0 */${Math.floor(n / 60)} * * *`;
  const lastOk = db.prepare("SELECT MAX(last_successful_fetch) m FROM sources").get() as { m: string | null };
  console.log(BANNER);
  log("info", "worker started", { sources: adapters.map((a) => a.name), intervalMinutes: n, lastSuccessfulFetch: lastOk.m });
  cron.schedule(expr, () => { tick().catch((e) => log("error", "cycle crashed", { error: String(e) })); });
  tick();
  const stop = () => { releaseLock(lock); db.close(); process.exit(0); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
}
