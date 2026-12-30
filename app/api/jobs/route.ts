import { NextResponse } from "next/server";
import { z } from "zod";
import { openReadOnlyDb, type Job, JOB_COLUMNS, serializeJob } from "../../../lib/api";
import type { JobRow } from "../../../lib/db";

const QuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(200).optional(),
  category: z.string().max(100).optional(),
  workMode: z.enum(["remote", "hybrid", "onsite"]).optional(),
  experience: z.enum(["internship", "junior", "mid", "senior"]).optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = QuerySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid query parameters", issues: parsed.error.flatten().fieldErrors }, { status: 400 });
  }
  const { page, limit, search, category, workMode, experience } = parsed.data;

  const db = openReadOnlyDb();
  try {
    const conditions: string[] = [];
    const params: unknown[] = [];
    if (search) {
      conditions.push("(j.original_text LIKE ? OR j.title LIKE ? OR j.company LIKE ?)");
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (category) {
      conditions.push("(',' || j.category || ',' LIKE '%,' || ? || ',%')");
      params.push(category);
    }
    if (workMode) { conditions.push("j.work_mode = ?"); params.push(workMode); }
    if (experience) { conditions.push("j.experience = ?"); params.push(experience); }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const total = (db.prepare(`SELECT COUNT(*) AS c FROM jobs j JOIN sources s ON s.id = j.source_id ${where}`).get(params) as { c: number }).c;
    const offset = (page - 1) * limit;
    const rows = db.prepare(
      `SELECT ${JOB_COLUMNS} FROM jobs j JOIN sources s ON s.id = j.source_id ${where} ORDER BY j.posted_at DESC LIMIT ? OFFSET ?`,
    ).all([...params, limit, offset]) as (JobRow & { source_name: string })[];

    return NextResponse.json({
      jobs: rows.map(serializeJob) as Job[],
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  } finally {
    db.close();
  }
}
