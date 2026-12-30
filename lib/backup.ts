import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

/* Online backup: a consistent snapshot of the live (possibly WAL) database.
   Opened read-write because better-sqlite3's backup() runs asynchronously and
   needs the source handle to stay open until it completes. */
export async function backupDb(sourceFile = "./data/hiring-engine.db", destDir = "./data/backups"): Promise<string> {
  fs.mkdirSync(destDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:\.]/g, "-");
  const dest = path.join(destDir, `hiring-engine-${stamp}.db`);
  const db = new Database(sourceFile);
  try { await db.backup(dest); } finally { db.close(); }
  return dest;
}

/* Restore a backup file over the target database. The worker must not be
   running against the target while restoring (single-instance lock). */
export async function restoreDb(backupFile: string, targetFile = "./data/hiring-engine.db"): Promise<void> {
  if (!fs.existsSync(backupFile)) throw new Error(`backup file not found: ${backupFile}`);
  const src = new Database(backupFile);
  try { await src.backup(targetFile); } finally { src.close(); }
}
