import { htmlToText, type HttpClient } from '@company-signals/core';
import { isoOrNull, slugToName, str, type BoardResult, type Posting } from './types.js';

// Public Job Board API: https://developers.greenhouse.io/job-board.html (GET needs no key).
const BASE = 'https://boards-api.greenhouse.io/v1/boards';

interface GhJob {
  id: number;
  title?: string;
  absolute_url?: string;
  updated_at?: string;
  first_published?: string;
  location?: { name?: string };
  offices?: Array<{ name?: string; location?: string | null }>;
  departments?: Array<{ name?: string }>;
  content?: string;
  metadata?: Array<{ name?: string; value?: unknown }> | null;
}

/** knownName skips the second call for the board's display name, for callers that cached it. */
export async function fetchGreenhouse(http: HttpClient, slug: string, withContent: boolean, knownName?: string): Promise<BoardResult | null> {
  const enc = encodeURIComponent(slug);
  const jobs = await http.getJson<{ jobs?: GhJob[] }>(`${BASE}/${enc}/jobs${withContent ? '?content=true' : ''}`);
  if (!jobs || !Array.isArray(jobs.jobs)) return null;
  const board = knownName ? { name: knownName } : await http.getJson<{ name?: string }>(`${BASE}/${enc}`).catch(() => null);
  return {
    ats: 'greenhouse',
    slug,
    companyName: str(board?.name) ?? slugToName(slug),
    postings: jobs.jobs.map((j) => mapGreenhouseJob(slug, j)),
  };
}

export function mapGreenhouseJob(slug: string, j: GhJob): Posting {
  const loc = str(j.location?.name);
  const offices = (j.offices ?? []).map((o) => str(o.location) ?? str(o.name)).filter((x): x is string => !!x);
  const locations = [...new Set([loc, ...offices].filter((x): x is string => !!x))];
  const remote = locations.length ? locations.some((l) => /remote/i.test(l)) : null;
  return {
    ats: 'greenhouse',
    slug,
    jobId: String(j.id),
    title: str(j.title) ?? 'Untitled role',
    url: str(j.absolute_url) ?? `https://job-boards.greenhouse.io/${slug}/jobs/${j.id}`,
    publishedAt: isoOrNull(j.first_published) ?? isoOrNull(j.updated_at),
    department: str(j.departments?.[0]?.name),
    team: null,
    locations,
    remote,
    workplaceType: remote ? 'remote' : null,
    employmentType: metaValue(j.metadata, /employment type|job type/i),
    compensation: metaValue(j.metadata, /salary|compensation|pay range/i),
    descriptionText: j.content ? htmlToText(j.content) : null,
  };
}

function metaValue(meta: GhJob['metadata'], name: RegExp): string | null {
  const m = (meta ?? []).find((x) => x.name && name.test(x.name));
  if (!m) return null;
  if (typeof m.value === 'string') return str(m.value);
  if (Array.isArray(m.value)) return m.value.filter((v) => typeof v === 'string').join(', ') || null;
  return null;
}
