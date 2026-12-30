"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Filter,
  Heart,
  Link as LinkIcon,
  Moon,
  RefreshCw,
  Search,
  Sun,
  X,
} from "lucide-react";

const MODE_LABEL: Record<string, string> = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };
const EXP_LABEL: Record<string, string> = { internship: "Internship", junior: "Junior", mid: "Mid", senior: "Senior" };
const PAGE_SIZE = 25;

function withParams(sp: URLSearchParams, updates: Record<string, string | null>) {
  const p = new URLSearchParams(sp.toString());
  for (const [k, v] of Object.entries(updates)) {
    if (v === null || v === "") p.delete(k);
    else p.set(k, v);
  }
  return `?${p.toString()}`;
}

function parseSearchParams(search: string) {
  const p = new URLSearchParams(search.replace(/^\?/, ""));
  return {
    search: p.get("search") ?? "",
    category: p.get("category") ?? "",
    workMode: p.get("workMode") ?? "",
    experience: p.get("experience") ?? "",
    page: Number(p.get("page")) || 1,
  };
}

function freshness(postedAt: string, estimated: boolean) {
  const days = (Date.now() - Date.parse(postedAt)) / 864e5;
  let label: string, color: string;
  if (days < 1) { label = "Posted today"; color = "bg-green-500"; }
  else if (days < 3) { label = "Posted a few days ago"; color = "bg-brand-500"; }
  else if (days < 7) { label = "Posted this week"; color = "bg-blue-500"; }
  else { label = `Posted ${Math.floor(days)} days ago`; color = "bg-slate-400"; }
  return { label, color, estimated };
}

function useDarkMode() {
  const [dark, setDark] = useState<boolean>(false);
  useEffect(() => {
    const saved = localStorage.getItem("hr-dark-mode");
    const prefersDark = typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const initial = saved === null ? prefersDark : saved === "true";
    setDark(initial);
    if (typeof document !== "undefined") document.documentElement.classList.toggle("dark", initial);
  }, []);
  useEffect(() => {
    if (typeof document !== "undefined") document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("hr-dark-mode", String(dark));
  }, [dark]);
  return { dark, toggle: () => setDark((d) => !d) };
}

function useFavorites() {
  const [fav, setFav] = useState<Set<number>>(new Set());
  const [dismissed, setDismissed] = useState<Set<number>>(new Set());
  useEffect(() => {
    try { if (typeof localStorage !== "undefined") { const f = JSON.parse(localStorage.getItem("hr-favorites") ?? "[]"); setFav(new Set(f)); } } catch {}
  }, []);
  useEffect(() => {
    try { if (typeof localStorage !== "undefined") { const d = JSON.parse(localStorage.getItem("hr-dismissed") ?? "[]"); setDismissed(new Set(d)); } } catch {}
  }, []);
  useEffect(() => { localStorage.setItem("hr-favorites", JSON.stringify([...fav])); }, [fav]);
  useEffect(() => { localStorage.setItem("hr-dismissed", JSON.stringify([...dismissed])); }, [dismissed]);
  return { fav, setFav, dismissed, setDismissed };
}

