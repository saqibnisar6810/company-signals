import { describe, expect, it } from 'vitest';
import { buildParts, type IndexJob, type IndexMeta } from '@company-signals/ats';
import { HttpClient, MemoryKeyValue, SeenStore } from '@company-signals/core';
import { Input } from '../src/input.js';
import { runJobsFeed, termMatcher, type IndexReader, type JobRecord } from '../src/run.js';

const NOW = Date.parse('2026-12-16T12:00:00Z');

const job = (over: Partial<IndexJob> & { id: string }): IndexJob => ({
  a: 'greenhouse',
  s: 'acme',
  c: 'Acme',
  t: 'Software Engineer',
  u: `https://job-boards.greenhouse.io/acme/jobs/${over.id}`,
  l: ['New York, NY'],
  r: false,
  w: null,
  e: 'Full-time',
  d: 'Engineering',
  m: null,
  p: null,
  pub: '2026-12-15T10:00:00Z',
  f: '2026-12-15',
  ...over,
});

const JOBS: IndexJob[] = [
  job({ id: 'greenhouse:acme:1', t: 'Senior Backend Engineer', r: true, l: ['Remote, US'], p: '$150,000 - $190,000' }),
  job({ id: 'greenhouse:acme:2', t: 'Engineering Manager' }),
  job({ id: 'greenhouse:acme:3', t: 'Account Executive', d: 'Sales', l: ['London, UK'] }),
  job({ id: 'lever:beta:a', a: 'lever', s: 'beta', c: 'Beta', t: 'Backend Engineer', u: 'https://jobs.eu.lever.co/beta/a', l: ['Berlin'], pub: '2026-12-16T08:00:00Z', f: '2026-12-16' }),
  job({ id: 'ashby:Gamma:x', a: 'ashby', s: 'Gamma', c: 'Gamma', t: 'Data Engineer', pub: '2026-11-25T00:00:00Z', f: '2026-12-01' }),
  job({ id: 'greenhouse:acme:old', t: 'Backend Engineer', pub: '2025-06-01T00:00:00Z', f: '2026-12-01' }),
];

function fakeIndex(jobs = JOBS, opts: { swapOnce?: boolean } = {}) {
  let build = 'B1';
  const store = new Map<string, IndexJob[]>();
  const metas = new Map<string, IndexMeta>();
  const make = (b: string) => {
    const parts = buildParts(jobs, b, '2026-12-16');
    for (const p of parts) store.set(p.key, p.items);
    metas.set(b, {
      version: 1,
      build: b,
      updatedAt: '2026-12-16T01:00:00Z',
      companies: 3,
      companiesByAts: { greenhouse: 1, lever: 1, ashby: 1 },
      jobs: jobs.length,
      dailyWindowDays: 45,
      parts: parts.map(({ key, day, jobs: n }) => ({ key, day, jobs: n })),
    });
  };
  make('B1');
  const reads: string[] = [];
  let swapped = false;
  const reader: IndexReader = {
    async meta() {
      return metas.get(build)!;
    },
    async part(key) {
      reads.push(key);
      if (opts.swapOnce && !swapped) {
        // Another build replaced the index after META was read: old parts are gone.
        swapped = true;
        for (const k of [...store.keys()]) store.delete(k);
        make('B2');
        build = 'B2';
        return null;
      }
      return store.get(key) ?? null;
    },
  };
  return { reader, reads };
}

function fakeFetch() {
  return async (url: string) => {
    const u = new URL(url);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (u.host === 'boards-api.greenhouse.io' && u.pathname === '/v1/boards/acme/jobs') {
      return json({ jobs: [{ id: 1, title: 'Senior Backend Engineer', content: '&lt;p&gt;Build APIs. Email jobs@acme.com&lt;/p&gt;' }] });
    }
    if (u.host === 'api.eu.lever.co') return json(u.searchParams.get('skip') === '0' ? [{ id: 'a', text: 'Backend Engineer', descriptionPlain: 'Berlin team.' }] : []);
    return new Response('', { status: 404 });
  };
}

async function run(raw: Record<string, unknown>, opts: { jobs?: IndexJob[]; seenKv?: MemoryKeyValue; swapOnce?: boolean; stopAfter?: number } = {}) {
  const input = Input.parse(raw);
  const { reader, reads } = fakeIndex(opts.jobs, { swapOnce: opts.swapOnce });
  const pushed: JobRecord[] = [];
  let seen: SeenStore | null = null;
  if (input.onlyNew) {
    seen = new SeenStore(opts.seenKv ?? new MemoryKeyValue(), `seen-${input.stateKey}`, 120, 1000, () => NOW);
    await seen.load();
  }
  const report = await runJobsFeed(input, {
    index: reader,
    http: new HttpClient({ fetchImpl: fakeFetch(), sleep: async () => {}, minIntervalMs: 0 }),
    seen,
    now: () => NOW,
    push: async (records) => {
      pushed.push(...records);
      return opts.stopAfter === undefined || pushed.length < opts.stopAfter;
    },
  });
  if (seen) await seen.save();
  return { report, pushed, reads };
}

