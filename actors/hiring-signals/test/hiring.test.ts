import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HttpClient, MemoryKeyValue, SeenStore, SignalRecord } from '@company-signals/core';
import { Input, parseCompanyRef } from '../src/input.js';
import { runHiringSignals } from '../src/run.js';

const fx = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');

// Fake network: board name "acme" is on Greenhouse, "beta" on Lever, "gamma" on Ashby, "boom" errors.
function fakeFetch(calls: string[] = []) {
  return async (url: string) => {
    calls.push(url);
    const u = new URL(url);
    const json = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.host === 'boards-api.greenhouse.io') {
      if (u.pathname === '/v1/boards/acme/jobs') return json(fx('greenhouse-jobs.json'));
      if (u.pathname === '/v1/boards/acme') return json(fx('greenhouse-board.json'));
      if (u.pathname.startsWith('/v1/boards/boom')) return new Response('', { status: 403 });
      return new Response('', { status: 404 });
    }
    if (u.host === 'api.lever.co') {
      if (u.pathname === '/v0/postings/beta') return json(u.searchParams.get('skip') === '0' ? fx('lever-postings.json') : '[]');
      return new Response('', { status: 404 });
    }
    if (u.host === 'api.ashbyhq.com') {
      if (u.pathname === '/posting-api/job-board/gamma') return json(fx('ashby-jobs.json'));
      return new Response('', { status: 404 });
    }
    throw new Error(`unexpected url ${url}`);
  };
}

const NOW = Date.parse('2026-12-14T12:00:00Z');

function setup(raw: Record<string, unknown>, opts: { onlyNewStore?: MemoryKeyValue; limitAfter?: number } = {}) {
  const input = Input.parse(raw);
  const pushed: Array<{ event: string; record: SignalRecord }> = [];
  const http = new HttpClient({ fetchImpl: fakeFetch(), sleep: async () => {}, minIntervalMs: 0 });
  return {
    input,
    pushed,
    deps: async () => {
      let seen: SeenStore | null = null;
      if (input.onlyNew) {
        seen = new SeenStore(opts.onlyNewStore ?? new MemoryKeyValue(), `seen-${input.stateKey}`, 180, 1000, () => NOW);
        await seen.load();
      }
      return {
        http,
        seen,
        now: () => NOW,
        log: () => {},
        concurrency: 2,
        push: async (records: SignalRecord[], event: string) => {
          for (const r of records) pushed.push({ event, record: r });
          return opts.limitAfter === undefined || pushed.length < opts.limitAfter;
        },
      };
    },
  };
}

describe('parseCompanyRef', () => {
  it.each([
    ['https://boards.greenhouse.io/acme', 'greenhouse', 'acme'],
    ['https://job-boards.greenhouse.io/acme/jobs/123', 'greenhouse', 'acme'],
    ['https://boards.greenhouse.io/embed/job_board?for=acme', 'greenhouse', 'acme'],
    ['jobs.lever.co/beta', 'lever', 'beta'],
    ['https://jobs.ashbyhq.com/gamma/c0ffee-1', 'ashby', 'gamma'],
    ['Lever: beta', 'lever', 'beta'],
  ])('%s', (raw, ats, slug) => {
    expect(parseCompanyRef(raw)).toMatchObject({ kind: 'board', ats, slug });
  });
  it('reads eu lever boards', () => {
    expect(parseCompanyRef('https://jobs.eu.lever.co/beta')).toMatchObject({ ats: 'lever', region: 'eu' });
  });
  it('treats a bare name as auto', () => {
    expect(parseCompanyRef('acme')).toMatchObject({ kind: 'auto', slug: 'acme' });
  });
  it('rejects other sites', () => {
    expect(parseCompanyRef('https://www.linkedin.com/company/acme')).toMatchObject({ kind: 'invalid' });
    expect(parseCompanyRef('two words')).toMatchObject({ kind: 'invalid' });
  });
});

