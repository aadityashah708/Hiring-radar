import { NextResponse } from "next/server";
import { openReadOnlyDb } from "../../../lib/api";
import { CATEGORIES } from "../../../lib/rules";

export async function GET(_req: Request) {
  const db = openReadOnlyDb();
  try {
    const counts = Object.entries(CATEGORIES).map(([name]) => {
      const c = (db.prepare("SELECT COUNT(*) AS c FROM jobs WHERE (',' || category || ',' LIKE '%,' || ? || ',%')").get([name]) as { c: number }).c;
      return { name, count: c };
    });
    counts.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return NextResponse.json({ categories: counts });
  } finally {
    db.close();
  }
}
