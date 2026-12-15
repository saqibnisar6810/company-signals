import type { HttpClient } from '@company-signals/core';
import { isoOrNull, slugToName, str, type BoardResult, type Posting } from './types.js';

// Public Postings API: https://github.com/lever/postings-api
const HOSTS = { global: 'https://api.lever.co', eu: 'https://api.eu.lever.co' } as const;

interface LeverPosting {
  id: string;
  text?: string;
  hostedUrl?: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { team?: string; department?: string; location?: string; commitment?: string; allLocations?: string[] };
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
  descriptionPlain?: string;
  additionalPlain?: string;
}

export async function fetchLever(http: HttpClient, slug: string, region: keyof typeof HOSTS = 'global'): Promise<BoardResult | null> {
  const out: LeverPosting[] = [];
  const pageSize = 100;
  // The API pages with skip/limit; stop on a short page. Hard stop at 50 pages.
  for (let page = 0; page < 50; page++) {
    const url = `${HOSTS[region]}/v0/postings/${encodeURIComponent(slug)}?mode=json&skip=${page * pageSize}&limit=${pageSize}`;
    const batch = await http.getJson<LeverPosting[]>(url);
    if (batch === null) return page === 0 ? null : { ats: 'lever', slug, companyName: slugToName(slug), postings: out.map((p) => mapLeverPosting(slug, p)) };
    if (!Array.isArray(batch)) return null;
    out.push(...batch);
    if (batch.length < pageSize) break;
  }
  return { ats: 'lever', slug, companyName: slugToName(slug), postings: out.map((p) => mapLeverPosting(slug, p)) };
}

export function mapLeverPosting(slug: string, p: LeverPosting): Posting {
  const c = p.categories ?? {};
  const locations = [...new Set([str(c.location), ...(c.allLocations ?? []).map(str)].filter((x): x is string => !!x))];
  const wt = str(p.workplaceType);
  const remote = wt ? wt === 'remote' : locations.length ? locations.some((l) => /remote/i.test(l)) : null;
  return {
    ats: 'lever',
    slug,
    jobId: p.id,
    title: str(p.text) ?? 'Untitled role',
    url: str(p.hostedUrl) ?? `https://jobs.lever.co/${slug}/${p.id}`,
    publishedAt: isoOrNull(p.createdAt),
    department: str(c.department),
    team: str(c.team),
    locations,
    remote,
    workplaceType: wt && wt !== 'unspecified' ? wt : null,
    employmentType: str(c.commitment),
    compensation: formatSalary(p.salaryRange),
    descriptionText: [str(p.descriptionPlain), str(p.additionalPlain)].filter(Boolean).join('\n\n') || null,
  };
}

function formatSalary(s: LeverPosting['salaryRange']): string | null {
  if (!s || (s.min == null && s.max == null)) return null;
  const range = [s.min, s.max].filter((n) => n != null).map((n) => n!.toLocaleString('en-US')).join(' - ');
  return [s.currency, range, s.interval].filter(Boolean).join(' ');
}