export default function Page() {
  const router = useRouter();
  const { dark, toggle: toggleDark } = useDarkMode();
  const { fav, setFav, dismissed, setDismissed } = useFavorites();

  const [jobsPage, setJobsPage] = useState<any>({ jobs: [], page: 1, limit: PAGE_SIZE, total: 0, totalPages: 0 });
  const [categories, setCategories] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({ byWorkMode: [], byExperience: [], totalJobs: 0 });
  const [health, setHealth] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [manualFetching, setManualFetching] = useState(false);
  const [fetchResult, setFetchResult] = useState<{ ok: boolean; message?: string; error?: string } | null>(null);

  // Read initial params from window.location (client-side, no Suspense needed)
  const currentSearchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const initial = {
    search: currentSearchParams.get("search") ?? "",
    category: currentSearchParams.get("category") ?? "",
    workMode: currentSearchParams.get("workMode") ?? "",
    experience: currentSearchParams.get("experience") ?? "",
    page: Number(currentSearchParams.get("page")) || 1,
  };
  const [q, setQ] = useState(initial.search);
  const [category, setCategory] = useState(initial.category);
  const [workMode, setWorkMode] = useState(initial.workMode);
  const [experience, setExperience] = useState(initial.experience);
  const [page, setPage] = useState(initial.page);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const fetchPage = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (debouncedQuery) sp.set("search", debouncedQuery);
      if (category) sp.set("category", category);
      if (workMode) sp.set("workMode", workMode);
      if (experience) sp.set("experience", experience);
      sp.set("limit", String(PAGE_SIZE));
      sp.set("page", String(page));
      const res = await fetch(`/api/jobs?${sp.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("failed to load jobs");
      setJobsPage(await res.json());
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, category, workMode, experience, page]);

  useEffect(() => { fetchPage(); }, [fetchPage]);

  const navigateTo = (updates: Record<string, string | null>) => {
    const sp = currentSearchParams;
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === "") sp.delete(k);
      else sp.set(k, v);
    }
    router.replace(`${window.location.pathname}?${sp.toString()}`, { scroll: false });
  };

  const clearFilters = () => {
    setSearchQuery("");
    setQ("");
    setCategory("");
    setWorkMode("");
    setExperience("");
    navigateTo({ search: null, category: null, workMode: null, experience: null, page: null });
  };

  const triggerFetch = async () => {
    setManualFetching(true);
    try {
      const res = await fetch("/api/fetch", { method: "POST" });
      const result = await res.json();
      setFetchResult(result);
      if (result.ok) await fetchPage();
    } catch (e) {
      setFetchResult({ ok: false, error: String(e) });
    } finally {
      setManualFetching(false);
    }
  };

  const toggleFavorite = (id: number) => {
    setFav((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  };

  const toggleDismiss = (id: number) => {
    setDismissed((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  };

  const showWorkModes = stats.byWorkMode?.length > 0;
  const showExperiences = stats.byExperience?.length > 0;
  const showFilters = showWorkModes || showExperiences;

  return (
    <main className={`min-h-screen bg-background text-foreground transition-colors duration-300 ${dark ? "bg-slate-950" : ""}`}>
      <header className={`sticky top-0 z-10 bg-background/80 backdrop-blur border-b border-input px-4 py-3 ${dark ? "bg-slate-950/80" : ""}`}>
        <div className="max-w-5xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-brand-600 p-2">
              <Search className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Tech & AI Hiring Radar</h1>
              <p className="text-xs text-muted-foreground">Local-first job discovery · rule-based · no LLM · no cloud</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={toggleDark} className="rounded-lg border border-input px-3 py-1.5 text-xs transition hover:bg-muted" aria-label="Toggle dark mode">
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <StatusCard health={health} />
            <button onClick={triggerFetch} disabled={manualFetching} className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${manualFetching ? "opacity-50 pointer-events-none" : "border-input text-muted-foreground hover:bg-muted"}`}>
              {manualFetching ? <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
              Fetch now
            </button>
            {fetchResult && (
              <span className={`px-2 py-1 rounded text-xs ${fetchResult.ok ? "bg-green-50 text-green-700" : "bg-destructive/10 text-destructive"}`}>
                {fetchResult.ok ? "fetched" : fetchResult.error?.slice(0, 60)}
              </span>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 py-6">
        <section className="mb-6">
          <form onSubmit={(e) => e.preventDefault()} className="flex flex-col sm:flex-row gap-3" id="search-form">
            <input type="hidden" name="category" value={category} />
            <input type="hidden" name="workMode" value={workMode} />
            <input type="hidden" name="experience" value={experience} />
            <div className="flex-1 min-w-[200px] relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                name="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="peer block w-full rounded-lg border border-input bg-background px-3 py-2 pl-9 text-sm ring-offset-background focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50"
                placeholder="e.g. AI engineer, remote, React"
              />
            </div>
            <button form="search-form" onClick={() => navigateTo({ page: "1" })} className="inline-flex items-center justify-center rounded-lg border border-transparent bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2">
              <Search className="ml-0.5 h-4 w-4" /> Search
            </button>
            {(q || category || workMode || experience) && (
              <button onClick={clearFilters} className="underline underline-offset-4 text-xs text-muted-foreground hover:text-brand-600">
                Clear filters
              </button>
            )}
          </form>
        </section>

        <nav className="flex flex-wrap gap-2 mb-6">
          <Link href={withParams(currentSearchParams, { category: null })} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${!category ? "bg-brand-50 text-brand-900" : "bg-secondary text-secondary-foreground border border-input"}`}>All categories</Link>
          {categories.filter((c: any) => c.count > 0).map((c: any) => (
            <Link key={c.name} href={withParams(currentSearchParams, { category: c.name })} className="px-3 py-1.5 rounded-lg border border-input bg-secondary text-secondary-foreground text-xs font-medium transition hover:bg-brand-50 hover:text-brand-900">
              {c.name} ({c.count})
            </Link>
          ))}
        </nav>

        {showFilters && (
          <section className="mb-6">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
              <Filter className="h-4 w-4" /> Filters
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
              {showWorkModes && (
                <>
                  <div className="px-3 py-1.5 rounded-lg text-xs font-medium text-muted-foreground border border-input bg-secondary">Work mode</div>
                  {stats.byWorkMode.map((m: any) => (
                    <Link key={m.workMode} href={withParams(currentSearchParams, { workMode: m.workMode })} className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition ${workMode === m.workMode ? "bg-brand-50 border-brand-500 text-brand-900" : "bg-secondary border-input text-secondary-foreground hover:bg-brand-50 hover:text-brand-900"}`}>
                      {MODE_LABEL[m.workMode] ?? m.workMode} ({m.c})
                    </Link>
                  ))}
                </>
              )}
              {showExperiences && (
                <>
                  <div className="px-3 py-1.5 rounded-lg text-xs font-medium text-muted-foreground border border-input bg-secondary">Experience</div>
                  {stats.byExperience.map((e: any) => (
                    <Link key={e.experience} href={withParams(currentSearchParams, { experience: e.experience })} className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition ${experience === e.experience ? "bg-brand-50 border-brand-500 text-brand-900" : "bg-secondary border-input text-secondary-foreground hover:bg-brand-50 hover:text-brand-900"}`}>
                      {EXP_LABEL[e.experience] ?? e.experience} ({e.c})
                    </Link>
                  ))}
                </>
              )}
            </div>
          </section>
        )}

        <section>
          {loading && (
            <div className="flex items-center justify-center py-8">
              <RefreshCw className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
          {jobsPage._error ? (
            <div className="rounded-lg border border-destructive bg-destructive/10 p-6 text-center">
              <AlertCircle className="mx-auto h-6 w-6 text-destructive mb-2" />
              <h3 className="text-sm font-semibold text-destructive">Unable to load jobs</h3>
              <p className="text-xs text-muted-foreground mt-1">The API is not reachable. Start the dev server and worker together with <code className="font-mono">npm run dev</code>.</p>
            </div>
          ) : jobsPage.jobs.length === 0 ? (
            <section className="rounded-lg border border-input bg-card p-12 text-center empty-state">
              <Clock className="mx-auto h-16 w-16 rounded-full bg-muted mb-4" />
              {(q || category || workMode || experience) ? (
                <AlertCircle className="mx-auto h-6 w-6 text-muted-foreground mb-3" />
              ) : (
                <Clock className="mx-auto h-6 w-6 text-muted-foreground mb-3" />
              )}
              <h2 className="text-lg font-semibold">{q || category || workMode || experience ? "No matching jobs" : "No jobs yet"}</h2>
              <p className="text-muted-foreground mt-2">
                {q || category || workMode || experience ? "Try adjusting your search or filters." : "The worker hasn't fetched any jobs yet."}
              </p>
              {(q || category || workMode || experience) && (
                <button onClick={clearFilters} className="mt-4 inline-block underline underline-offset-4 text-sm text-brand-600 hover:text-brand-700">Clear filters</button>
              )}
            </section>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {jobsPage.jobs.filter((job: any) => !dismissed.has(job.id)).map((job: any) => (
                  <article key={job.id} className={`rounded-lg border border-input bg-card p-4 flex flex-col hover:border-brand-300/60 transition ${fav.has(job.id) ? "ring-2 ring-brand-500" : ""}`}>
                    <div className="flex items-center justify-between gap-1.5 mb-3">
                      <div className="flex items-center gap-1.5">
                        <Dot className={`w-2 h-2 rounded-full ${freshness(job.postedAt, job.postedAtEstimated).color}`} />
                        <span className="text-xs font-medium text-muted-foreground">{freshness(job.postedAt, job.postedAtEstimated).label}</span>
                        {job.postedAtEstimated && <span className="text-xs text-muted-foreground">est.</span>}
                      </div>
                      <button onClick={(e) => { e.stopPropagation(); toggleFavorite(job.id); }} className={`rounded-lg p-1.5 transition ${fav.has(job.id) ? "bg-amber-100 text-amber-700" : "text-muted-foreground hover:bg-muted"}`} aria-label={fav.has(job.id) ? "Remove from favorites" : "Add to favorites"}>
                        <Heart className={`h-4 w-4 ${fav.has(job.id) ? "fill-amber-600" : ""}`} />
                      </button>
                    </div>
                    <Link href={`/jobs/${job.id}`} className="flex items-center gap-2 mb-1">
                      <h3 className="font-semibold leading-snug line-clamp-2">{job.title ?? "Untitled role"}</h3>
                      <ExternalLink className="h-3 w-3 text-muted-foreground" />
                    </Link>
                    <p className="text-sm text-muted-foreground mt-1">
                      {job.company ?? "Company not disclosed"}
                      {job.location ? ` · ${job.location}` : ""}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {job.category.slice(0, 4).map((c: string) => (
                        <span key={c} className="rounded-md bg-brand-50 px-2 py-0.5 text-xs text-brand-700">{c}</span>
                      ))}
                      {job.category.length > 4 && <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs text-brand-700">+{job.category.length - 4}</span>}
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {job.workMode && <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{MODE_LABEL[job.workMode] ?? job.workMode}</span>}
                      {job.experience && <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{EXP_LABEL[job.experience] ?? job.experience}</span>}
                      {job.salary && <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{job.salary}</span>}
                    </div>
                    <footer className="mt-4 flex items-center justify-between pt-3 border-t border-muted/40">
                      <Link href={job.postUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-brand-600 underline underline-offset-2 hover:text-brand-700 flex items-center gap-1">
                        <LinkIcon className="h-3.5 w-3.5" /> View original post
                      </Link>
                      <div className="flex items-center gap-1.5">
                        {job.applicationUrl && (
                          <a href={job.applicationUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium border border-input rounded-lg px-3 py-1.5 transition hover:bg-brand-50 text-brand-600 hover:text-brand-700">
                            Apply <ExternalLink className="ml-1 h-3 w-3" />
                          </a>
                        )}
                        <button onClick={(e) => { e.stopPropagation(); toggleDismiss(job.id); }} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted" aria-label="Dismiss job">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </footer>
                  </article>
                ))}
              </div>
              <nav className="mt-6 flex items-center justify-between">
                <div className="text-xs text-muted-foreground">
                  Page {jobsPage.page} of {jobsPage.totalPages} · {jobsPage.total} job{jobsPage.total !== 1 ? "s" : ""}
                </div>
                <div className="flex gap-2">
                  <Link href={withParams(currentSearchParams, { page: String(Math.max(1, jobsPage.page - 1)) })} className={`text-xs border rounded-lg px-3 py-1.5 transition ${jobsPage.page <= 1 ? "opacity-50 pointer-events-none text-muted-foreground border-input" : "text-brand-600 border-brand-500 hover:bg-brand-50"}`}>
                    <ChevronLeft className="mr-1 h-3 w-3" /> Prev
                  </Link>
                  <Link href={withParams(currentSearchParams, { page: String(jobsPage.page + 1) })} className={`text-xs border rounded-lg px-3 py-1.5 transition ${jobsPage.page >= jobsPage.totalPages ? "opacity-50 pointer-events-none text-muted-foreground border-input" : "text-brand-600 border-brand-500 hover:bg-brand-50"}`}>
                    Next <ChevronRight className="ml-1 h-3 w-3" />
                  </Link>
                </div>
              </nav>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

function Dot({ className = "" }: { className?: string }) {
  return <span className={`w-2 h-2 rounded-full ${className}`} />;
}

function StatusCard({ health }: { health: any }) {
  const status = health?.status ?? "unknown";
  const ok = status === "operational";
  return (
    <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${ok ? "bg-green-50 text-green-700 border-green-100" : "bg-red-50 text-red-700 border-red-100"}`}>
      <span className={`h-2 w-2 rounded-full ${ok ? "bg-green-500" : "bg-red-500"}`} />
      <span className="font-medium">System {ok ? "operational" : "degraded"}</span>
      {health?.utc && (
        <span className="text-muted-foreground">· {new Date(health.utc).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
      )}
    </div>
  );
}
