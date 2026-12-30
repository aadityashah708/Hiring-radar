import { NextResponse } from "next/server";
import { z } from "zod";
import { openReadOnlyDb } from "../../../../lib/api";

const QuerySchema = z.object({
  sql: z.string().trim().min(1).max(2000),
});

const DANGEROUS = /\b(?:INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|ATTACH|DETACH|PRAGMA|VACUUM|REPLACE|MERGE)\b/i;

export async function POST(req: Request) {
  const parsed = QuerySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }

  const sql = parsed.data.sql.trim();
  // Only allow read-only SELECT / WITH ... SELECT statements
  if (!/^(?:SELECT|WITH)\b/i.test(sql)) {
    return NextResponse.json({ error: "only SELECT statements are allowed" }, { status: 400 });
  }
  if (DANGEROUS.test(sql)) {
    return NextResponse.json({ error: "statement contains disallowed keywords" }, { status: 400 });
  }

  const db = openReadOnlyDb();
  try {
    const rows = db.prepare(sql).all();
    const columns = rows.length
      ? Object.keys(rows[0] as Record<string, unknown>)
      : [];
    return NextResponse.json({ columns, rows, count: rows.length });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 400 });
  } finally {
    db.close();
  }
}
