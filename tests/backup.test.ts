import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDb, ensureSource, insertJob, type JobRow } from "../lib/db";
import { fingerprint } from "../lib/engine";
import { backupDb, restoreDb } from "../lib/backup";

function makeJobRow(overrides: Partial<JobRow> = {}): JobRow {
  const row: JobRow = {
    id: 0,
    source_id: 1,
    post_id: `post-${Math.random().toString(36).slice(2)}`,
    post_url: `https://example.com/${Math.random().toString(36).slice(2)}`,
    author: "ada",
    original_text: "Acme is hiring a Senior Python Engineer. Remote.",
    title: "Senior Python Engineer",
    company: "Acme",
    category: "Backend",
    location: null,
    work_mode: "remote",
    experience: "senior",
    salary: null,
    application_url: "https://example.com/apply",
    posted_at: "2026-12-09T10:00:00Z",
    posted_at_estimated: 0,
    discovered_at: "2026-12-09T11:00:00Z",
    relevance_score: 80,
    expires_at: "2027-12-09T10:00:00Z",
    fingerprint: fingerprint("seed-text"),
    detection_json: "{}",
  };
  return { ...row, ...overrides };
}

function countJobs(dbFile: string): number {
  const db = openDb(dbFile, { readonly: true });
  try { return (db.prepare("SELECT COUNT(*) AS c FROM jobs").get() as { c: number }).c; }
  finally { db.close(); }
}

describe("backup/restore", () => {
  it("backupDb writes a consistent, readable snapshot", async () => {
    const src = path.join(os.tmpdir(), `hr-backup-src-${Date.now()}.db`);
    const destDir = os.tmpdir();
    const db = openDb(src);
    ensureSource(db, "hackernews");
    insertJob(db, makeJobRow({ post_id: "b1", post_url: "https://example.com/b1" }));
    db.close();

    const dest = await backupDb(src, destDir);
    expect(dest).toMatch(/hiring-engine-.*\.db$/);
    expect(fs.existsSync(dest)).toBe(true);

    expect(countJobs(dest)).toBe(1);
    try { fs.unlinkSync(dest); } catch {}
    try { fs.unlinkSync(src); } catch {}
    try { fs.unlinkSync(src + "-wal"); } catch {}
    try { fs.unlinkSync(src + "-shm"); } catch {}
  });

  it("restoreDb overwrites the target with the backup contents", async () => {
    const src = path.join(os.tmpdir(), `hr-restore-src-${Date.now()}.db`);
    const target = path.join(os.tmpdir(), `hr-restore-target-${Date.now()}.db`);
    const db = openDb(src);
    ensureSource(db, "hackernews");
    insertJob(db, makeJobRow({ post_id: "r1", post_url: "https://example.com/r1", title: "Backup Job" }));
    db.close();

    const backupFile = await backupDb(src, os.tmpdir());

    const targetDb = openDb(target);
    ensureSource(targetDb, "hackernews");
    insertJob(targetDb, makeJobRow({ post_id: "junk", post_url: "https://example.com/junk", title: "Junk" }));
    targetDb.close();

    await restoreDb(backupFile, target);
    expect(countJobs(target)).toBe(1);

    try { fs.unlinkSync(src); } catch {}
    try { fs.unlinkSync(target); } catch {}
    try { fs.unlinkSync(backupFile); } catch {}
    try { fs.unlinkSync(src + "-wal"); } catch {}
    try { fs.unlinkSync(target + "-wal"); } catch {}
  });

  it("restoreDb throws when the backup file does not exist", async () => {
    await expect(restoreDb(path.join(os.tmpdir(), "does-not-exist.db"))).rejects.toThrow();
  });
});
