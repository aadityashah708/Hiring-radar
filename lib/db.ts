import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { jaccard } from "./engine";

export type DB = Database.Database;
const SCHEMA = `
CREATE TABLE IF NOT EXISTS sources (id INTEGER PRIMARY KEY, source_name TEXT UNIQUE NOT NULL, last_successful_fetch TEXT, last_error TEXT, status TEXT DEFAULT 'new', enabled INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY, source_id INTEGER NOT NULL REFERENCES sources(id), post_id TEXT NOT NULL, post_url TEXT NOT NULL, author TEXT, original_text TEXT NOT NULL,
  title TEXT, company TEXT, category TEXT, location TEXT, work_mode TEXT, experience TEXT, salary TEXT, application_url TEXT,
  posted_at TEXT NOT NULL, posted_at_estimated INTEGER DEFAULT 0, discovered_at TEXT NOT NULL, relevance_score INTEGER NOT NULL, expires_at TEXT NOT NULL,
  fingerprint TEXT NOT NULL, detection_json TEXT, UNIQUE(source_id, post_id), UNIQUE(post_url));
CREATE TABLE IF NOT EXISTS fetch_logs (id INTEGER PRIMARY KEY, source_id INTEGER NOT NULL, started_at TEXT, completed_at TEXT, posts_found INTEGER DEFAULT 0, posts_accepted INTEGER DEFAULT 0, posts_rejected INTEGER DEFAULT 0, errors TEXT);
CREATE INDEX IF NOT EXISTS idx_jobs_posted ON jobs(posted_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_category ON jobs(category);
CREATE INDEX IF NOT EXISTS idx_jobs_expires ON jobs(expires_at);
CREATE INDEX IF NOT EXISTS idx_jobs_fp ON jobs(fingerprint);
CREATE INDEX IF NOT EXISTS idx_jobs_author ON jobs(author);`;

export interface DbOptions { readonly?: boolean }
export function openDb(file = "./data/hiring-engine.db", opts: DbOptions = {}): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file, opts.readonly ? { readonly: true } : {});
  if (!opts.readonly) { db.pragma("journal_mode = WAL"); db.pragma("foreign_keys = ON"); db.exec(SCHEMA); }
  else { db.pragma("foreign_keys = ON"); }
  return db;
}

export function normalizeUrl(u: string): string {
  try {
    const url = new URL(u.trim());
    let h = url.hostname.toLowerCase().replace(/^(www|mobile)\./, ""); if (h === "twitter.com") h = "x.com";
    const keep = [...url.searchParams].filter(([k]) => !/^(utm_|s$|t$|ref_src)/.test(k)).sort().map(([k, v]) => `${k}=${v}`).join("&");
    return `https://${h}${url.pathname.replace(/\/+$/, "")}${keep ? "?" + keep : ""}`;
  } catch { return u.trim().toLowerCase(); }
}

export const ensureSource = (db: DB, name: string) => {
  db.prepare("INSERT OR IGNORE INTO sources (source_name) VALUES (?)").run(name);
  return db.prepare("SELECT * FROM sources WHERE source_name = ?").get(name) as { id: number; enabled: number; last_successful_fetch: string | null };
};

export interface JobRow { id?: number; source_id: number; post_id: string; post_url: string; author: string; original_text: string; title: string | null; company: string | null; category: string | null; location: string | null; work_mode: string | null; experience: string | null; salary: string | null; application_url: string | null; posted_at: string; posted_at_estimated: number; discovered_at: string; relevance_score: number; expires_at: string; fingerprint: string; detection_json: string }

export function insertJob(db: DB, j: JobRow) {
  db.prepare(`INSERT INTO jobs (source_id,post_id,post_url,author,original_text,title,company,category,location,work_mode,experience,salary,application_url,posted_at,posted_at_estimated,discovered_at,relevance_score,expires_at,fingerprint,detection_json)
  VALUES (@source_id,@post_id,@post_url,@author,@original_text,@title,@company,@category,@location,@work_mode,@experience,@salary,@application_url,@posted_at,@posted_at_estimated,@discovered_at,@relevance_score,@expires_at,@fingerprint,@detection_json)`).run(j);
}

export function findDuplicate(db: DB, j: JobRow, now = Date.now()): string | null {
  if (db.prepare("SELECT 1 FROM jobs WHERE source_id=? AND post_id=?").get(j.source_id, j.post_id)) return "post_id";
  if (db.prepare("SELECT 1 FROM jobs WHERE post_url=?").get(j.post_url)) return "url";
  if (db.prepare("SELECT 1 FROM jobs WHERE fingerprint=?").get(j.fingerprint)) return "fingerprint";
  const rows = db.prepare("SELECT title, original_text FROM jobs WHERE author=? AND expires_at>?").all(j.author, new Date(now).toISOString()) as { title: string | null; original_text: string }[];
  for (const r of rows) {
    const differentRole = r.title && j.title && r.title.toLowerCase() !== j.title.toLowerCase(); // keep separate vacancies
    if (!differentRole && jaccard(r.original_text, j.original_text) >= 0.85) return "similar";
  }
  return null;
}

export const cleanupExpired = (db: DB, now = Date.now()) => db.prepare("DELETE FROM jobs WHERE expires_at <= ?").run(new Date(now).toISOString()).changes;