describe('termMatcher', () => {
  it('matches whole words and phrases, ignoring case', () => {
    const m = termMatcher(['engineer', 'c++', 'machine learning']);
    expect(m('Senior Software ENGINEER')).toBe(true);
    expect(m('Engineering Manager')).toBe(false);
    expect(m('C++ Developer')).toBe(true);
    expect(m('Machine  Learning Scientist')).toBe(true);
    expect(termMatcher([])('anything')).toBe(true);
  });
});

describe('runJobsFeed', () => {
  it('returns jobs from the last 7 days by default, newest first, and reads only those parts', async () => {
    const { pushed, report, reads } = await run({});
    expect(pushed.map((r) => r.id)).toEqual(['lever:beta:a', 'greenhouse:acme:1', 'greenhouse:acme:2', 'greenhouse:acme:3']);
    expect(reads.every((k) => /2026-12-1[56]/.test(k))).toBe(true);
    expect(report).toMatchObject({ jobsSaved: 4, jobsMatched: 4, indexAgeHours: 11, stoppedAtSpendLimit: false });
    expect(pushed[0]).toMatchObject({ company: 'Beta', companyBoardUrl: 'https://jobs.eu.lever.co/beta', postedDate: '2026-12-16', isNew: null });
    expect(pushed[0]).not.toHaveProperty('description');
  });

  it('filters by keywords, exclusions, location, remote, company and job board', async () => {
    expect((await run({ keywords: ['backend engineer'] })).pushed.map((r) => r.id)).toEqual(['lever:beta:a', 'greenhouse:acme:1']);
    expect((await run({ keywords: ['engineer'], excludeKeywords: ['senior'] })).pushed.map((r) => r.id)).toEqual(['lever:beta:a']);
    expect((await run({ locations: ['berlin', 'london'] })).pushed.map((r) => r.id)).toEqual(['lever:beta:a', 'greenhouse:acme:3']);
    expect((await run({ remoteOnly: true })).pushed.map((r) => r.compensation)).toEqual(['$150,000 - $190,000']);
    expect((await run({ companies: ['https://jobs.eu.lever.co/beta'] })).pushed).toHaveLength(1);
    expect((await run({ companies: ['Acme'] })).pushed).toHaveLength(3);
    expect((await run({ ats: ['lever'] })).pushed).toHaveLength(1);
  });

  it('covers older jobs when asked, using the earlier of the posted and first-seen dates', async () => {
    const ids = (await run({ postedWithinDays: 30 })).pushed.map((r) => r.id);
    expect(ids).toContain('ashby:Gamma:x');
    expect(ids).not.toContain('greenhouse:acme:old');
    expect((await run({ postedWithinDays: 0 })).pushed).toHaveLength(6);
  });

  it('caps results and stops at the spend limit', async () => {
    expect((await run({ maxResults: 2 })).pushed).toHaveLength(2);
    const many = Array.from({ length: 1200 }, (_, i) => job({ id: `greenhouse:acme:${i}` }));
    const r = await run({}, { jobs: many, stopAfter: 500 });
    expect(r.pushed).toHaveLength(500);
    expect(r.report.stoppedAtSpendLimit).toBe(true);
  });

  it('returns only jobs not sent before in only-new mode', async () => {
    const kv = new MemoryKeyValue();
    const first = await run({ onlyNew: true }, { seenKv: kv });
    expect(first.pushed).toHaveLength(4);
    expect(first.pushed[0]!.isNew).toBe(true);
    const second = await run({ onlyNew: true }, { seenKv: kv });
    expect(second.pushed).toHaveLength(0);
    const other = await run({ onlyNew: true, stateKey: 'other' }, { seenKv: kv });
    expect(other.pushed).toHaveLength(4);
  });

  it('adds descriptions from the live boards with contact details removed', async () => {
    const { pushed, report } = await run({ keywords: ['backend engineer'], includeDescription: true });
    const byId = Object.fromEntries(pushed.map((r) => [r.id, r.description]));
    expect(byId['lever:beta:a']).toBe('Berlin team.');
    expect(byId['greenhouse:acme:1']).toContain('Build APIs.');
    expect(byId['greenhouse:acme:1']).not.toContain('jobs@acme.com');
    expect(report.descriptionsMissing).toBe(0);
  });

  it('rereads the index if it was replaced during the run', async () => {
    const { pushed, report } = await run({}, { swapOnce: true });
    expect(pushed).toHaveLength(4);
    expect(report.indexBuild).toBe('B2');
  });

  it('warns when the index is old', async () => {
    const input = Input.parse({});
    const { reader } = fakeIndex();
    const report = await runJobsFeed(input, { index: reader, http: new HttpClient(), seen: null, now: () => NOW + 3 * 86_400_000, push: async () => true });
    expect(report.warnings[0]).toMatch(/last updated/);
  });

  it('rejects bad input', () => {
    expect(Input.safeParse({ stateKey: 'a b' }).success).toBe(false);
    expect(Input.safeParse({ ats: ['workday'] }).success).toBe(false);
    expect(Input.parse({})).toMatchObject({ postedWithinDays: 7, maxResults: 1000 });
  });
});
