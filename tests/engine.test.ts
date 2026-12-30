// NOTE: all post texts below are synthetic test fixtures, not real jobs.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { evaluate, extract, classify } from "../lib/engine";
import { openDb, cleanupExpired, ensureSource } from "../lib/db";
import { processPost } from "../lib/pipeline";
import { runCycle, withRetry, guarded } from "../engine/runner";
import { acquireLock, releaseLock } from "../engine/worker";
import { SourceUnavailable, type RawPost } from "../lib/types";
import { Settings } from "../lib/settings";

const cfg = { minScore: 55, retentionDays: 7 };
const now = Date.parse("2026-12-09T12:00:00Z");
const post = (id: string, text: string, o: Partial<RawPost> = {}): RawPost => ({ source: "t", postId: id, postUrl: `https://x.com/a/status/${id}`, author: "a", text, postedAt: "2026-12-09T10:00:00Z", ...o });
const AI = "Acme Labs is hiring a Senior AI Engineer (LLM, RAG). Remote, $150k-$180k. Apply: https://acme.example/jobs/1";

describe("detection", () => {
  it("accepts genuine AI hiring", () => { const r = evaluate(AI); expect(r.accepted).toBe(true); expect(r.categories).toContain("AI & ML"); });
  it("accepts genuine software hiring", () => expect(evaluate("We're hiring a backend developer! Python, Django. Remote. https://x.example/apply").accepted).toBe(true));
  it("rejects non-technical hiring", () => { const r = evaluate("We're hiring a sales manager! Join our team."); expect(r.accepted).toBe(false); expect(r.rejections.join()).toContain("non-technical"); });
  it("rejects posts mentioning hiring without recruiting", () => expect(evaluate("Our hiring process taught me a lot about Python pipelines").accepted).toBe(false));
  it.each(["Hiring tips for senior engineers: React edition", "We are not hiring right now, React devs welcome to follow", "Hiring freeze at big tech hits engineers hard"])("rejects negative context: %s", (t) => {
    const r = evaluate(t); expect(r.accepted).toBe(false); expect(r.rejections.length).toBeGreaterThan(0);
  });
});

describe("classification", () => {
  it.each([["React and TypeScript", "Frontend"], ["Django and FastAPI", "Backend"], ["MERN stack", "Full Stack"], ["Kotlin and Flutter", "Mobile"], ["Kubernetes on AWS", "DevOps"], ["machine learning", "AI & ML"]])("%s -> %s", (t, c) => expect(classify(t).categories).toContain(c));
  it("supports multiple categories and avoids 'Go' false positives", () => { expect(classify("React + Node.js").categories).toEqual(expect.arrayContaining(["Frontend", "Backend"])); expect(classify("let's go build").categories).toEqual([]); });
});

describe("extraction", () => {
  it("extracts fields and leaves unknowns null", () => {
    const e = extract(AI);
    expect(e).toMatchObject({ title: "Senior AI Engineer", company: "Acme Labs", workMode: "remote", experience: "senior", applicationUrl: "https://acme.example/jobs/1" });
    expect(e.salary).toContain("$150k"); expect(e.location).toBeNull();
    expect(extract("📍 Berlin, Germany. We're hiring a junior React developer, hybrid").location).toBe("Berlin, Germany");
  });
});

