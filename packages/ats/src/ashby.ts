import type { HttpClient } from '@company-signals/core';
import { isoOrNull, slugToName, str, type BoardResult, type Posting } from './types.js';

// Public Job Postings API: https://developers.ashbyhq.com/docs/public-job-posting-api
const BASE = 'https://api.ashbyhq.com/posting-api/job-board';

interface AshbyJob {
  id: string;
  title?: string;
  department?: string;
  team?: string;
  employmentType?: string;
  location?: string;
  secondaryLocations?: Array<{ location?: string }>;
  publishedAt?: string;
  isListed?: boolean;
  isRemote?: boolean;
  workplaceType?: string | null;
  jobUrl?: string;
  descriptionPlain?: string;
  compensation?: { compensationTierSummary?: string | null; scrapeableCompensationSalarySummary?: string | null };
}

export async function fetchAshby(http: HttpClient, slug: string): Promise<BoardResult | null> {
  const res = await http.getJson<{ jobs?: AshbyJob[] }>(`${BASE}/${encodeURIComponent(slug)}?includeCompensation=true`);
  if (!res || !Array.isArray(res.jobs)) return null;
  return {
    ats: 'ashby',
    slug,
    companyName: slugToName(slug),
    postings: res.jobs.filter((j) => j.isListed !== false).map((j) => mapAshbyJob(slug, j)),
  };
}

export function mapAshbyJob(slug: string, j: AshbyJob): Posting {
  const locations = [
    ...new Set([str(j.location), ...(j.secondaryLocations ?? []).map((s) => str(s.location))].filter((x): x is string => !!x)),
  ];
  const wt = str(j.workplaceType);
  return {
    ats: 'ashby',
    slug,
    jobId: j.id,
    title: str(j.title) ?? 'Untitled role',
    url: str(j.jobUrl) ?? `https://jobs.ashbyhq.com/${slug}/${j.id}`,
    publishedAt: isoOrNull(j.publishedAt),
    department: str(j.department),
    team: str(j.team),
    locations,
    remote: typeof j.isRemote === 'boolean' ? j.isRemote : wt ? /remote/i.test(wt) : null,
    workplaceType: wt ? wt.toLowerCase() : null,
    employmentType: str(j.employmentType),
    compensation: str(j.compensation?.scrapeableCompensationSalarySummary) ?? str(j.compensation?.compensationTierSummary),
    descriptionText: str(j.descriptionPlain),
  };
}
