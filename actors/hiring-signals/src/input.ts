import { z } from 'zod';
import type { Ats } from '@company-signals/ats';

export const Input = z.object({
  companies: z.array(z.string().trim().min(1)).min(1, 'Add at least one company').max(1000),
  keywords: z.array(z.string().trim().min(1)).default([]),
  departments: z.array(z.string().trim().min(1)).default([]),
  locations: z.array(z.string().trim().min(1)).default([]),
  remoteOnly: z.boolean().default(false),
  postedWithinDays: z.number().int().min(0).max(3650).default(0),
  output: z.enum(['postings', 'summaries', 'both']).default('postings'),
  onlyNew: z.boolean().default(false),
  stateKey: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9\-_.]{1,100}$/, 'Use letters, numbers, dots, dashes or underscores')
    .default('default'),
  includeDescription: z.boolean().default(false),
  maxPostingsPerCompany: z.number().int().min(0).max(10_000).default(0),
});
export type Input = z.infer<typeof Input>;

export type CompanyRef =
  | { kind: 'board'; ats: Ats; slug: string; region: 'global' | 'eu'; raw: string }
  | { kind: 'auto'; slug: string; raw: string }
  | { kind: 'invalid'; raw: string; reason: string };

const SLUG = /^[a-z0-9][a-z0-9._-]{0,99}$/i;

/**
 * Accepts:
 *  - job board links: boards.greenhouse.io/acme, job-boards.greenhouse.io/acme,
 *    jobs.lever.co/acme, jobs.eu.lever.co/acme, jobs.ashbyhq.com/acme
 *  - "greenhouse:acme", "lever:acme", "ashby:acme"
 *  - a bare board name "acme" (tries Greenhouse, then Lever, then Ashby)
 */
export function parseCompanyRef(raw: string): CompanyRef {
  const s = raw.trim();
  const prefixed = /^(greenhouse|lever|ashby)\s*:\s*(.+)$/i.exec(s);
  if (prefixed) {
    const ats = prefixed[1]!.toLowerCase() as Ats;
    const slug = prefixed[2]!.trim();
    return SLUG.test(slug) ? { kind: 'board', ats, slug, region: 'global', raw } : { kind: 'invalid', raw, reason: 'Board name has unexpected characters' };
  }
  if (/^https?:\/\//i.test(s) || /^[a-z0-9.-]+\.[a-z]{2,}\//i.test(s)) {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    } catch {
      return { kind: 'invalid', raw, reason: 'Not a valid link' };
    }
    const host = url.hostname.toLowerCase();
    const parts = url.pathname.split('/').filter(Boolean);
    let ats: Ats | null = null;
    let slug: string | undefined;
    let region: 'global' | 'eu' = 'global';
    if (host === 'boards-api.greenhouse.io' && parts[0] === 'v1' && parts[1] === 'boards') {
      ats = 'greenhouse';
      slug = parts[2];
    } else if (/(^|\.)greenhouse\.io$/.test(host)) {
      ats = 'greenhouse';
      slug = url.searchParams.get('for') ?? parts[0];
      if (slug === 'embed') slug = url.searchParams.get('for') ?? undefined;
    } else if (host === 'jobs.lever.co' || host === 'jobs.eu.lever.co') {
      ats = 'lever';
      slug = parts[0];
      region = host.includes('.eu.') ? 'eu' : 'global';
    } else if (host === 'jobs.ashbyhq.com') {
      ats = 'ashby';
      slug = parts[0];
    }
    if (!ats) return { kind: 'invalid', raw, reason: 'Only Greenhouse, Lever and Ashby job board links are supported' };
    if (!slug || !SLUG.test(slug)) return { kind: 'invalid', raw, reason: 'Could not find the board name in the link' };
    return { kind: 'board', ats, slug, region, raw };
  }
  if (SLUG.test(s)) return { kind: 'auto', slug: s, raw };
  return { kind: 'invalid', raw, reason: 'Use a job board link, "greenhouse:name", or a board name' };
}
