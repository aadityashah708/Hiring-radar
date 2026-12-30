import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Clock, Link as LinkIcon, MapPin, ChevronLeft } from "lucide-react";

async function apiFetch(path: string) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) throw new Error(`API responded ${res.status}`);
  return res.json();
}

function freshness(postedAt: string, estimated: boolean) {
  const days = (Date.now() - Date.parse(postedAt)) / 864e5;
  if (days < 1) return { label: "Posted today", color: "bg-green-500", estimated };
  if (days < 3) return { label: "Posted a few days ago", color: "bg-brand-500", estimated };
  if (days < 7) return { label: "Posted this week", color: "bg-blue-500", estimated };
  return { label: `Posted ${Math.floor(days)} days ago`, color: "bg-slate-400", estimated };
}

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const jobId = Number(id);

  let job: any = null;
  let error: string | null = null;

  try {
    const res = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
    if (res.status === 404) notFound();
    if (!res.ok) throw new Error("failed to load job");
    const body = await res.json();
    job = body.job;
  } catch (e) {
    if (e instanceof Error && e.message === "NEXT_NOT_FOUND") throw e;
    error = String(e);
  }

  if (error || !job) return (
    <div className="max-w-3xl mx-auto px-4 py-12 text-center">
      <h1 className="text-2xl font-bold">{error ? "Error loading job" : "Job not found"}</h1>
      <p className="text-muted-foreground mt-2">{error ?? "The job you requested does not exist."}</p>
      <Link href="/" className="mt-4 inline-block underline underline-offset-4 text-sm text-brand-600 hover:text-brand-700">Back to jobs</Link>
    </div>
  );

  const { label, color, estimated } = freshness(job.postedAt, job.postedAtEstimated);

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <nav className="mb-6">
        <Link href="/" className="text-sm text-brand-600 hover:underline flex items-center gap-1">
          <ChevronLeft className="h-3 w-3" /> Back to jobs
        </Link>
      </nav>

      <article className="rounded-lg border border-input bg-card p-6">
        <div className="flex items-center gap-1.5 mb-3">
          <Dot className={`w-2 h-2 rounded-full ${color}`} />
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
          {job.postedAtEstimated && <span className="text-xs text-muted-foreground">est. date</span>}
          <span className="ml-auto text-xs text-muted-foreground">Score: {job.relevance_score}</span>
        </div>

        <h1 className="text-2xl font-bold mb-2">{job.title ?? "Untitled role"}</h1>

        <div className="flex flex-wrap gap-4 mb-4">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Company</span>
            <span className="font-medium">{job.company ?? "Not disclosed"}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Location</span>
            <span className="font-medium">{job.location ?? "Not specified"}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Work mode</span>
            <span className="font-medium">{job.workMode ?? "Not specified"}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Experience</span>
            <span className="font-medium">{job.experience ?? "Not specified"}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Salary</span>
            <span className="font-medium">{job.salary ?? "Not specified"}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Posted</span>
            <span className="font-medium">{new Date(job.postedAt).toLocaleDateString()}</span>
          </div>
        </div>

        {job.category.length > 0 && (
          <div className="mb-6">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Categories</h3>
            <div className="flex flex-wrap gap-2">
              {job.category.map((c: string) => (
                <span key={c} className="rounded-md bg-brand-50 px-2.5 py-0.5 text-xs text-brand-700">{c}</span>
              ))}
            </div>
          </div>
        )}

        <div className="mb-6">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Actions</h3>
          <div className="flex gap-3">
            <Link href={job.postUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg border border-input px-4 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted transition">
              <LinkIcon className="h-3.5 w-3.5" /> View original post on Hacker News
            </Link>
            {job.applicationUrl && (
              <a href={job.applicationUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-transparent bg-brand-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-brand-700 transition">
                Apply
              </a>
            )}
          </div>
        </div>

        {job.applicationUrl && (
          <div className="mb-6 p-3 rounded-lg bg-muted/50 border border-muted/20 text-sm">
            <p className="font-medium mb-1">Application URL</p>
            <a href={job.applicationUrl} target="_blank" rel="noopener noreferrer" className="text-brand-600 underline break-all">{job.applicationUrl}</a>
          </div>
        )}

        <div className="border-t border-muted/40 pt-6">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Source info</h3>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-muted/20">
              <tr>
                <td className="py-2 w-1/3 text-muted-foreground">Source</td>
                <td className="py-2">{job.source}</td>
              </tr>
              <tr>
                <td className="py-2 w-1/3 text-muted-foreground">Discovered</td>
                <td className="py-2">{new Date(job.discoveredAt).toLocaleString()}</td>
              </tr>
              <tr>
                <td className="py-2 w-1/3 text-muted-foreground">Original post ID</td>
                <td className="py-2 font-mono text-xs">{job.postId}</td>
              </tr>
              <tr>
                <td className="py-2 w-1/3 text-muted-foreground">Posted at (original)</td>
                <td className="py-2">{job.postedAt} {job.postedAtEstimated ? "(estimated)" : ""}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
    </div>
  );
}

function Dot({ className = "" }: { className?: string }) {
  return <span className={`w-2 h-2 rounded-full ${className}`} />;
}
