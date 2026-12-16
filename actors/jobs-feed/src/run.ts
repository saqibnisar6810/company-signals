import {
  boardFromUrl,
  fetchAshby,
  fetchGreenhouse,
  fetchLever,
  isoDay,
  partsFor,
  postedDay,
  type IndexJob,
  type IndexMeta,
} from '@company-signals/ats';
import { mapPool, redactContactDetails, truncate, type HttpClient, type SeenStore } from '@company-signals/core';
import type { Input } from './input.js';

export interface JobRecord {
  id: string;
  title: string;
  company: string;
  ats: IndexJob['a'];
  companyBoardUrl: string;
  url: string;
  locations: string[];
  remote: boolean | null;
  workplaceType: string | null;
  employmentType: string | null;
  department: string | null;
  team: string | null;
  compensation: string | null;
  postedAt: string | null;
  postedDate: string;
  firstSeenDate: string;
  /** null unless only-new mode is on. */
  isNew: boolean | null;
  description?: string | null;
  indexUpdatedAt: string;
}

export interface IndexReader {
  meta(): Promise<IndexMeta>;
  /** null when the part is gone, which happens if the index was swapped during the run. */
  part(key: string): Promise<IndexJob[] | null>;
}

export interface Deps {
  index: IndexReader;
  http: HttpClient;
  seen: SeenStore | null;
  /** Saves records and charges for them. Returns false once the user's spend limit is reached. */
  push(records: JobRecord[]): Promise<boolean>;
  now?: () => number;
  log?: (msg: string) => void;
}

export interface RunReport {
  indexBuild: string;
  indexUpdatedAt: string;
  indexAgeHours: number;
  indexJobs: number;
  indexCompanies: number;
  partsRead: number;
  jobsScanned: number;
  jobsMatched: number;
  jobsSaved: number;
  newJobs: number;
  descriptionsFetched: number;
  descriptionsMissing: number;
  stoppedAtSpendLimit: boolean;
  warnings: string[];
}

const BATCH = 500;
const DESCRIPTION_MAX = 20_000;

export async function runJobsFeed(input: Input, deps: Deps): Promise<RunReport> {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? (() => {});
  const today = isoDay(now());
  const warnings: string[] = [];

  let meta = await deps.index.meta();
  let parts = partsFor(meta, input.postedWithinDays, today);
  let loaded = await loadParts(deps.index, parts.map((p) => p.key));
  if (!loaded) {
    // The index was replaced while we read it. The new one is complete, so read that instead.
    meta = await deps.index.meta();
    parts = partsFor(meta, input.postedWithinDays, today);
    loaded = await loadParts(deps.index, parts.map((p) => p.key));
    if (!loaded) throw new Error('The jobs index changed twice during this run. Please run again.');
  }
  const ageHours = Math.round((now() - Date.parse(meta.updatedAt)) / 3_600_000);
  if (ageHours > 48) warnings.push(`The jobs index was last updated ${ageHours} hours ago, so the newest jobs may be missing.`);

  const match = matcher(input, today);
  const matched: IndexJob[] = [];
  let scanned = 0;
  for (const list of loaded) {
    for (const j of list) {
      scanned++;
      if (match(j)) matched.push(j);
    }
  }
  matched.sort((a, b) => postedDay(b).localeCompare(postedDay(a)) || (b.pub ?? '').localeCompare(a.pub ?? '') || a.id.localeCompare(b.id));

  let picked = matched;
  if (deps.seen) picked = picked.filter((j) => !deps.seen!.has(j.id));
  picked = picked.slice(0, input.maxResults);

  let descriptions = new Map<string, string | null>();
  let missing = 0;
  if (input.includeDescription && picked.length) {
    ({ descriptions, missing } = await fetchDescriptions(deps.http, picked, log));
  }

  const report: RunReport = {
    indexBuild: meta.build,
    indexUpdatedAt: meta.updatedAt,
    indexAgeHours: ageHours,
    indexJobs: meta.jobs,
    indexCompanies: meta.companies,
    partsRead: parts.length,
    jobsScanned: scanned,
    jobsMatched: matched.length,
    jobsSaved: 0,
    newJobs: 0,
    descriptionsFetched: descriptions.size - missing,
    descriptionsMissing: missing,
    stoppedAtSpendLimit: false,
    warnings,
  };

  for (let i = 0; i < picked.length; i += BATCH) {
    const batch = picked.slice(i, i + BATCH);
    const records = batch.map((j) => toRecord(j, meta.updatedAt, deps.seen ? true : null, input.includeDescription ? (descriptions.get(j.id) ?? null) : undefined));
    const more = await deps.push(records);
    report.jobsSaved += records.length;
    if (deps.seen) {
      deps.seen.add(batch.map((j) => j.id));
      report.newJobs += records.length;
    }
    if (!more) {
      report.stoppedAtSpendLimit = true;
      break;
    }
  }
  return report;
}

