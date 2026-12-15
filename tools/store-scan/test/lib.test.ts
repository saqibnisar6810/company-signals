import { describe, expect, it } from 'vitest';
import { judge, toMarkdown } from '../src/lib.js';

const item = (id: string, users: number) => ({ id, name: id, username: 'dev', stats: { totalUsers30Days: users } });

describe('judge', () => {
  it('keeps a tool with proven demand', () => {
    const v = judge('x', [item('a', 3), item('b', 120), item('b', 120)], false);
    expect(v).toMatchObject({ verdict: 'keep', copies: 2, copiesUnder10Users: 1, topCompetitor: { slug: 'dev/b', monthlyUsers: 120 } });
  });
  it('swaps a low-demand tool with no outside channel', () => {
    expect(judge('x', [item('a', 12)], false).verdict).toBe('swap');
  });
  it('keeps a low-demand tool that has an outside channel', () => {
    expect(judge('x', [item('a', 12)], true).verdict).toBe('keep');
  });
  it('renders a table', () => {
    expect(toMarkdown([judge('x', [item('a', 60)], false)], '2026-12-14')).toContain('| x | keep | dev/a | 60 |');
  });
});
