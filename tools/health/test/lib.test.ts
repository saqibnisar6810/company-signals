import { describe, expect, it } from 'vitest';
import { evaluate, jobRecordProblem, successRate } from '../src/lib.js';

const good = {
  recordId: 'abcdefghijkl',
  signalType: 'hiring',
  company: { name: 'Acme', domain: null, sourceCompanyId: 'greenhouse:acme', country: null },
  title: 'Engineer',
  url: 'https://job-boards.greenhouse.io/acme/jobs/1',
  eventDate: null,
  observedAt: '2026-12-14T00:00:00.000Z',
  isNew: true,
  source: { name: 'Greenhouse', url: 'https://developers.greenhouse.io/job-board.html' },
  details: { ats: 'greenhouse' },
};
const base = { actor: 'hiring-signals', runUrl: null, minItems: 1, minPublicSuccessRate: 0.95 };

describe('health', () => {
  it('passes a good run', () => {
    expect(evaluate({ ...base, runStatus: 'SUCCEEDED', itemCount: 3, sample: [good] }).ok).toBe(true);
  });
  it('flags failed runs, empty output and bad records', () => {
    const r = evaluate({ ...base, runStatus: 'FAILED', itemCount: 0, sample: [{ ...good, url: 'nope' }] });
    expect(r.ok).toBe(false);
    expect(r.problems).toHaveLength(3);
  });
  it('flags a low success rate for users', () => {
    const r = evaluate({ ...base, runStatus: 'SUCCEEDED', itemCount: 3, sample: [], publicStats: { SUCCEEDED: 90, FAILED: 10 } });
    expect(r.ok).toBe(false);
  });
  it('ignores user aborts', () => {
    expect(successRate({ SUCCEEDED: 19, ABORTED: 50, FAILED: 1 })).toBe(0.95);
    expect(successRate({})).toBeNull();
  });
});

describe('jobRecordProblem', () => {
  const rec = { id: 'greenhouse:a:1', title: 'Engineer', company: 'A', ats: 'greenhouse', url: 'https://x/1', postedDate: '2026-12-16', indexUpdatedAt: new Date().toISOString() };
  it('accepts a fresh job and flags missing fields or a stale index', () => {
    expect(jobRecordProblem(rec)).toBeNull();
    expect(jobRecordProblem({ ...rec, url: 'nope' })).toMatch(/link/);
    expect(jobRecordProblem({ ...rec, title: '' })).toMatch(/title/);
    expect(jobRecordProblem({ ...rec, indexUpdatedAt: '2026-01-01T00:00:00Z' })).toMatch(/hours old/);
  });
});
