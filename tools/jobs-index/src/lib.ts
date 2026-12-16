import { boardFromUrl, companyKey, MAX_MISSES, postedDay, addDays, type Ats, type BoardRef, type IndexCompany, type IndexJob, type IndexMeta } from '@company-signals/ats';

export { boardFromUrl, type BoardRef };
const SLUG = /^[a-z0-9][a-z0-9._-]{0,99}$/i;

/** "greenhouse:acme", "lever-eu:acme" */
export function boardFromSeed(s: string): BoardRef | null {
  const m = /^(greenhouse|lever|lever-eu|ashby):(.+)$/i.exec(s.trim());
  if (!m) return null;
  const kind = m[1]!.toLowerCase();
  const slug = m[2]!.trim();
  if (!SLUG.test(slug)) return null;
  if (kind === 'lever-eu') return { ats: 'lever', slug: slug.toLowerCase(), region: 'eu' };
  return { ats: kind as Ats, slug: kind === 'ashby' ? slug : slug.toLowerCase() };
}

/** Reads Common Crawl index lines ({"url": ...} per line) and returns the distinct boards. */
export function boardsFromCdx(text: string): BoardRef[] {
  const out = new Map<string, BoardRef>();
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let url: unknown;
    try {
      url = (JSON.parse(line) as { url?: unknown }).url;
    } catch {
      continue;
    }
    if (typeof url !== 'string') continue;
    const b = boardFromUrl(url);
    if (b) out.set(companyKey(b.ats, b.slug), b);
  }
  return [...out.values()];
}

/** Boards found that the list does not have yet. */
export function newCandidates(found: Iterable<BoardRef>, companies: IndexCompany[]): BoardRef[] {
  const known = new Set(companies.map((c) => companyKey(c.ats, c.slug)));
  const out = new Map<string, BoardRef>();
  for (const b of found) {
    const k = companyKey(b.ats, b.slug);
    if (!known.has(k)) out.set(k, b);
  }
  return [...out.values()];
}

/**
 * Boards to check today: every board that had jobs last time, plus boards with none
 * that were last checked a week or more ago (they rarely change). Dropped boards are skipped.
 */
export function dueForRefresh(companies: IndexCompany[], today: string): IndexCompany[] {
  const weekAgo = addDays(today, -7);
  return companies.filter((c) => c.misses < MAX_MISSES && (c.jobs > 0 || !c.checked || c.checked <= weekAgo));
}

/** Updates a company after a check. null board = not found. */
export function afterCheck(c: IndexCompany, result: { jobs: number; name?: string } | null, today: string): IndexCompany {
  if (!result) return { ...c, misses: c.misses + 1 };
  return { ...c, name: result.name ?? c.name, jobs: result.jobs, checked: today, misses: 0 };
}

export function countByAts(companies: Array<{ ats: Ats }>): Record<Ats, number> {
  const out: Record<Ats, number> = { greenhouse: 0, lever: 0, ashby: 0 };
  for (const c of companies) out[c.ats]++;
  return out;
}

export interface RefreshStats {
  checked: number;
  found: number;
  notFound: number;
  failed: number;
  failures: string[];
  seconds: number;
}

export function summaryMarkdown(meta: IndexMeta, stats: RefreshStats, jobs: IndexJob[], today: string, bytes: number): string {
  const within = (n: number) => jobs.filter((j) => postedDay(j) >= addDays(today, -(n - 1))).length;
  const top = new Map<string, number>();
  for (const j of jobs) top.set(j.c, (top.get(j.c) ?? 0) + 1);
  const topList = [...top.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const withPay = jobs.filter((j) => j.p).length;
  const remote = jobs.filter((j) => j.r).length;
  const pct = (n: number) => (jobs.length ? `${Math.round((n / jobs.length) * 100)}%` : '0%');
  return [
    `## Jobs index ${meta.build}`,
    '',
    `| | |`,
    `|---|---|`,
    `| Companies with a board | ${meta.companies} (Greenhouse ${meta.companiesByAts.greenhouse}, Lever ${meta.companiesByAts.lever}, Ashby ${meta.companiesByAts.ashby}) |`,
    `| Boards checked today | ${stats.checked} (found ${stats.found}, gone ${stats.notFound}, failed ${stats.failed}) |`,
    `| Open jobs | ${jobs.length} |`,
    `| Posted today / last 7 days / last 30 days | ${within(1)} / ${within(7)} / ${within(30)} |`,
    `| With pay shown / remote | ${pct(withPay)} / ${pct(remote)} |`,
    `| Parts / size (gzip) | ${meta.parts.length} / ${(bytes / 1_048_576).toFixed(1)} MB |`,
    `| Time | ${Math.round(stats.seconds / 60)} min |`,
    '',
    `Most jobs: ${topList.map(([c, n]) => `${c} ${n}`).join(', ')}`,
    stats.failures.length ? `\nFirst failures:\n${stats.failures.slice(0, 10).map((f) => `- ${f}`).join('\n')}` : '',
  ].join('\n');
}
