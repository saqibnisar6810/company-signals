import { readFileSync } from 'node:fs';
import { HttpClient, MemoryKeyValue, SeenStore, SignalRecord } from '@company-signals/core';
import { describe, expect, it } from 'vitest';
import { formatUsd, keepAward, looksLikeOrganisation, toAwardRecord } from '../src/build.js';
import { Input } from '../src/input.js';
import { runContractWinners } from '../src/run.js';
import { buildFilters, type Award, type SearchResponse } from '../src/usaspending.js';

const fixture = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8')) as SearchResponse;
const page = fixture('awards-page.json');
const soleProps = fixture('sole-proprietors.json');
const NOW = Date.parse('2026-12-16T08:00:00Z');
const noSleep = async () => {};

describe('input and filters', () => {
  it('applies defaults', () => {
    const i = Input.parse({});
    expect(i.daysBack).toBe(7);
    expect(i.maxResults).toBe(200);
    expect(i.awardTypes).toHaveLength(4);
  });

  it('rejects bad codes', () => {
    expect(Input.safeParse({ naicsCodes: ['54A'] }).success).toBe(false);
    expect(Input.safeParse({ states: ['Texas'] }).success).toBe(false);
    expect(Input.parse({ states: ['tx'] }).states).toEqual(['TX']);
  });

  it('builds a new-awards filter', () => {
    const f = buildFilters(Input.parse({ daysBack: 30, naicsCodes: ['5415'], states: ['VA'], minAmount: 1000, agencies: ['Department of Defense'], awardTypes: ['definitive', 'purchase_order'] }), NOW);
    expect(f.award_type_codes).toEqual(['D', 'B']);
    expect(f.time_period).toEqual([{ start_date: '2026-11-16', end_date: '2026-12-16', date_type: 'new_awards_only' }]);
    expect(f.naics_codes).toEqual({ require: ['5415'] });
    expect(f.place_of_performance_locations).toEqual([{ country: 'USA', state: 'VA' }]);
    expect(f.award_amounts).toEqual([{ lower_bound: 1000 }]);
    expect(f.agencies).toEqual([{ type: 'awarding', tier: 'toptier', name: 'Department of Defense' }]);
  });
});

describe('company data only', () => {
  it('tells organisations from people', () => {
    for (const n of ['BOOZ ALLEN HAMILTON INC', 'CONNECT MEDICAL GROUP LLC', 'BLUELINE ENTERPRISES LLC', 'PROYECTOS INGENIERIA ARQUITECTURA SOCIEDAD ANONIMA', 'THE HASKELL COMPANY']) {
      expect(looksLikeOrganisation(n), n).toBe(true);
    }
    for (const n of ['CODY-ARON DEBRA R', 'EVERHART II DONALD', 'CLARKE ROBERT JAMES', 'ROBERT KRAIZA']) {
      expect(looksLikeOrganisation(n), n).toBe(false);
    }
  });

  it('drops sole proprietors named after a person and hidden recipients', () => {
    const ids = new Set(soleProps.results.map((r) => r.generated_internal_id));
    const kept = soleProps.results.filter((a) => keepAward(a, ids)).map((a) => a['Recipient Name']);
    expect(kept).toContain('CONNECT MEDICAL GROUP LLC');
    expect(kept).not.toContain('ROBERT KRAIZA');
    expect(kept).not.toContain('CODY-ARON DEBRA R');
    const hidden = { ...page.results[0]!, 'Recipient Name': 'MULTIPLE RECIPIENTS' } as Award;
    expect(keepAward(hidden, new Set())).toBe(false);
    // A person-like name that is not filed as a sole proprietor is kept.
    expect(keepAward({ ...page.results[0]!, 'Recipient Name': 'ROBERT KRAIZA' } as Award, new Set())).toBe(true);
  });
});

