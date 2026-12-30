import { NextResponse } from "next/server";
import { openReadOnlyDb, type Job, JOB_COLUMNS, serializeJob } from "../../../../lib/api";
import type { JobRow } from "../../../../lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const jobId = Number(id);
  if (!Number.isInteger(jobId) || jobId <= 0) {
    return NextResponse.json({ error: "invalid job id" }, { status: 400 });
  }

  const db = openReadOnlyDb();
  try {
    const row = db.prepare(`SELECT ${JOB_COLUMNS} FROM jobs j JOIN sources s ON s.id = j.source_id WHERE j.id = ?`).get(jobId) as (JobRow & { source_name: string }) | undefined;
    if (!row) return NextResponse.json({ error: "job not found" }, { status: 404 });
    return NextResponse.json({ job: serializeJob(row) as Job });
  } finally {
    db.close();
  }
}
