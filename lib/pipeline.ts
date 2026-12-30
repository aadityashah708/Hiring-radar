import { evaluate, extract, fingerprint, matchLocations } from "./engine";
import { CATEGORIES } from "./rules";
import { findDuplicate, insertJob, normalizeUrl, type DB, type JobRow } from "./db";
import type { RawPost } from "./types";

export function processPost(db: DB, sourceId: number, p: RawPost, cfg: { minScore: number; retentionDays: number; enabledCategories?: string[] | null; targetLocations?: string[] }, now = Date.now()) {
  const enabled = cfg.enabledCategories ?? [];
  const cats = enabled.length ? Object.fromEntries(Object.entries(CATEGORIES).filter(([k]) => enabled.includes(k))) : CATEGORIES;
  const ev = evaluate(p.text, cfg.minScore, cats);
  if (!ev.accepted) return { status: "rejected" as const, ev };

  // Location targeting: if targetLocations is set, only accept jobs matching those locations
  const matchedLocations = matchLocations(p.text, cfg.targetLocations ?? []);
  if (cfg.targetLocations && cfg.targetLocations.length > 0 && matchedLocations.length === 0) {
    return { status: "rejected" as const, ev, reason: `no target location match (looking for: ${cfg.targetLocations.join(", ")})` };
  }
  const ex = extract(p.text);
  const t = p.postedAt ? Date.parse(p.postedAt) : NaN;
  const estimated = Number.isNaN(t), posted = estimated ? now : t;
  const expires = posted + cfg.retentionDays * 864e5;
  if (expires <= now) return { status: "expired" as const, ev };
  const job: JobRow = {
    source_id: sourceId, post_id: p.postId, post_url: normalizeUrl(p.postUrl), author: p.author, original_text: p.text,
    title: ex.title, company: ex.company, category: ev.categories.join(",") || null, location: ex.location, work_mode: ex.workMode,
    experience: ex.experience, salary: ex.salary, application_url: ex.applicationUrl, posted_at: new Date(posted).toISOString(),
    posted_at_estimated: estimated ? 1 : 0, discovered_at: new Date(now).toISOString(), relevance_score: ev.score,
    expires_at: new Date(expires).toISOString(), fingerprint: fingerprint(p.text),
    detection_json: JSON.stringify({ reasons: ev.reasons, matched: ev.matched, rejections: ev.rejections, matchedLocations }),
  };
  const dup = findDuplicate(db, job, now);
  if (dup) return { status: "duplicate" as const, reason: dup, ev };
  insertJob(db, job);
  return { status: "accepted" as const, ev };
}
