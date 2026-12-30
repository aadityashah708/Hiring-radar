# Tech & AI Hiring Radar

Local-first job discovery engine. Polls public hiring feeds (Hacker News "Ask HN: Who is hiring?"), detects hiring posts with rule-based scoring, and serves them through a Next.js (App Router) frontend and JSON API. No LLM APIs, no cloud database, no accounts, no telemetry.

## Architecture

```
lib/           - shared rule engine: engine.ts (detect/extract/classify), db.ts (SQLite schema),
                 rules.ts (dictionaries/scores), settings.ts (Zod config), pipeline.ts (processPost),
                 api.ts (read-only DB access for routes), backup.ts (db.backup() restore)
engine/        - worker.ts (node-cron scheduler + single-instance lock), runner.ts (runCycle,
                 withRetry, guarded, structured logging), adapters/ (SourceAdapter interface,
                 XPublicSearchAdapter stub, HackerNewsHiringAdapter), explain.ts (debug CLI)
tests/         - vitest suites: engine.test.ts, routes.test.ts, backup.test.ts
app/           - Next.js App Router: page.tsx (frontend), api/*/route.ts (jobs, job detail,
                 categories, health, stats)
config/        - settings.json
data/          - SQLite database (WAL mode) and backups at runtime (not committed)
```

Data flow: worker `tick` → `runCycle` → adapter `fetch()` → `processPost` → `evaluate()` (rule-based scoring) → `extract()` → dedup (`post_id` / `post_url` / fingerprint / author similarity) → insert into SQLite with 7-day expiry → API reads read-only → Next.js frontend.

## Source limitations (non-negotiable rules respected)

- **No AI/LLM APIs.** Detection is purely dictionary/regex based.
- **No cloud, no accounts, no telemetry.** Single `better-sqlite3` file on the local disk.
- **X (Twitter):** `XPublicSearchAdapter` is an intentional **stub**. X's public search requires a logged-in session, and I found no permitted unauthenticated method that returns recent posts. It throws `SourceUnavailable` and never fabricates posts. Enabled only via `enabledSources`; it will fail loudly and never crash the cycle. I did not enable it because it cannot provably return real recent posts without violating the no-login/no-CAPTCHA rules.
- Company/location extraction are regex heuristics (will miss/mis-hit). "Go"/"Express"/"Swift" are matched case-sensitively only (see `CASE_SENSITIVE` in `lib/rules.ts`) to avoid false positives.
- Similarity dedup compares against all of an author's live jobs (fine at current scale).
- Default `minScore` (55) is a guess — tune via `config/settings.json` and `npm run explain -- "<text>"`.

## Installation

```
npm install
```

**Windows + Node 24 note:** `better-sqlite3` ships no prebuilt binary for Node 24/win32-x64 on some registries, so `npm install` can fail with "Could not find any Visual Studio installation". If that happens, manually place the prebuilt `better_sqlite3.node` (better-sqlite3 12.x, win32-x64, Node 24 ABI 137) at `node_modules/better-sqlite3/build/Release/better_sqlite3.node`, or install the Visual Studio C++ build tools and run `npm install --build-from-source`.

## Scripts

| Script | Purpose |
|---|---|
| `npm test` | Run vitest suite |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run worker` | Run the scheduler (one cycle immediately, then cron) |
| `npm run dev` | **One-command startup**: Next.js (`next dev`) + worker together via `concurrently`; kills both when either exits; worker keeps its single-instance lock |
| `npm run explain -- "<text>"` | Print score, reasons, matched keywords and rejection reasons for any post text |
| `npm run db:backup` | Consistent online backup of the database into `data/backups/` (`db.backup()`) |
| `npm run db:restore -- <file>` | Restore a backup over the live database (stop the worker first) |
| `npm run build` | Next.js production build |

## Startup

```
npm install
npm run dev
```

Next.js serves `http://localhost:3000`; the worker polls Hacker News every 15 minutes (configurable). Startup banner:

```
+------------------------------------------------------------------------------+
| Tech & AI Hiring Radar — local-first job discovery engine                    |
| Rule-based detection · no LLM APIs · no cloud database · no telemetry        |
| Next.js:        http://localhost:3000                                        |
| Worker lock:    data/worker.lock (single instance enforced)                  |
+------------------------------------------------------------------------------+
```

## API

- `GET /api/health` — service status, source statuses, WAL/readonly mode (no paths/credentials)
- `GET /api/stats` — totals and breakdowns (source, work mode, experience)
- `GET /api/categories` — categories with job counts
- `GET /api/jobs?page=&limit=&search=&category=&workMode=&experience=` — Zod-validated, paginated, newest first
- `GET /api/jobs/:id` — single job (404 when missing)

The API opens the database **read-only**; WAL mode is managed by the worker.

## Tests

`npm test` — 36 tests across `tests/engine.test.ts` (detection, classification, extraction, database, worker), `tests/routes.test.ts` (all API routes incl. validation), and `tests/backup.test.ts` (backup/restore round-trip). `npm run typecheck` enforces strict TS.
