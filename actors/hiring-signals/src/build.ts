import { redactContactDetails, stableId, toCompanyDomain, truncate, type SignalRecord } from '@company-signals/core';
import type { Input } from './input.js';
import type { BoardResult, Posting } from '@company-signals/ats';

const SOURCE_PAGES: Record<Posting['ats'], { name: string; url: string }> = {
  greenhouse: { name: 'Greenhouse Job Board API', url: 'https://developers.greenhouse.io/job-board.html' },
  lever: { name: 'Lever Postings API', url: 'https://github.com/lever/postings-api' },
  ashby: { name: 'Ashby Job Postings API', url: 'https://developers.ashbyhq.com/docs/public-job-posting-api' },
};

const DAY = 86_400_000;

export function matchesFilters(p: Posting, input: Input, now: number): boolean {
  const lc = (s: string | null) => (s ?? '').toLowerCase();
  if (input.keywords.length && !input.keywords.some((k) => lc(p.title).includes(k.toLowerCase()))) return false;
  if (
    input.departments.length &&
    !input.departments.some((d) => lc(p.department).includes(d.toLowerCase()) || lc(p.team).includes(d.toLowerCase()))
  )
    return false;
  if (input.locations.length && !input.locations.some((l) => p.locations.some((pl) => lc(pl).includes(l.toLowerCase()))))
    return false;
  if (input.remoteOnly && p.remote !== true) return false;
  if (input.postedWithinDays > 0) {
    if (!p.publishedAt) return false;
    if (now - Date.parse(p.publishedAt) > input.postedWithinDays * DAY) return false;
  }
  return true;
}

export function postingRecordId(p: Posting): string {
  return stableId('hiring', p.ats, p.slug, p.jobId);
}

export function companyDomain(board: BoardResult): string | null {
  // Greenhouse links often point at the company's own careers page; Lever and Ashby never do.
  for (const p of board.postings) {
    const d = toCompanyDomain(p.url);
    if (d) return d;
  }
  return null;
}

export function toPostingRecord(
  board: BoardResult,
  p: Posting,
  opts: { observedAt: string; isNew: boolean; includeDescription: boolean; domain: string | null },
): SignalRecord {
  return {
    recordId: postingRecordId(p),
    signalType: 'hiring',
    company: {
      name: board.companyName,
      domain: opts.domain,
      sourceCompanyId: `${p.ats}:${p.slug}`,
      country: null,
    },
    title: p.title,
    url: p.url,
    eventDate: p.publishedAt,
    observedAt: opts.observedAt,
    isNew: opts.isNew,
    source: SOURCE_PAGES[p.ats],
    details: {
      recordKind: 'posting',
      ats: p.ats,
      jobId: p.jobId,
      department: p.department,
      team: p.team,
      location: p.locations[0] ?? null,
      allLocations: p.locations,
      remote: p.remote,
      workplaceType: p.workplaceType,
      employmentType: p.employmentType,
      compensation: p.compensation,
      description:
        opts.includeDescription && p.descriptionText ? truncate(redactContactDetails(p.descriptionText), 8000) : null,
    },
  };
}

/** One row per company: how much and where it is hiring. Counts use the filtered postings. */
export function toSummaryRecord(
  board: BoardResult,
  postings: Posting[],
  opts: { observedAt: string; now: number; newCount: number; domain: string | null },
): SignalRecord {
  const ages = postings.map((p) => (p.publishedAt ? opts.now - Date.parse(p.publishedAt) : Infinity));
  const top = (vals: Array<string | null>, n: number) => {
    const counts = new Map<string, number>();
    for (const v of vals) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, n)
      .map(([k, c]) => `${k} (${c})`);
  };
  const latest = postings
    .map((p) => p.publishedAt)
    .filter((x): x is string => !!x)
    .sort()
    .at(-1) ?? null;
  const remoteKnown = postings.filter((p) => p.remote !== null);
  const day = opts.observedAt.slice(0, 10);
  return {
    recordId: stableId('hiring-summary', board.ats, board.slug, day),
    signalType: 'hiring',
    company: { name: board.companyName, domain: opts.domain, sourceCompanyId: `${board.ats}:${board.slug}`, country: null },
    title: `${board.companyName}: ${postings.length} open role${postings.length === 1 ? '' : 's'}`,
    url: boardUrl(board),
    eventDate: latest,
    observedAt: opts.observedAt,
    isNew: opts.newCount > 0,
    source: SOURCE_PAGES[board.ats],
    details: {
      recordKind: 'company_summary',
      ats: board.ats,
      openRoles: postings.length,
      newSinceLastRun: opts.newCount,
      postedLast7Days: ages.filter((a) => a <= 7 * DAY).length,
      postedLast30Days: ages.filter((a) => a <= 30 * DAY).length,
      remoteShare: remoteKnown.length ? Math.round((remoteKnown.filter((p) => p.remote).length / remoteKnown.length) * 100) / 100 : null,
      topDepartments: top(postings.map((p) => p.department ?? p.team), 5),
      topLocations: top(postings.map((p) => p.locations[0] ?? null), 5),
      latestPostingAt: latest,
    },
  };
}

export function boardUrl(b: Pick<BoardResult, 'ats' | 'slug'>): string {
  switch (b.ats) {
    case 'greenhouse':
      return `https://job-boards.greenhouse.io/${b.slug}`;
    case 'lever':
      return `https://jobs.lever.co/${b.slug}`;
    case 'ashby':
      return `https://jobs.ashbyhq.com/${b.slug}`;
  }
}
