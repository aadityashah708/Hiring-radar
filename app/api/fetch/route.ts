import { NextResponse } from "next/server";
import { openDb } from "../../../lib/db";
import { loadSettings } from "../../../lib/settings";
import { runCycle } from "../../../engine/runner";
import { HackerNewsHiringAdapter, type SourceAdapter } from "../../../engine/adapters";

export async function POST() {
  try {
    const cfg = loadSettings();
    const db = openDb(cfg.dbPath);
    const adapters: SourceAdapter[] = [new HackerNewsHiringAdapter()];
    const last = new Map<string, number>();
    await runCycle(db, adapters, cfg, last);
    db.close();
    return NextResponse.json({ ok: true, message: "manual fetch cycle completed" });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
