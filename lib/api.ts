import { openDb, type DB, type JobRow } from "./db";
import { loadSettings } from "./settings";

/* Open the hiring database read-only for API consumers. Never expose the path. */
export function openReadOnlyDb(): DB {
  const cfg = loadSettings();
  // HIRING_RADAR_DB lets tests (and operators) point the API at another database file.
  return openDb(process.env.HIRING_RADAR_DB ?? cfg.dbPath, { readonly: true });
}

export type Job = {
  id: number;
  source: string;
  postId: string;
  postUrl: string;
  author: string | null;
  title: string | null;
  company: string | null;
  category: string[];
  location: string | null;
  workMode: string | null;
  experience: string | null;
  salary: string | null;
  applicationUrl: string | null;
  postedAt: string;
  postedAtEstimated: boolean;
  relevanceScore: number;
  discoveredAt: string;
};

export function serializeJob(row: JobRow & { source_name: string }): Job {
  return {
    id: row.id ?? 0,
    source: row.source_name,
    postId: row.post_id,
    postUrl: row.post_url,
    author: row.author ?? null,
    title: row.title ?? null,
    company: row.company ?? null,
    category: row.category ? row.category.split(",").filter(Boolean) : [],
    location: row.location ?? null,
    workMode: row.work_mode ?? null,
    experience: row.experience ?? null,
    salary: row.salary ?? null,
    applicationUrl: row.application_url ?? null,
    postedAt: row.posted_at,
    postedAtEstimated: row.posted_at_estimated === 1,
    relevanceScore: row.relevance_score,
    discoveredAt: row.discovered_at,
  };
}

export const JOB_COLUMNS = `
  j.id, j.source_id, j.post_id, j.post_url, j.author, j.title, j.company, j.category,
  j.location, j.work_mode, j.experience, j.salary, j.application_url, j.posted_at,
  j.posted_at_estimated, j.relevance_score, j.discovered_at, s.source_name`;
