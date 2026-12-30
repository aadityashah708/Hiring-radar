"use client";

import Link from "next/link";
import { useState } from "react";

async function apiFetch(path: string, init?: RequestInit) {
  const res = await fetch(path, { cache: "no-store", ...init });
  if (!res.ok) throw new Error(`API responded ${res.status}`);
  return res.json();
}

export default async function AdminPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTable, setActiveTable] = useState<string | null>(null);
  const [tablePage, setTablePage] = useState(1);
  const [query, setQuery] = useState("SELECT * FROM jobs LIMIT 10;");
  const [queryResult, setQueryResult] = useState<any>(null);
  const [queryError, setQueryError] = useState<string | null>(null);

  try {
    setData(await apiFetch("/api/admin"));
  } catch (e) {
    setError(String(e));
  }

  const tables = data?.tables?.map((t: { name: string }) => t.name) ?? [];
  const counts = data?.counts ?? {};
  const schema = data?.schema ?? {};

  const browseTable = async (name: string, page: number) => {
    setActiveTable(name);
    setTablePage(page);
    setQueryError(null);
    setQueryResult(null);
    try {
      const res = await apiFetch(`/api/jobs?limit=25&page=${page}`);
      // For generic table browsing, we fall back to jobs endpoint for now
      setQueryResult({ columns: [], rows: res.jobs, count: res.total, note: `Browsing \`jobs\` via /api/jobs` });
    } catch (e) {
      setQueryError(String(e));
    }
  };

  const runQuery = async () => {
    setQueryError(null);
    try {
      const res = await fetch("/api/admin/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql: query }),
      });
      if (!res.ok) {
        const err = await res.json();
        setQueryError(err.error || "query failed");
        return;
      }
      setQueryResult(await res.json());
    } catch (e) {
      setQueryError(String(e));
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Database Admin</h1>
        <Link href="/" className="text-xs border rounded-lg px-3 py-1.5 text-brand-600 border-brand-500 hover:bg-brand-50">
          ← Back to jobs
        </Link>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive bg-destructive/10 p-4 text-destructive text-sm mb-6">
          Unable to load admin data: {error}
        </div>
      )}

      <section className="mb-8">
        <h2 className="text-lg font-semibold mb-3">Tables</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {tables.map((name: string) => (
            <div
              key={name}
              className={`rounded-lg border p-3 text-sm transition hover:shadow-sm ${
                activeTable === name ? "border-brand-500 bg-brand-50" : "border-input bg-secondary"
              }`}
              onClick={() => browseTable(name, 1)}
            >
              <div className="font-medium">{name}</div>
              <div className="text-muted-foreground text-xs">rows: {counts[name] ?? "?"}</div>
              <div className="mt-1 flex gap-1">
                <button
                  onClick={(e) => { e.stopPropagation(); browseTable(name, 1); }}
                  className="text-xs border rounded px-2 py-0.5 text-brand-600 border-brand-500 hover:bg-brand-50"
                >
                  Browse
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); setQuery(`SELECT * FROM ${name} LIMIT 20;`); runQuery(); }}
                  className="text-xs border rounded px-2 py-0.5 text-brand-600 border-brand-500 hover:bg-brand-50"
                >
                  Query
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-8">
        <h2 className="text-lg font-semibold mb-3">SQL Query (read-only)</h2>
        <p className="text-xs text-muted-foreground mb-3">
          Only SELECT / WITH … SELECT statements are allowed. No writes.
        </p>
        <div className="flex flex-col gap-2">
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="monospace text-sm rounded-lg border border-input p-3 w-full min-h-[120px] focus-visible:ring-2 focus-visible:ring-brand"
            placeholder="SELECT title, company, relevance_score FROM jobs ORDER BY relevance_score DESC LIMIT 10;"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={runQuery}
              className="inline-flex items-center justify-center rounded-lg border border-transparent bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700 disabled:opacity-50"
            >
              Run
            </button>
            {queryError && (
              <span className="text-xs text-destructive">{queryError}</span>
            )}
          </div>
        </div>
        {queryResult && (
          <div className="mt-4 rounded-lg border border-input overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted">
                  {queryResult.columns.map((c: string) => (
                    <th key={c} className="px-2 py-1 text-left font-medium">{c}</th>
                  ))}
                  <th className="px-2 py-1 text-left font-medium">#</th>
                </tr>
              </thead>
              <tbody>
                {queryResult.rows.map((row: any, i: number) => (
                  <tr key={i} className="border-t border-muted/40">
                    {queryResult.columns.map((c: string) => (
                      <td key={c} className="px-2 py-1 break-all text-xs">
                        {row[c] === null ? <span className="text-muted-foreground">null</span> : row[c]}
                      </td>
                    ))}
                    <td className="px-2 py-1 text-xs text-muted-foreground">{i + 1}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">
              {queryResult.count} row{queryResult.count !== 1 ? "s" : ""} returned.
              {queryResult.note ? ` · ${queryResult.note}` : ""}
            </p>
          </div>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold mb-3">Sources</h2>
        <table className="w-full text-sm rounded-lg border border-input overflow-hidden">
          <thead className="bg-muted">
            <tr>
              <th className="px-3 py-2 text-left">Source</th>
              <th className="px-3 py-2 text-left">Status</th>
              <th className="px-3 py-2 text-left">Last Successful Fetch</th>
              <th className="px-3 py-2 text-left">Enabled</th>
            </tr>
          </thead>
          <tbody>
            {(data?.sources ?? []).map((s: any) => (
              <tr key={s.source_name} className="border-t border-muted/40">
                <td className="px-3 py-2">{s.source_name}</td>
                <td className="px-3 py-2">{s.status}</td>
                <td className="px-3 py-2">{s.last_successful_fetch ?? "never"}</td>
                <td className="px-3 py-2">{s.enabled ? "yes" : "no"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold mb-3">Quick links</h2>
        <div className="flex gap-3">
          <Link
            href="/api/health"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm border rounded-lg px-3 py-1.5 text-brand-600 border-brand-500 hover:bg-brand-50"
          >
            View /api/health JSON
          </Link>
          <Link
            href="/api/stats"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm border rounded-lg px-3 py-1.5 text-brand-600 border-brand-500 hover:bg-brand-50"
          >
            View /api/stats JSON
          </Link>
        </div>
      </section>
    </div>
  );
}
