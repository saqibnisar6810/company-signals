import type { Ats } from './types.js';

export interface BoardRef {
  ats: Ats;
  slug: string;
  region?: 'global' | 'eu';
}

const SLUG = /^[a-z0-9][a-z0-9._-]{0,99}$/i;
// First path segments on the board hosts that are pages, not companies.
const NOT_SLUGS = new Set(['embed', 'v1', 'jobs', 'api', 'static', 'assets', 'favicon.ico', 'robots.txt', 'sitemap.xml', 'search', 'login', 'apply', 'images', 'js', 'css', 'job_board', 'boards', 'include', 'oauth', 'users', 'unsubscribe']);

/** Finds the company board in a job board link. Returns null for anything else. */
export function boardFromUrl(raw: string): BoardRef | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const first = url.pathname.split('/').filter(Boolean)[0];
  let ats: Ats;
  let slug: string | null | undefined;
  let region: 'global' | 'eu' | undefined;
  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io' || host === 'job-boards.eu.greenhouse.io' || host === 'boards.eu.greenhouse.io') {
    // The EU boards have their own API host, which the reader does not cover yet.
    if (host.includes('.eu.')) return null;
    ats = 'greenhouse';
    slug = first === 'embed' || !first ? url.searchParams.get('for') : first;
  } else if (host === 'jobs.lever.co' || host === 'jobs.eu.lever.co') {
    ats = 'lever';
    slug = first;
    region = host.includes('.eu.') ? 'eu' : 'global';
  } else if (host === 'jobs.ashbyhq.com') {
    ats = 'ashby';
    slug = first;
  } else {
    return null;
  }
  if (!slug) return null;
  try {
    slug = decodeURIComponent(slug).trim();
  } catch {
    return null;
  }
  if (ats !== 'ashby') slug = slug.toLowerCase();
  if (!SLUG.test(slug) || NOT_SLUGS.has(slug.toLowerCase())) return null;
  return region ? { ats, slug, region } : { ats, slug };
}

