import { NextResponse } from "next/server";
import { openReadOnlyDb } from "../../../lib/api";

const sevenDaysAgo = () => new Date(Date.now() - 7 * 864e5).toISOString();

export async function GET(_req: Request) {
  const db = openReadOnlyDb();
  try {
    const totalJobs = (db.prepare("SELECT COUNT(*) AS c FROM jobs").get() as { c: number }).c;
    const bySource = db.prepare("SELECT s.source_name AS source, COUNT(*) AS c FROM jobs j JOIN sources s ON s.id = j.source_id GROUP BY s.source_name ORDER BY c DESC").all() as { source: string; c: number }[];
    const byWorkMode = db.prepare("SELECT work_mode AS workMode, COUNT(*) AS c FROM jobs WHERE work_mode IS NOT NULL GROUP BY work_mode ORDER BY c DESC").all() as { workMode: string; c: number }[];
    const byExperience = db.prepare("SELECT experience, COUNT(*) AS c FROM jobs WHERE experience IS NOT NULL GROUP BY experience ORDER BY c DESC").all() as { experience: string; c: number }[];
    const recent = (db.prepare("SELECT COUNT(*) AS c FROM jobs WHERE posted_at >= ?").get([sevenDaysAgo()]) as { c: number }).c;
    return NextResponse.json({ totalJobs, bySource, byWorkMode, byExperience, recent7d: recent });
  } finally {
    db.close();
  }
}
