import { SignalRecord, type HttpClient, type SeenStore } from '@company-signals/core';
import { awardRecordId, keepAward, toAwardRecord } from './build.js';
import type { Input } from './input.js';
import { buildFilters, PAGE_SIZE, searchPage, soleProprietorIds } from './usaspending.js';

export const EVENTS = { award: 'contract-award' } as const;

export interface RunDeps {
  http: HttpClient;
  seen: SeenStore | null;
  /** Saves records and charges the event. Returns false once the user's spend limit is reached. */
  push: (records: SignalRecord[], event: string) => Promise<boolean>;
  log: (msg: string) => void;
  now?: () => number;
}

export interface RunReport {
  awardsRead: number;
  awardsSkippedPeople: number;
  awardsSaved: number;
  newAwards: number;
  pagesRead: number;
  stoppedAtSpendLimit: boolean;
  reachedMaxResults: boolean;
  dateFrom: string;
  dateTo: string;
}

export async function runContractWinners(input: Input, deps: RunDeps): Promise<RunReport> {
  const now = deps.now ?? Date.now;
  const observedAt = new Date(now()).toISOString();
  const filters = buildFilters(input, now());
  const period = (filters.time_period as Array<{ start_date: string; end_date: string }>)[0]!;
  const report: RunReport = {
    awardsRead: 0,
    awardsSkippedPeople: 0,
    awardsSaved: 0,
    newAwards: 0,
    pagesRead: 0,
    stoppedAtSpendLimit: false,
    reachedMaxResults: false,
    dateFrom: period.start_date,
    dateTo: period.end_date,
  };

  const maxPages = Math.ceil(5000 / PAGE_SIZE) + 20;
  const emitted = new Set<string>();
  for (let page = 1; page <= maxPages; page++) {
    const res = await searchPage(deps.http, filters, page);
    report.pagesRead++;
    report.awardsRead += res.results.length;
    if (!res.results.length) break;

    const soleProps = await soleProprietorIds(deps.http, filters, res.results);
    const kept = res.results.filter((a) => {
      const ok = keepAward(a, soleProps);
      if (!ok) report.awardsSkippedPeople++;
      return ok && !emitted.has(a.generated_internal_id);
    });

    const isNew = (id: string) => (deps.seen ? !deps.seen.has(id) : true);
    const fresh = kept.filter((a) => isNew(awardRecordId(a)));
    if (deps.seen) report.newAwards += fresh.length;
    let toSave = input.onlyNew ? fresh : kept;
    const room = input.maxResults - report.awardsSaved;
    if (toSave.length > room) {
      toSave = toSave.slice(0, room);
      report.reachedMaxResults = true;
    }

    if (toSave.length) {
      const records = toSave.map((a) => SignalRecord.parse(toAwardRecord(a, { observedAt, isNew: isNew(awardRecordId(a)) })));
      const open = await deps.push(records, EVENTS.award);
      report.awardsSaved += records.length;
      for (const a of toSave) emitted.add(a.generated_internal_id);
      deps.seen?.add(toSave.map(awardRecordId));
      if (!open) {
        report.stoppedAtSpendLimit = true;
        break;
      }
    }
    if (report.awardsSaved >= input.maxResults) {
      report.reachedMaxResults = true;
      break;
    }
    if (!res.page_metadata.hasNext) break;
  }
  return report;
}
