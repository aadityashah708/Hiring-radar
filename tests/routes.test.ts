import { afterAll, describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDb, ensureSource, insertJob, type DB, type JobRow } from "../lib/db";
import { fingerprint } from "../lib/engine";
import { GET as jobsList } from "../app/api/jobs/route";
import { GET as jobsGet } from "../app/api/jobs/[id]/route";
import { GET as categories } from "../app/api/categories/route";
import { GET as health } from "../app/api/health/route";
import { GET as stats } from "../app/api/stats/route";

// Use a throwaway database file so tests never touch ./data/hiring-engine.db.
// Route handlers read HIRING_RADAR_DB per request, so it must be set before any handler runs.
const TMP_DB = path.join(os.tmpdir(), `hr-routes-${Date.now()}.db`);
process.env.HIRING_RADAR_DB = TMP_DB;

const db: DB = openDb(TMP_DB);
const src = ensureSource(db, "hackernews");
db.prepare("UPDATE sources SET status='ok', last_successful_fetch=? WHERE id=?").run(new Date().toISOString(), src.id);

function seedJob(overrides: Partial<JobRow> = {}): JobRow {
  const row: JobRow = {
    id: 0,
    source_id: src.id,
    post_id: `post-${overrides.post_id ?? Math.random().toString(36).slice(2)}`,
    post_url: `https://example.com/${overrides.post_id ?? Math.random().toString(36).slice(2)}`,
    author: "ada",
    original_text: "We are hiring a Senior Python Engineer. Remote. https://example.com/apply",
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
  insertJob(db, { ...row, ...overrides });
  return { ...row, ...overrides };
}

seedJob({ post_id: "j1", post_url: "https://example.com/j1", original_text: "Acme is hiring a Senior Python Engineer. Remote.", title: "Senior Python Engineer", work_mode: "remote", experience: "senior", category: "Backend" });
seedJob({ post_id: "j2", post_url: "https://example.com/j2", original_text: "We're hiring a React frontend developer! Remote, https://example.com/apply/2", title: "React Frontend Developer", work_mode: "remote", experience: "junior", category: "Frontend" });
seedJob({ post_id: "j3", post_url: "https://example.com/j3", original_text: "Hiring DevOps engineer, AWS, onsite in Berlin", title: "DevOps Engineer", work_mode: "onsite", experience: "mid", category: "DevOps", application_url: null });

const baseReq = (url: string) => new Request(`http://localhost${url}`);

describe("API routes", () => {
  it("GET /api/health reports operational status without internals", async () => {
    const res = await health(baseReq("/api/health"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.status).toBe("operational");
    expect(body.wal).toBe(true);
    expect(body.jobs).toBe(3);
    expect(body.mode).toBe("readonly");
    expect(body.sources).toContainEqual(expect.objectContaining({ name: "hackernews", status: "ok" }));
    expect(body).not.toHaveProperty("dbPath");
    expect(JSON.stringify(body)).not.toMatch(/hiring-engine.db/);
  });

  it("GET /api/jobs paginates newest first", async () => {
    const res = await jobsList(baseReq("/api/jobs?limit=1"));
    const body = await res.json();
    expect(body.total).toBe(3);
    expect(body.limit).toBe(1);
    expect(body.totalPages).toBe(3);
    expect(body.jobs).toHaveLength(1);
    expect(body.jobs[0].postedAt).toBe("2026-12-09T10:00:00Z");
  });

  it("GET /api/jobs supports search, category, workMode and experience filters", async () => {
    const python = await jobsList(baseReq("/api/jobs?search=Python"));
    expect((await python.json()).total).toBe(1);
    const backend = await jobsList(baseReq("/api/jobs?category=Backend"));
    expect((await backend.json()).total).toBe(1);
    const remote = await jobsList(baseReq("/api/jobs?workMode=remote"));
    expect((await remote.json()).total).toBe(2);
    const junior = await jobsList(baseReq("/api/jobs?experience=junior"));
    expect((await junior.json()).total).toBe(1);
    const combined = await jobsList(baseReq("/api/jobs?search=hiring&workMode=onsite"));
    expect((await combined.json()).total).toBe(1);
  });

  it("GET /api/jobs normalizes category commas and never exposes internals", async () => {
    const res = await jobsList(baseReq("/api/jobs"));
    const body = await res.json();
    const job = body.jobs[0];
    expect(job.title).toBe("Senior Python Engineer");
    expect(job.category).toEqual(["Backend"]);
    expect(job.applicationUrl).toBe("https://example.com/apply");
    expect(job).not.toHaveProperty("original_text");
    expect(job).not.toHaveProperty("detection_json");
    expect(job).not.toHaveProperty("fingerprint");
    expect(JSON.stringify(body)).not.toMatch(/source_id|posted_at_estimated/);
  });

  it("GET /api/jobs/:id returns the job or 404", async () => {
    const res = await jobsGet(baseReq("/api/jobs/1"), { params: Promise.resolve({ id: "1" }) } as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.job.id).toBe(1);
    expect(body.job.postUrl).toBe("https://example.com/j1");

    const missing = await jobsGet(baseReq("/api/jobs/nope"), { params: Promise.resolve({ id: "nope" }) } as any);
    expect(missing.status).toBe(400);

    const absent = await jobsGet(baseReq("/api/jobs/999999"), { params: Promise.resolve({ id: "999999" }) } as any);
    expect(absent.status).toBe(404);
  });

  it("GET /api/categories returns known categories with counts", async () => {
    const res = await categories(baseReq("/api/categories"));
    const body = await res.json();
    const names = body.categories.map((c: { name: string; count: number }) => c.name);
    expect(names).toContain("Backend");
    const backend = body.categories.find((c: { name: string }) => c.name === "Backend");
    expect(backend.count).toBe(1);
  });

  it("GET /api/stats returns aggregates", async () => {
    const res = await stats(baseReq("/api/stats"));
    const body = await res.json();
    expect(body.totalJobs).toBe(3);
    expect(body.byWorkMode.find((w: { workMode: string }) => w.workMode === "remote").c).toBe(2);
    expect(body.byExperience.find((e: { experience: string }) => e.experience === "senior").c).toBe(1);
  });

  it("GET /api/jobs rejects invalid query parameters", async () => {
    const res = await jobsList(baseReq("/api/jobs?limit=0"));
    expect(res.status).toBe(400);
    const bad = await jobsList(baseReq("/api/jobs?workMode=telecommute"));
    expect(bad.status).toBe(400);
  });
});

afterAll(() => {
  db.close();
  try { fs.unlinkSync(TMP_DB); } catch {}
  try { fs.unlinkSync(TMP_DB + "-wal"); } catch {}
  try { fs.unlinkSync(TMP_DB + "-shm"); } catch {}
});
