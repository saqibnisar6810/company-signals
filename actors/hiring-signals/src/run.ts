import { HttpClient, mapPool, SignalRecord, type SeenStore } from '@company-signals/core';
import { companyDomain, matchesFilters, postingRecordId, toPostingRecord, toSummaryRecord } from './build.js';
import { parseCompanyRef, type CompanyRef, type Input } from './input.js';
import { fetchAshby } from '@company-signals/ats';
import { fetchGreenhouse } from '@company-signals/ats';
import { fetchLever } from '@company-signals/ats';
import type { BoardResult } from '@company-signals/ats';

export const EVENTS = { posting: 'posting', summary: 'company-summary' } as const;

export interface RunDeps {
  http: HttpClient;
  seen: SeenStore | null;
  /** Saves records and charges the event. Returns false once the user's spend limit is reached. */
  push: (records: SignalRecord[], event: string) => Promise<boolean>;
  log: (msg: string) => void;
  now?: () => number;
  concurrency?: number;
}

export interface RunReport {
  companiesRequested: number;
  companiesFound: number;
  companiesNotFound: string[];
  companiesFailed: Array<{ company: string; error: string }>;
  invalidInputs: Array<{ company: string; reason: string }>;
  postingsMatched: number;
  postingsSaved: number;
  newPostings: number;
  summariesSaved: number;
  stoppedAtSpendLimit: boolean;
}

export async function runHiringSignals(input: Input, deps: RunDeps): Promise<RunReport> {
  const now = deps.now ?? Date.now;
  const observedAt = new Date(now()).toISOString();
  const report: RunReport = {
    companiesRequested: input.companies.length,
    companiesFound: 0,
    companiesNotFound: [],
    companiesFailed: [],
    invalidInputs: [],
    postingsMatched: 0,
    postingsSaved: 0,
    newPostings: 0,
    summariesSaved: 0,
    stoppedAtSpendLimit: false,
  };

  const refs = dedupeRefs(input.companies.map(parseCompanyRef));
  for (const r of refs) if (r.kind === 'invalid') report.invalidInputs.push({ company: r.raw, reason: r.reason });
  const valid = refs.filter((r): r is Exclude<CompanyRef, { kind: 'invalid' }> => r.kind !== 'invalid');

  const wantPostings = input.output !== 'summaries';
  const wantSummaries = input.output !== 'postings';
  let open = true;

  await mapPool(valid, deps.concurrency ?? 5, async (ref) => {
    if (!open) return;
    let board: BoardResult | null;
    try {
      board = await fetchBoard(deps.http, ref, input.includeDescription);
    } catch (e) {
      report.companiesFailed.push({ company: ref.raw, error: e instanceof Error ? e.message : String(e) });
      deps.log(`Failed: ${ref.raw}: ${String(e)}`);
      return;
    }
    if (!board) {
      report.companiesNotFound.push(ref.raw);
      return;
    }
    report.companiesFound++;

    let matched = board.postings.filter((p) => matchesFilters(p, input, now()));
    matched.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
    if (input.maxPostingsPerCompany > 0) matched = matched.slice(0, input.maxPostingsPerCompany);
    report.postingsMatched += matched.length;

    const domain = companyDomain(board);
    const isNew = (id: string) => (deps.seen ? !deps.seen.has(id) : true);
    const newOnes = matched.filter((p) => isNew(postingRecordId(p)));
    report.newPostings += deps.seen ? newOnes.length : 0;

    if (wantPostings && open) {
      const toSave = input.onlyNew ? newOnes : matched;
      const records = toSave.map((p) =>
        SignalRecord.parse(
          toPostingRecord(board!, p, {
            observedAt,
            isNew: isNew(postingRecordId(p)),
            includeDescription: input.includeDescription,
            domain,
          }),
        ),
      );
      if (records.length) {
        open = await deps.push(records, EVENTS.posting);
        report.postingsSaved += records.length;
      }
    }
    if (wantSummaries && open && (!input.onlyNew || newOnes.length > 0)) {
      const rec = SignalRecord.parse(
        toSummaryRecord(board, matched, { observedAt, now: now(), newCount: deps.seen ? newOnes.length : 0, domain }),
      );
      open = await deps.push([rec], EVENTS.summary);
      report.summariesSaved++;
    }
    // Mark as seen only what the user actually received or could have received.
    deps.seen?.add(matched.map(postingRecordId));
    if (!open) report.stoppedAtSpendLimit = true;
  });

  return report;
}

async function fetchBoard(http: HttpClient, ref: Exclude<CompanyRef, { kind: 'invalid' }>, withContent: boolean): Promise<BoardResult | null> {
  if (ref.kind === 'board') {
    if (ref.ats === 'greenhouse') return fetchGreenhouse(http, ref.slug, withContent);
    if (ref.ats === 'lever') return fetchLever(http, ref.slug, ref.region);
    return fetchAshby(http, ref.slug);
  }
  // Bare name: first board that exists and has jobs wins; an empty board is kept only if nothing better is found.
  let empty: BoardResult | null = null;
  for (const f of [
    () => fetchGreenhouse(http, ref.slug, withContent),
    () => fetchLever(http, ref.slug),
    () => fetchAshby(http, ref.slug),
  ]) {
    const b = await f();
    if (b && b.postings.length) return b;
    if (b && !empty) empty = b;
  }
  return empty;
}

function dedupeRefs(refs: CompanyRef[]): CompanyRef[] {
  const seen = new Set<string>();
  return refs.filter((r) => {
    const key = r.kind === 'board' ? `${r.ats}:${r.slug.toLowerCase()}` : r.kind === 'auto' ? `auto:${r.slug.toLowerCase()}` : `x:${r.raw}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
