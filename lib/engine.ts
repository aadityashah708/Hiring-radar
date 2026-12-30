import crypto from "node:crypto";
import { CASE_SENSITIVE, CATEGORIES, NEGATIVE, NON_TECH, POSITIVE_STRONG, SCORES as S, TITLE_RE } from "./rules";

export const normalize = (t: string) => t.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const cache = new Map<string, RegExp>();
export function has(text: string, term: string): boolean {
  let re = cache.get(term);
  if (!re) { re = new RegExp(`(?<![\\w])${esc(term)}(?![\\w])`, CASE_SENSITIVE.has(term) ? "" : "i"); cache.set(term, re); }
  return re.test(text);
}

const NOT_COMPANY = new Set(["Who", "We", "Everyone", "Anyone", "Company", "Startup", "Our", "The", "Remote", "Onsite", "Hybrid", "Full-Time", "Full Time", "Part-Time", "Part Time", "Contract", "Freelance"]);
const COMPANY_RES = [/@(\w{2,})\s+is\s+(?:now\s+)?hiring/i, /\b([A-Z][\w&.-]+(?: [A-Z][\w&.-]+)?) is (?:now )?hiring/, /\bjoin ([A-Z][\w&.-]+(?: [A-Z][\w&.-]+)?)/, /\bat ([A-Z][\w&.-]+(?: [A-Z][\w&.-]+)?)/, /^\s*([A-Z][A-Za-z0-9&.'-]+(?:\s+[A-Z][A-Za-z0-9&.'-]+){0,4})\s*[\|/\u2013-]\s*\S/];
const SALARY_RE = /(?:[$€£₹])\s?\d[\d,.]*\s?[kKmM]?(?:\s?(?:-|–|to)\s?[$€£₹]?\s?\d[\d,.]*\s?[kK]?)?(?:\s?\/\s?(?:yr|year|hr|hour|month|mo))?/;

// Role words need a modifier (seniority or domain term) so bare nouns like "engineers" aren't titles.
const MODIFIER_RE = /\b(?:senior|sr\.?|junior|jr\.?|lead|staff|principal|founding|head|ai|ml|machine learning|full[- ]?stack|front[- ]?end|back[- ]?end|mobile|android|ios|devops|cloud|data|software|qa|security|blockchain|platform|llm|nlp|react|python|node|sre|engineering)\b/i;

export function extract(raw: string) {
  const text = normalize(raw);
  const titleRaw = text.match(TITLE_RE)?.[0] ?? null;
  const title = titleRaw && MODIFIER_RE.test(titleRaw) ? titleRaw : null;
  let company: string | null = null;
  for (const re of COMPANY_RES) { const m = text.match(re); if (m && !NOT_COMPANY.has(m[1])) { company = m[1]; break; } }
  const loc = text.match(/(?:📍|[Ll]ocation:|[Bb]ased in)\s*([A-Z][A-Za-z]*(?:,? [A-Z][A-Za-z]*){0,2})/)?.[1] ?? null;
  const urls = (text.match(/https?:\/\/[^\s)>\]]+/g) ?? []).map((u) => u.replace(/[.,;!?]+$/, ""))
    .filter((u) => { try { return !/^(www\.)?(x|twitter)\.com$/.test(new URL(u).hostname); } catch { return false; } });
  const workMode = /\bhybrid\b/i.test(text) ? "hybrid" : /\bremote\b/i.test(text) ? "remote" : /\b(on[- ]?site|in[- ]office)\b/i.test(text) ? "onsite" : null;
  const experience = /\bintern(ship)?s?\b/i.test(text) ? "internship" : /\b(junior|jr\.?|entry[- ]level)\b/i.test(text) ? "junior"
    : /\bmid[- ]?(level)?\b/i.test(text) ? "mid" : /\b(senior|sr\.?|staff|principal|lead)\b/i.test(text) ? "senior" : null;
  return { title, company, location: loc && !/^remote$/i.test(loc) ? loc : null, workMode, experience, salary: text.match(SALARY_RE)?.[0].trim() ?? null, applicationUrl: urls[0] ?? null };
}

export function classify(text: string, cats = CATEGORIES) {
  const categories: string[] = [], matched: string[] = [];
  for (const [c, terms] of Object.entries(cats)) { const m = terms.filter((t) => has(text, t)); if (m.length) { categories.push(c); matched.push(...m); } }
  return { categories, matched };
}

export function evaluate(raw: string, minScore = 55, cats = CATEGORIES) {
  const text = normalize(raw);
  const reasons: string[] = [], rejections: string[] = [];
  let score = 0;
  const strong = POSITIVE_STRONG.filter((p) => has(text, p));
  const weak = has(text, "hiring");
  const ex = extract(text);
  const { categories, matched } = classify(text, cats);
  if (strong.length) { score += S.hiring; reasons.push(`hiring phrase "${strong[0]}" (+${S.hiring})`); }
  else if (weak) { score += S.weakHiring; reasons.push(`bare "hiring" (+${S.weakHiring})`); }
  if (ex.title) { score += S.title; reasons.push(`technical title "${ex.title}" (+${S.title})`); }
  if (categories.length) { score += S.tech; reasons.push(`technology: ${categories.join(", ")} (+${S.tech})`); }
  if (ex.workMode === "remote") { score += S.remote; reasons.push(`remote (+${S.remote})`); }
  if (ex.applicationUrl) { score += S.link; reasons.push(`application link (+${S.link})`); }
  if (ex.company) { score += S.company; reasons.push(`company "${ex.company}" (+${S.company})`); }
  const neg = NEGATIVE.filter((p) => has(text, p));
  if (neg.length) { score += S.negative; rejections.push(`negative context "${neg[0]}" (${S.negative})`); }
  if (!ex.title && !categories.length && NON_TECH.some((p) => has(text, p))) { score += S.nonTech; rejections.push(`non-technical position (${S.nonTech})`); }
  // Posts in a hiring thread show intent implicitly: a technical title or tech match is enough signal.
  const hiringSignal = strong.length > 0 || !!ex.title || !!categories.length;
  if (!hiringSignal) rejections.push("no hiring-intent signal");
  if (score < minScore) rejections.push(`score ${score} below minimum ${minScore}`);
  const accepted = hiringSignal && score >= minScore;
  return { accepted, score, reasons, rejections, matched, categories };
}

const stripped = (t: string) => t.toLowerCase().replace(/https?:\/\/\S+/g, " ").replace(/@\w+/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
export const fingerprint = (t: string) => crypto.createHash("sha1").update(stripped(t)).digest("hex");
export function matchLocations(text: string, targets: string[]): string[] {
  if (!targets.length) return [];
  const lower = text.toLowerCase();
  return targets.filter((t) => lower.includes(t.toLowerCase().trim()));
}

export function jaccard(a: string, b: string): number {
  const sh = (t: string) => { const w = stripped(t).split(" "); const s = new Set<string>(); for (let i = 0; i + 3 <= w.length; i++) s.add(w.slice(i, i + 3).join(" ")); return s; };
  const A = sh(a), B = sh(b); if (!A.size || !B.size) return 0;
  let n = 0; for (const x of A) if (B.has(x)) n++;
  return n / (A.size + B.size - n);
}
