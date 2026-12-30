import { NextResponse } from "next/server";
import { openReadOnlyDb } from "../../../lib/api";

export async function GET() {
  const db = openReadOnlyDb();
  try {
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
      )
      .all() as { name: string }[];

    const schema: Record<string, any[]> = {};
    const counts: Record<string, number> = {};

    for (const t of tables) {
      const name = t.name;
      schema[name] = db.prepare(`PRAGMA table_info(${name})`).all();
      counts[name] = (db.prepare(`SELECT COUNT(*) AS c FROM ${name}`).get() as { c: number }).c;
    }

    const sources = db.prepare("SELECT * FROM sources").all();
    const recentLogs = db
      .prepare("SELECT * FROM fetch_logs ORDER BY id DESC LIMIT 10")
      .all();

    return NextResponse.json({ tables, schema, counts, sources, recentLogs });
  } finally {
    db.close();
  }
}
