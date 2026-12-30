import { NextResponse } from "next/server";
import { openReadOnlyDb } from "../../../lib/api";

export async function GET(_req: Request) {
  const db = openReadOnlyDb();
  try {
    const utc = new Date().toISOString();
    const sources = db.prepare("SELECT source_name AS name, status, last_successful_fetch, last_error FROM sources ORDER BY source_name").all() as { name: string; status: string; last_successful_fetch: string | null; last_error: string | null }[];
    const jobs = (db.prepare("SELECT COUNT(*) AS c FROM jobs").get() as { c: number }).c;
    const logs = (db.prepare("SELECT COUNT(*) AS c FROM fetch_logs").get() as { c: number }).c;
    const journal = db.pragma("journal_mode") as { journal_mode: string }[];
    const lastFetch = sources.length ? Math.max(...sources.map((s) => (s.last_successful_fetch ? new Date(s.last_successful_fetch).getTime() : 0))) : 0;
    const stale = lastFetch && Date.now() - lastFetch > 3 * 60 * 60 * 1000;
    const ok = journal.some((j) => j.journal_mode === "wal") && !sources.some((s) => s.status === "error");
    return NextResponse.json({
      ok: ok && !stale,
      status: ok && !stale ? "operational" : (stale ? "stale" : "degraded"),
      mode: "readonly",
      wal: journal.some((j) => j.journal_mode === "wal"),
      utc,
      jobs,
      fetchLogs: logs,
      sources: sources.map((s) => ({ name: s.name, status: s.status, lastSuccessfulFetch: s.last_successful_fetch, lastError: s.last_error })),
    });
  } catch (e) {
    return NextResponse.json({ ok: false, status: "degraded", error: "database unavailable" }, { status: 500 });
  } finally {
    db.close();
  }
}
