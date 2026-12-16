export type Ats = 'greenhouse' | 'lever' | 'ashby';

/** One job posting, already mapped from the board's own shape. */
export interface Posting {
  ats: Ats;
  slug: string;
  jobId: string;
  title: string;
  url: string;
  /** ISO date-time, when the board gives one. */
  publishedAt: string | null;
  department: string | null;
  team: string | null;
  locations: string[];
  remote: boolean | null;
  workplaceType: string | null;
  employmentType: string | null;
  compensation: string | null;
  /** Plain text. Contact details are removed later, before saving. */
  descriptionText: string | null;
}

export interface BoardResult {
  ats: Ats;
  slug: string;
  companyName: string;
  postings: Posting[];
}

export function slugToName(slug: string): string {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function isoOrNull(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(v).toISOString();
  if (typeof v === 'string' && v.trim()) {
    const t = Date.parse(v);
    if (Number.isFinite(t)) return new Date(t).toISOString();
  }
  return null;
}

export function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}
