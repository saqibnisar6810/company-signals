import { describe, expect, it } from 'vitest';
import { buildParts, gunzipJson, gzipJson, partsFor, postedDay, type IndexCompany, type IndexJob, type IndexMeta } from '@company-signals/ats';
import { afterCheck, boardFromSeed, boardFromUrl, boardsFromCdx, dueForRefresh, newCandidates } from '../src/lib.js';

describe('boardFromUrl', () => {
  it('reads Greenhouse, Lever and Ashby links', () => {
    expect(boardFromUrl('https://boards.greenhouse.io/Acme/jobs/123')).toEqual({ ats: 'greenhouse', slug: 'acme' });
    expect(boardFromUrl('https://job-boards.greenhouse.io/acme')).toEqual({ ats: 'greenhouse', slug: 'acme' });
    expect(boardFromUrl('https://boards.greenhouse.io/embed/job_board?for=acme')).toEqual({ ats: 'greenhouse', slug: 'acme' });
    expect(boardFromUrl('https://jobs.lever.co/beta/abc-123/apply')).toEqual({ ats: 'lever', slug: 'beta', region: 'global' });
    expect(boardFromUrl('https://jobs.eu.lever.co/beta')).toEqual({ ats: 'lever', slug: 'beta', region: 'eu' });
    expect(boardFromUrl('https://jobs.ashbyhq.com/Gamma%20Labs')).toBeNull();
    expect(boardFromUrl('https://jobs.ashbyhq.com/GammaLabs/xyz')).toEqual({ ats: 'ashby', slug: 'GammaLabs' });
  });
  it('skips pages that are not company boards', () => {
    expect(boardFromUrl('https://boards.greenhouse.io/robots.txt')).toBeNull();
    expect(boardFromUrl('https://boards.greenhouse.io/embed/job_app')).toBeNull();
    expect(boardFromUrl('https://job-boards.eu.greenhouse.io/acme')).toBeNull();
    expect(boardFromUrl('https://example.com/acme')).toBeNull();
    expect(boardFromUrl('not a url')).toBeNull();
  });
});

it('reads Common Crawl index lines and keeps distinct boards', () => {
  const text = [
    '{"url": "https://boards.greenhouse.io/acme/jobs/1"}',
    '{"url": "https://boards.greenhouse.io/acme/jobs/2"}',
    '{"url": "https://job-boards.greenhouse.io/ACME"}',
    '{"url": "https://jobs.lever.co/beta"}',
    'garbage',
    '',
  ].join('\n');
  expect(boardsFromCdx(text)).toEqual([
    { ats: 'greenhouse', slug: 'acme' },
    { ats: 'lever', slug: 'beta', region: 'global' },
  ]);
});

it('reads seeds', () => {
  expect(boardFromSeed('lever-eu:Beta')).toEqual({ ats: 'lever', slug: 'beta', region: 'eu' });
  expect(boardFromSeed('ashby:OpenAI')).toEqual({ ats: 'ashby', slug: 'OpenAI' });
  expect(boardFromSeed('workday:x')).toBeNull();
});

const co = (over: Partial<IndexCompany>): IndexCompany => ({ ats: 'greenhouse', slug: 'acme', name: 'Acme', jobs: 3, checked: '2026-12-15', misses: 0, ...over });

describe('company list', () => {
  it('only adds boards it does not know, in any letter case', () => {
    const found = [
      { ats: 'greenhouse' as const, slug: 'acme' },
      { ats: 'ashby' as const, slug: 'Acme' },
      { ats: 'ashby' as const, slug: 'acme' },
    ];
    expect(newCandidates(found, [co({})])).toEqual([{ ats: 'ashby', slug: 'acme' }]);
  });
  it('checks boards with jobs daily and empty boards weekly, and skips dropped ones', () => {
    const list = [
      co({ slug: 'a', jobs: 5 }),
      co({ slug: 'b', jobs: 0, checked: '2026-12-14' }),
      co({ slug: 'c', jobs: 0, checked: '2026-12-01' }),
      co({ slug: 'd', jobs: 5, misses: 3 }),
      co({ slug: 'e', jobs: 0, checked: null }),
    ];
    expect(dueForRefresh(list, '2026-12-16').map((c) => c.slug)).toEqual(['a', 'c', 'e']);
  });
  it('counts misses and resets them when the board answers', () => {
    expect(afterCheck(co({ misses: 1 }), null, '2026-12-16').misses).toBe(2);
    expect(afterCheck(co({ misses: 2 }), { jobs: 7 }, '2026-12-16')).toMatchObject({ misses: 0, jobs: 7, checked: '2026-12-16' });
  });
});

const job = (id: string, pub: string | null, f: string): IndexJob => ({
  id,
  a: 'greenhouse',
  s: 'acme',
  c: 'Acme',
  t: 'Engineer',
  u: `https://x/${id}`,
  l: [],
  r: null,
  w: null,
  e: null,
  d: null,
  m: null,
  p: null,
  pub,
  f,
});

describe('index parts', () => {
  it('dates a job by the earlier of the board date and the day the index saw it', () => {
    expect(postedDay(job('1', '2026-12-10T09:00:00Z', '2026-12-16'))).toBe('2026-12-10');
    expect(postedDay(job('1', '2026-12-16T09:00:00Z', '2026-12-12'))).toBe('2026-12-12');
    expect(postedDay(job('1', null, '2026-12-12'))).toBe('2026-12-12');
  });
  it('splits by day, newest first, caps part size, and puts old jobs in "older"', () => {
    const jobs = [
      job('a', '2026-12-16T01:00:00Z', '2026-12-16'),
      job('b', '2026-12-16T02:00:00Z', '2026-12-16'),
      job('c', '2026-12-16T03:00:00Z', '2026-12-16'),
      job('d', '2026-12-10T00:00:00Z', '2026-12-16'),
      job('e', '2025-01-01T00:00:00Z', '2026-12-16'),
      job('f', '2027-01-01T00:00:00Z', '2027-01-01'),
    ];
    const parts = buildParts(jobs, 'B1', '2026-12-16', 2, 45);
    expect(parts.map((p) => [p.key, p.jobs])).toEqual([
      ['B1-2026-12-16-0', 2],
      ['B1-2026-12-16-1', 2],
      ['B1-2026-12-10-0', 1],
      ['B1-older-0', 1],
    ]);
    expect(parts[0]!.items.map((j) => j.id)).toEqual(['f', 'c']);
  });
  it('picks only the parts a date range needs', () => {
    const meta = {
      dailyWindowDays: 45,
      parts: [
        { key: 'x1', day: '2026-12-16', jobs: 1 },
        { key: 'x2', day: '2026-12-10', jobs: 1 },
        { key: 'x3', day: 'older', jobs: 1 },
      ],
    } as IndexMeta;
    expect(partsFor(meta, 1, '2026-12-16').map((p) => p.key)).toEqual(['x1']);
    expect(partsFor(meta, 7, '2026-12-16').map((p) => p.key)).toEqual(['x1', 'x2']);
    expect(partsFor(meta, 60, '2026-12-16').map((p) => p.key)).toEqual(['x1', 'x2', 'x3']);
    expect(partsFor(meta, 0, '2026-12-16')).toHaveLength(3);
  });
  it('round-trips gzip, and reads plain JSON too', () => {
    expect(gunzipJson(gzipJson({ a: 1 }))).toEqual({ a: 1 });
    expect(gunzipJson(Buffer.from('{"a":2}'))).toEqual({ a: 2 });
  });
});
