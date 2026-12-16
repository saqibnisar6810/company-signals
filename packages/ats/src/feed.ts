import { gunzipSync, gzipSync } from 'node:zlib';
import type { Ats, Posting } from './types.js';

/**
 * The shared jobs index. The daily builder (tools/jobs-index) writes it to a key-value
 * store on Apify that anyone with its name can read, and the Jobs Feed tool reads it.
 * It holds only what the public job boards already show. Keys are short to keep each
 * part small, and parts are gzipped. Descriptions are not stored; the tool fetches
 * them live when asked.
 */
export interface IndexJob {
  /** Stable id: ats:slug:jobId */
  id: string;
  a: Ats;
  /** Board slug */
  s: string;
  /** Company name */
  c: string;
  /** Title */
  t: string;
  /** Apply URL */
  u: string;
  /** Locations */
  l: string[];
  /** Remote: true, false or null when unknown */
  r: boolean | null;
  /** Workplace type */
  w: string | null;
  /** Employment type */
  e: string | null;
  /** Department */
  d: string | null;
  /** Team */
  m: string | null;
  /** Compensation text */
  p: string | null;
  /** Posted at, ISO, when the board gives it */
  pub: string | null;
  /** First seen by the index, YYYY-MM-DD */
  f: string;
}

export interface IndexPart {
  key: string;
  /** YYYY-MM-DD posting day, or "older" for everything before the daily window. */
  day: string;
  jobs: number;
}

export interface IndexMeta {
  version: 1;
  build: string;
  updatedAt: string;
  companies: number;
  companiesByAts: Record<Ats, number>;
  jobs: number;
  /** Days that have their own parts; anything earlier is in "older" parts. */
  dailyWindowDays: number;
  parts: IndexPart[];
}

/** One company board the index tracks. */
export interface IndexCompany {
  ats: Ats;
  slug: string;
  name: string;
  region?: 'global' | 'eu';
  /** Open jobs at the last check. */
  jobs: number;
  /** YYYY-MM-DD of the last successful check. */
  checked: string | null;
  /** Consecutive checks that found no board. Dropped at MAX_MISSES. */
  misses: number;
}

export const INDEX_STORE_NAME = 'jobs-feed-index';
export const META_KEY = 'META';
export const COMPANIES_KEY = 'COMPANIES';
export const FIRST_SEEN_KEY = 'FIRST_SEEN';
/** Jobs per part. About 1 MB of JSON before gzip. */
export const PART_SIZE = 4000;
export const DAILY_WINDOW_DAYS = 45;
export const MAX_MISSES = 3;

export function jobId(ats: Ats, slug: string, id: string): string {
  return `${ats}:${slug}:${id}`;
}

export function companyKey(ats: Ats, slug: string): string {
  return `${ats}:${slug.toLowerCase()}`;
}

export function toIndexJob(p: Posting, companyName: string, firstSeen: string): IndexJob {
  return {
    id: jobId(p.ats, p.slug, p.jobId),
    a: p.ats,
    s: p.slug,
    c: companyName,
    t: p.title,
    u: p.url,
    l: p.locations,
    r: p.remote,
    w: p.workplaceType,
    e: p.employmentType,
    d: p.department,
    m: p.team,
    p: p.compensation,
    pub: p.publishedAt,
    f: firstSeen,
  };
}

/**
 * The day a job counts as posted: the board's own date, unless the index saw it earlier.
 * Greenhouse falls back to "last updated" when it has no first-published date, and an edit
 * would otherwise make an old job look new.
 */
export function postedDay(j: Pick<IndexJob, 'pub' | 'f'>): string {
  const pub = j.pub ? j.pub.slice(0, 10) : null;
  return pub && pub < j.f ? pub : j.f;
}

export function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  return isoDay(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000);
}

/** Splits jobs into parts by posting day, newest first, at most partSize each. */
export function buildParts(
  jobs: IndexJob[],
  build: string,
  today: string,
  partSize = PART_SIZE,
  windowDays = DAILY_WINDOW_DAYS,
): Array<IndexPart & { items: IndexJob[] }> {
  const oldest = addDays(today, -(windowDays - 1));
  const byDay = new Map<string, IndexJob[]>();
  for (const j of jobs) {
    const d = postedDay(j);
    const day = d >= oldest ? (d > today ? today : d) : 'older';
    let list = byDay.get(day);
    if (!list) byDay.set(day, (list = []));
    list.push(j);
  }
  const days = [...byDay.keys()].sort((a, b) => (a === 'older' ? 1 : b === 'older' ? -1 : b.localeCompare(a)));
  const out: Array<IndexPart & { items: IndexJob[] }> = [];
  for (const day of days) {
    const list = byDay.get(day)!.sort((a, b) => (b.pub ?? '').localeCompare(a.pub ?? '') || a.id.localeCompare(b.id));
    for (let i = 0, n = 0; i < list.length; i += partSize, n++) {
      const items = list.slice(i, i + partSize);
      out.push({ key: `${build}-${day}-${n}`, day, jobs: items.length, items });
    }
  }
  return out;
}

/** Parts a run needs for "posted within N days". 0 means no limit. */
export function partsFor(meta: IndexMeta, postedWithinDays: number, today: string): IndexPart[] {
  if (!postedWithinDays) return meta.parts;
  const from = addDays(today, -(postedWithinDays - 1));
  return meta.parts.filter((p) => (p.day === 'older' ? postedWithinDays >= meta.dailyWindowDays : p.day >= from));
}

export function gzipJson(value: unknown): Buffer {
  return gzipSync(Buffer.from(JSON.stringify(value)), { level: 9 });
}

export function gunzipJson<T>(buf: Uint8Array): T {
  // The bytes may arrive already unzipped if something on the way decoded them, so check the gzip header.
  const raw = buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf) : Buffer.from(buf);
  return JSON.parse(raw.toString('utf8')) as T;
}
