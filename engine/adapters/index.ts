import { SourceUnavailable, type RawPost } from "../../lib/types";

export interface SourceAdapter { name: string; minIntervalMs: number; fetch(limit: number): Promise<RawPost[]> }

/** X has no verified permitted unauthenticated search route (search needs a login). Fails loudly, never fabricates posts. */
export class XPublicSearchAdapter implements SourceAdapter {
  name = "x"; minIntervalMs = 15 * 60_000;
  async fetch(): Promise<RawPost[]> {
    throw new SourceUnavailable("X keyword search requires a logged-in session; no permitted unauthenticated method is implemented");
  }
}

const decode = (s: string) => s.replace(/&#x2F;/g, "/").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export const stripHtml = (h: string) => decode(h.replace(/<a href="([^"]+)"[^>]*>[^<]*<\/a>/g, " $1 ").replace(/<(p|br)\s*\/?>/g, "\n").replace(/<[^>]+>/g, "")).trim();
const getJson = async (url: string) => { const r = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "hiring-radar/0.1 (local)" } }); if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`); return r.json() as Promise<any>; };

/** Monthly "Ask HN: Who is hiring?" thread via the public HN Algolia API. */
export class HackerNewsHiringAdapter implements SourceAdapter {
  name = "hackernews"; minIntervalMs = 10 * 60_000;
  async fetch(limit: number): Promise<RawPost[]> {
    const base = "https://hn.algolia.com/api/v1/search_by_date";
    const t = await getJson(`${base}?tags=story,author_whoishiring&hitsPerPage=5`);
    const thread = t.hits.find((h: any) => /who is hiring\?/i.test(h.title));
    if (!thread) throw new Error("no 'Who is hiring?' thread found");
    const c = await getJson(`${base}?tags=comment,story_${thread.objectID}&hitsPerPage=${Math.min(limit, 1000)}`);
    return c.hits.filter((h: any) => h.comment_text && String(h.parent_id) === String(thread.objectID)).map((h: any): RawPost => ({
      source: "hackernews", postId: String(h.objectID), postUrl: `https://news.ycombinator.com/item?id=${h.objectID}`,
      author: h.author, text: stripHtml(h.comment_text), postedAt: new Date(h.created_at_i * 1000).toISOString(),
    }));
  }
}