describe('runHiringSignals', () => {
  it('pulls all three boards into one record shape', async () => {
    const s = setup({ companies: ['greenhouse:acme', 'https://jobs.lever.co/beta', 'gamma'] });
    const report = await runHiringSignals(s.input, await s.deps());
    expect(report.companiesFound).toBe(3);
    expect(report.postingsSaved).toBe(5); // 2 + 2 + 1 listed Ashby job
    for (const { record } of s.pushed) expect(() => SignalRecord.parse(record)).not.toThrow();

    const gh = s.pushed.find((p) => p.record.details.jobId === '7001')!.record;
    expect(gh.company).toEqual({ name: 'Acme Corp', domain: 'acme.com', sourceCompanyId: 'greenhouse:acme', country: null });
    expect(gh.details).toMatchObject({ department: 'Engineering', remote: true, compensation: '$170,000 - $210,000' });
    expect(gh.eventDate).toBe('2026-12-08T14:00:00.000Z');

    const lv = s.pushed.find((p) => p.record.details.jobId === 'aaaa-1111')!.record;
    expect(lv.company.name).toBe('Beta');
    expect(lv.details).toMatchObject({ team: 'Data', allLocations: ['Berlin', 'Munich'], workplaceType: 'hybrid', compensation: 'EUR 70,000 - 90,000 per-year-salary' });

    expect(s.pushed.some((p) => p.record.title === 'Hidden Role')).toBe(false);
  });

  it('applies filters', async () => {
    const s = setup({ companies: ['acme', 'beta', 'gamma'], departments: ['engineering'], postedWithinDays: 30 });
    await runHiringSignals(s.input, await s.deps());
    expect(s.pushed.map((p) => p.record.title).sort()).toEqual(['Data Engineer', 'Senior Backend Engineer']);
  });

  it('removes contact details from descriptions', async () => {
    const s = setup({ companies: ['acme'], includeDescription: true });
    await runHiringSignals(s.input, await s.deps());
    const desc = String(s.pushed[0]!.record.details.description);
    expect(desc).toContain('Build APIs.');
    expect(desc).not.toContain('recruiting.lead@acme.com');
    expect(desc).not.toContain('555');
  });

  it('only-new mode returns nothing the second time', async () => {
    const kv = new MemoryKeyValue();
    const first = setup({ companies: ['acme'], onlyNew: true, stateKey: 'watch-1' }, { onlyNewStore: kv });
    const d1 = await first.deps();
    const r1 = await runHiringSignals(first.input, d1);
    await d1.seen!.save();
    expect(r1.newPostings).toBe(2);
    expect(first.pushed).toHaveLength(2);

    const second = setup({ companies: ['acme'], onlyNew: true, stateKey: 'watch-1' }, { onlyNewStore: kv });
    const r2 = await runHiringSignals(second.input, await second.deps());
    expect(r2.newPostings).toBe(0);
    expect(second.pushed).toHaveLength(0);
  });

  it('summaries count roles per company', async () => {
    const s = setup({ companies: ['acme'], output: 'summaries' });
    await runHiringSignals(s.input, await s.deps());
    expect(s.pushed).toHaveLength(1);
    expect(s.pushed[0]!.event).toBe('company-summary');
    expect(s.pushed[0]!.record.details).toMatchObject({ openRoles: 2, postedLast7Days: 1, postedLast30Days: 1, remoteShare: 0.5 });
  });

  it('reports not found, invalid and failed companies without crashing', async () => {
    const s = setup({ companies: ['nobody', 'https://example.com/careers', 'greenhouse:boom', 'acme'] });
    const r = await runHiringSignals(s.input, await s.deps());
    expect(r.companiesNotFound).toEqual(['nobody']);
    expect(r.invalidInputs).toHaveLength(1);
    expect(r.companiesFailed.map((f) => f.company)).toEqual(['greenhouse:boom']);
    expect(r.companiesFound).toBe(1);
  });

  it('stops when the spend limit is reached', async () => {
    const s = setup({ companies: ['acme', 'beta', 'gamma'] }, { limitAfter: 2 });
    const r = await runHiringSignals({ ...s.input }, { ...(await s.deps()), concurrency: 1 });
    expect(r.stoppedAtSpendLimit).toBe(true);
    expect(s.pushed.length).toBe(2);
  });
});
