import { SignalRecord } from '../../../packages/core/src/record.js';

export interface CheckResult {
  actor: string;
  ok: boolean;
  problems: string[];
  runUrl: string | null;
  items: number;
  publicSuccessRate: number | null;
}

/** Judge one test run. Pure so it can be tested without the Apify API. */
export function evaluate(args: {
  actor: string;
  runStatus: string | null;
  runUrl: string | null;
  itemCount: number;
  sample: unknown[];
  minItems: number;
  publicStats?: Record<string, number> | null;
  minPublicSuccessRate: number;
}): CheckResult {
  const problems: string[] = [];
  if (args.runStatus !== 'SUCCEEDED') problems.push(`Test run ended as ${args.runStatus ?? 'unknown'}`);
  if (args.itemCount < args.minItems) problems.push(`Test run returned ${args.itemCount} records, expected at least ${args.minItems}`);
  args.sample.forEach((rec, i) => {
    const r = SignalRecord.safeParse(rec);
    if (!r.success) problems.push(`Record ${i} does not match the shared shape: ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message}`);
  });
  const rate = successRate(args.publicStats ?? null);
  if (rate !== null && rate < args.minPublicSuccessRate) {
    problems.push(`Users' runs in the last 30 days succeeded ${(rate * 100).toFixed(1)}% of the time (target ${args.minPublicSuccessRate * 100}%)`);
  }
  return { actor: args.actor, ok: problems.length === 0, problems, runUrl: args.runUrl, items: args.itemCount, publicSuccessRate: rate };
}

/** Success share from a status-count map like { SUCCEEDED: 90, FAILED: 3, ABORTED: 1, 'TIMED-OUT': 0 }. Aborts by users are not counted as failures. */
export function successRate(stats: Record<string, number> | null): number | null {
  if (!stats) return null;
  const ok = stats.SUCCEEDED ?? 0;
  const bad = (stats.FAILED ?? 0) + (stats['TIMED-OUT'] ?? 0);
  return ok + bad === 0 ? null : ok / (ok + bad);
}

export function toMarkdown(results: CheckResult[], date: string): string {
  const lines = [`# Health check, ${date}`, ''];
  for (const r of results) {
    lines.push(`## ${r.actor}: ${r.ok ? 'OK' : 'BROKEN'}`);
    lines.push(`- Test records: ${r.items}`);
    lines.push(`- Users' success rate (30 days): ${r.publicSuccessRate === null ? 'no runs yet' : `${(r.publicSuccessRate * 100).toFixed(1)}%`}`);
    if (r.runUrl) lines.push(`- Test run: ${r.runUrl}`);
    for (const p of r.problems) lines.push(`- Problem: ${p}`);
    lines.push('');
  }
  return lines.join('\n');
}