async function loadParts(index: IndexReader, keys: string[]): Promise<IndexJob[][] | null> {
  const lists = await mapPool(keys, 6, (k) => index.part(k));
  return lists.some((l) => l === null) ? null : (lists as IndexJob[][]);
}

/** Case-insensitive match of a whole word or phrase, so "engineer" does not match "engineering". */
export function termMatcher(terms: string[]): (text: string) => boolean {
  if (!terms.length) return () => true;
  const res = terms.map((t) => {
    const esc = t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const start = /^\w/.test(t) ? '(?<![\\p{L}\\p{N}])' : '';
    const end = /\w$/.test(t) ? '(?![\\p{L}\\p{N}])' : '';
    return new RegExp(`${start}${esc}${end}`, 'iu');
  });
  return (text) => res.some((r) => r.test(text));
}

export function matcher(input: Input, today: string): (j: IndexJob) => boolean {
  const from = input.postedWithinDays ? isoDay(Date.parse(`${today}T00:00:00Z`) - (input.postedWithinDays - 1) * 86_400_000) : null;
  const kw = termMatcher(input.keywords);
  const ex = input.excludeKeywords.length ? termMatcher(input.excludeKeywords) : null;
  const locs = input.locations.map((l) => l.toLowerCase());
  const ats = new Set(input.ats);
  const companies = companySet(input.companies);
  return (j) => {
    if (from && postedDay(j) < from) return false;
    if (ats.size && !ats.has(j.a)) return false;
    if (input.remoteOnly && j.r !== true) return false;
    if (companies && !companies.has(`${j.a}:${j.s.toLowerCase()}`) && !companies.has(j.s.toLowerCase()) && !companies.has(j.c.toLowerCase())) return false;
    if (!kw(j.t)) return false;
    if (ex && ex(j.t)) return false;
    if (locs.length && !j.l.some((l) => locs.some((x) => l.toLowerCase().includes(x)))) return false;
    return true;
  };
}

/** Company filters: names, board names, or job board links. */
function companySet(list: string[]): Set<string> | null {
  if (!list.length) return null;
  const out = new Set<string>();
  for (const raw of list) {
    const b = /[/.]/.test(raw) ? boardFromUrl(raw) : null;
    if (b) out.add(`${b.ats}:${b.slug.toLowerCase()}`);
    else out.add(raw.trim().toLowerCase().replace(/^(greenhouse|lever|ashby)\s*:\s*/, (m) => m.replace(/\s+/g, '')));
  }
  return out;
}

function isEuLever(j: IndexJob): boolean {
  return j.a === 'lever' && j.u.includes('jobs.eu.lever.co');
}

export function boardUrl(j: IndexJob): string {
  if (j.a === 'greenhouse') return `https://job-boards.greenhouse.io/${j.s}`;
  if (j.a === 'lever') return `https://jobs.${isEuLever(j) ? 'eu.' : ''}lever.co/${j.s}`;
  return `https://jobs.ashbyhq.com/${j.s}`;
}

export function toRecord(j: IndexJob, indexUpdatedAt: string, isNew: boolean | null, description: string | null | undefined): JobRecord {
  const rec: JobRecord = {
    id: j.id,
    title: j.t,
    company: j.c,
    ats: j.a,
    companyBoardUrl: boardUrl(j),
    url: j.u,
    locations: j.l,
    remote: j.r,
    workplaceType: j.w,
    employmentType: j.e,
    department: j.d,
    team: j.m,
    compensation: j.p,
    postedAt: j.pub,
    postedDate: postedDay(j),
    firstSeenDate: j.f,
    isNew,
    indexUpdatedAt,
  };
  if (description !== undefined) rec.description = description;
  return rec;
}

/** Reads descriptions live from each company's board, once per board. */
async function fetchDescriptions(http: HttpClient, jobs: IndexJob[], log: (m: string) => void): Promise<{ descriptions: Map<string, string | null>; missing: number }> {
  const boards = new Map<string, IndexJob>();
  for (const j of jobs) boards.set(`${j.a}:${j.s}`, j);
  const wanted = new Set(jobs.map((j) => j.id));
  const out = new Map<string, string | null>();
  await mapPool([...boards.values()], 8, async (j) => {
    try {
      const res =
        j.a === 'greenhouse'
          ? await fetchGreenhouse(http, j.s, true, j.c)
          : j.a === 'lever'
            ? await fetchLever(http, j.s, isEuLever(j) ? 'eu' : 'global')
            : await fetchAshby(http, j.s);
      for (const p of res?.postings ?? []) {
        const id = `${p.ats}:${p.slug}:${p.jobId}`;
        if (wanted.has(id) && p.descriptionText) out.set(id, truncate(redactContactDetails(p.descriptionText), DESCRIPTION_MAX));
      }
    } catch (e) {
      log(`Could not read descriptions for ${j.c}: ${(e as Error).message.slice(0, 120)}`);
    }
  });
  let missing = 0;
  for (const id of wanted) {
    if (!out.has(id)) {
      out.set(id, null);
      missing++;
    }
  }
  return { descriptions: out, missing };
}
