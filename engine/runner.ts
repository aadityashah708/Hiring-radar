import { cleanupExpired, ensureSource, type DB } from "../lib/db";
import { processPost } from "../lib/pipeline";
import { SourceUnavailable } from "../lib/types";
import type { Settings } from "../lib/settings";
import type { SourceAdapter } from "./adapters";

export const log = (level: string, msg: string, data: object = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), level, msg, ...data }));

export async function withRetry<T>(fn: () => Promise<T>, tries: number, delayMs: number): Promise<T> {
  let err: unknown;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { err = e; if (e instanceof SourceUnavailable) break; if (i < tries - 1) await new Promise((r) => setTimeout(r, delayMs * 2 ** i)); }
  }
  throw err;
}

export function guarded<T>(fn: () => Promise<T>) { let running = false; return async () => { if (running) return null; running = true; try { return await fn(); } finally { running = false; } }; }

export async function runCycle(db: DB, adapters: SourceAdapter[], cfg: Settings, lastRun = new Map<string, number>(), now = Date.now()) {
  for (const a of adapters) {
    const src = ensureSource(db, a.name);
    if (!src.enabled || Date.now() - (lastRun.get(a.name) ?? 0) < a.minIntervalMs) continue;
    lastRun.set(a.name, Date.now());
    const logId = db.prepare("INSERT INTO fetch_logs (source_id, started_at) VALUES (?, ?)").run(src.id, new Date().toISOString()).lastInsertRowid;
    let found = 0, acc = 0, rej = 0; const errors: string[] = [];
    try {
      const posts = await withRetry(() => a.fetch(cfg.maxResultsPerFetch), cfg.retries, cfg.retryDelayMs);
      found = posts.length;
      for (const p of posts) {
        try { processPost(db, src.id, p, cfg, now).status === "accepted" ? acc++ : rej++; } catch (e) { errors.push(`${p.postId}: ${(e as Error).message}`); }
      }
      db.prepare("UPDATE sources SET last_successful_fetch=?, last_error=NULL, status='ok' WHERE id=?").run(new Date().toISOString(), src.id);
    } catch (e) {
      const msg = (e as Error).message; errors.push(msg);
      db.prepare("UPDATE sources SET last_error=?, status=? WHERE id=?").run(msg, e instanceof SourceUnavailable ? "unavailable" : "error", src.id);
      log("error", "source failed", { source: a.name, error: msg });
    }
    db.prepare("UPDATE fetch_logs SET completed_at=?, posts_found=?, posts_accepted=?, posts_rejected=?, errors=? WHERE id=?")
      .run(new Date().toISOString(), found, acc, rej, errors.length ? errors.join("\n") : null, logId);
    log("info", "fetch complete", { source: a.name, found, accepted: acc, rejected: rej, errors: errors.length });
  }
  const removed = cleanupExpired(db); if (removed) log("info", "expired removed", { removed });
}