describe('records', () => {
  it('maps a real award to the shared record', () => {
    const rec = SignalRecord.parse(toAwardRecord(page.results[0]!, { observedAt: new Date(NOW).toISOString(), isNew: true }));
    expect(rec.signalType).toBe('contract');
    expect(rec.company).toEqual({ name: 'BOOZ ALLEN HAMILTON INC', domain: null, sourceCompanyId: 'uei:JCBMLGPE6Z71', country: 'USA' });
    expect(rec.title).toBe('BOOZ ALLEN HAMILTON INC won $718.2M from General Services Administration');
    expect(rec.url).toBe('https://www.usaspending.gov/award/CONT_AWD_47QFRA24F0006_4732_47QTCK18D0004_4732');
    expect(rec.eventDate).toBe('2024-04-19T00:00:00.000Z');
    expect(rec.details.naicsCode).toBe('541512');
    expect(rec.details.naicsDescription).toBe('Computer Systems Design Services');
    expect(rec.details.recipientCity).toBe('Mclean');
    expect(rec.details.workState).toBe('VA');
    expect(JSON.stringify(rec)).not.toContain('GREENSBORO');
  });

  it('formats amounts', () => {
    expect(formatUsd(5555)).toBe('$6K');
    expect(formatUsd(40_000_000)).toBe('$40M');
    expect(formatUsd(1_911_039.94)).toBe('$1.9M');
    expect(formatUsd(232.8)).toBe('$233');
    expect(formatUsd(null)).toBe('an undisclosed amount');
  });
});

function fakeApi(pages: Award[][], soleIds: string[] = []) {
  const calls: Array<{ body: any }> = [];
  const http = new HttpClient({
    sleep: noSleep,
    minIntervalMs: 0,
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      calls.push({ body });
      if (body.filters.recipient_type_names) {
        expect(body.fields).toContain(body.sort);
        const results = pages.flat().filter((a) => soleIds.includes(a.generated_internal_id) && body.filters.award_ids.includes(a['Award ID']));
        return Response.json({ results, page_metadata: { page: 1, hasNext: false } });
      }
      expect(body.fields).toContain(body.sort);
      const results = pages[body.page - 1] ?? [];
      return Response.json({ results, page_metadata: { page: body.page, hasNext: body.page < pages.length } });
    },
  });
  return { http, calls };
}

describe('run', () => {
  const awards = page.results;
  const pushed: SignalRecord[] = [];
  const deps = (http: HttpClient, seen: SeenStore | null = null, limitAfter = Infinity) => ({
    http,
    seen,
    log: () => {},
    now: () => NOW,
    push: async (records: SignalRecord[], event: string) => {
      expect(event).toBe('contract-award');
      pushed.push(...records);
      return pushed.length < limitAfter;
    },
  });

  it('pages, drops people and stops at maxResults', async () => {
    pushed.length = 0;
    const person = { ...awards[1]!, 'Recipient Name': 'ROBERT KRAIZA', generated_internal_id: 'CONT_AWD_X' } as Award;
    const { http, calls } = fakeApi([[awards[0]!, person, awards[2]!], [awards[3]!, awards[4]!]], ['CONT_AWD_X']);
    const report = await runContractWinners(Input.parse({ maxResults: 3 }), deps(http));
    expect(pushed.map((r) => r.company.name)).toEqual(['BOOZ ALLEN HAMILTON INC', 'ACCENTURE FEDERAL SERVICES LLC', 'MINBURN TECHNOLOGY GROUP, LLC']);
    expect(report.awardsSkippedPeople).toBe(1);
    expect(report.reachedMaxResults).toBe(true);
    expect(calls.filter((c) => !c.body.filters.recipient_type_names).map((c) => c.body.page)).toEqual([1, 2]);
  });

  it('only-new mode returns each award once across runs', async () => {
    const kv = new MemoryKeyValue();
    const runOnce = async () => {
      pushed.length = 0;
      const seen = new SeenStore(kv, 'seen-test', 180, 200_000, () => NOW);
      await seen.load();
      const { http } = fakeApi([awards.slice(0, 3)]);
      const r = await runContractWinners(Input.parse({ onlyNew: true }), deps(http, seen));
      await seen.save();
      return r;
    };
    const first = await runOnce();
    expect(first.awardsSaved).toBe(3);
    expect(first.newAwards).toBe(3);
    const second = await runOnce();
    expect(second.awardsSaved).toBe(0);
    expect(second.newAwards).toBe(0);
  });

  it('stops at the spend limit', async () => {
    pushed.length = 0;
    const { http } = fakeApi([awards.slice(0, 2), awards.slice(2)]);
    const report = await runContractWinners(Input.parse({}), deps(http, null, 1));
    expect(report.stoppedAtSpendLimit).toBe(true);
    expect(report.pagesRead).toBe(1);
  });
});