describe("database", () => {
  it("insert, read, update, delete, duplicate prevention, expiration", () => {
    const db = openDb(":memory:"); const s = ensureSource(db, "t");
    expect(processPost(db, s.id, post("1", AI), cfg, now).status).toBe("accepted");
    expect(db.prepare("SELECT title, category FROM jobs WHERE post_id='1'").get()).toMatchObject({ title: "Senior AI Engineer" });
    expect(processPost(db, s.id, post("1", AI), cfg, now)).toMatchObject({ status: "duplicate", reason: "post_id" });
    expect(processPost(db, s.id, post("2", AI, { postUrl: "https://twitter.com/b/status/1?s=20" }), cfg, now)).toMatchObject({ status: "duplicate" });
    expect(processPost(db, s.id, post("3", AI + " #hiring"), cfg, now)).toMatchObject({ status: "duplicate", reason: "similar" });
    const other = "Acme Labs is hiring a Senior Frontend Developer (React, TypeScript). Remote, $150k-$180k. Apply: https://acme.example/jobs/2";
    expect(processPost(db, s.id, post("4", other), cfg, now).status).toBe("accepted"); // separate vacancy, same author
    db.prepare("UPDATE jobs SET company='X' WHERE post_id='1'").run();
    expect((db.prepare("SELECT company FROM jobs WHERE post_id='1'").get() as any).company).toBe("X");
    const before = (db.prepare("SELECT expires_at FROM jobs WHERE post_id='1'").get() as any).expires_at;
    processPost(db, s.id, post("1", AI), cfg, now + 3 * 864e5); // rediscovery must not reset expiry
    expect((db.prepare("SELECT expires_at FROM jobs WHERE post_id='1'").get() as any).expires_at).toBe(before);
    expect(processPost(db, s.id, post("5", AI + " v2", { postedAt: "2026-11-20T00:00:00Z" }), cfg, now).status).toBe("expired");
    expect(cleanupExpired(db, now + 8 * 864e5)).toBe(2);
    expect(db.prepare("SELECT COUNT(*) c FROM jobs").get()).toEqual({ c: 0 });
  });
  it("marks estimated dates when publication date is missing", () => {
    const db = openDb(":memory:"); const s = ensureSource(db, "t");
    processPost(db, s.id, post("9", AI, { postedAt: null }), cfg, now);
    expect(db.prepare("SELECT posted_at_estimated e FROM jobs").get()).toEqual({ e: 1 });
  });
});

describe("worker", () => {
  const S = Settings.parse({ retryDelayMs: 1, retries: 3 });
  const ok = { name: "ok", minIntervalMs: 0, fetch: async () => [post("a1", AI), post("a2", "lunch was great")] };
  const bad = { name: "bad", minIntervalMs: 0, fetch: async () => { throw new Error("boom"); } };
  it("successful fetch + source failure does not crash the cycle", async () => {
    const db = openDb(":memory:");
    await runCycle(db, [bad, ok], S, new Map(), now);
    expect(db.prepare("SELECT status FROM sources WHERE source_name='bad'").get()).toEqual({ status: "error" });
    expect(db.prepare("SELECT posts_found f, posts_accepted a, posts_rejected r FROM fetch_logs ORDER BY id DESC LIMIT 1").get()).toEqual({ f: 2, a: 1, r: 1 });
  });
  it("retries transient errors, not SourceUnavailable", async () => {
    let n = 0; expect(await withRetry(async () => { if (++n < 3) throw new Error("x"); return "ok"; }, 3, 1)).toBe("ok");
    let m = 0; await expect(withRetry(async () => { m++; throw new SourceUnavailable("no"); }, 3, 1)).rejects.toThrow("no"); expect(m).toBe(1);
  });
  it("prevents overlapping jobs", async () => {
    let calls = 0; const g = guarded(async () => { calls++; await new Promise((r) => setTimeout(r, 20)); });
    await Promise.all([g(), g(), g()]); expect(calls).toBe(1);
  });
  it("prevents multiple worker instances", () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "lock-")), "w.lock");
    expect(acquireLock(f)).toBe(true);
    fs.writeFileSync(f, String(process.ppid)); expect(acquireLock(f)).toBe(false); // live other pid
    fs.writeFileSync(f, "999999"); expect(acquireLock(f)).toBe(true); // stale lock recovered
    releaseLock(f); expect(fs.existsSync(f)).toBe(false);
  });
});

describe("detection (tuned against real posts)", () => {
  it("accepts implicit hiring intent when a technical title + signals exist", () => {
    const r = evaluate("Senior Full-Stack Engineer (React, Node). Remote. https://example.com/apply");
    expect(r.accepted).toBe(true);
    expect(r.rejections).not.toContain("no hiring-intent signal");
  });
  it("rejects bare nouns that are not real openings", () => {
    expect(evaluate("engineers wanted").accepted).toBe(false);
    expect(evaluate("developers wanted").accepted).toBe(false);
  });
  it("extracts company from 'Company | Role' Hacker News format", () => {
    const e = extract("ACME Corp | Senior Engineer | Remote, https://acme.example/apply");
    expect(e.company).toBe("ACME Corp");
    expect(e.applicationUrl).toBe("https://acme.example/apply");
  });
  it("respects enabledCategories", () => {
    const r = evaluate("React Native mobile engineer wanted", 55, { Mobile: ["React Native"] });
    expect(r.categories).toEqual(["Mobile"]);
    const r2 = evaluate("React Native mobile engineer wanted", 55, { Backend: ["Python"] });
    expect(r2.categories).toEqual([]);
    expect(r2.accepted).toBe(false);
  });
});
