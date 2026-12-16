import type { HttpClient } from '@company-signals/core';
import { AWARD_TYPES, type Input } from './input.js';

export const SEARCH_URL = 'https://api.usaspending.gov/api/v2/search/spending_by_award/';
export const PAGE_SIZE = 100;

export const FIELDS = [
  'Award ID',
  'Recipient Name',
  'Recipient UEI',
  'recipient_id',
  'Start Date',
  'End Date',
  'Award Amount',
  'Description',
  'Awarding Agency',
  'Awarding Sub Agency',
  'Contract Award Type',
  'NAICS',
  'PSC',
  'Recipient Location',
  'Primary Place of Performance',
  'generated_internal_id',
  'Base Obligation Date',
] as const;

export interface CodeDesc {
  code: string | null;
  description: string | null;
}
export interface Location {
  location_country_code?: string | null;
  country_name?: string | null;
  state_code?: string | null;
  city_name?: string | null;
  zip5?: string | null;
}
export interface Award {
  'Award ID': string;
  'Recipient Name': string | null;
  'Recipient UEI': string | null;
  recipient_id?: string | null;
  'Start Date': string | null;
  'End Date': string | null;
  'Award Amount': number | null;
  Description: string | null;
  'Awarding Agency': string | null;
  'Awarding Sub Agency': string | null;
  'Contract Award Type': string | null;
  NAICS: CodeDesc | null;
  PSC: CodeDesc | null;
  'Recipient Location': Location | null;
  'Primary Place of Performance': Location | null;
  generated_internal_id: string;
  'Base Obligation Date': string | null;
}
export interface SearchResponse {
  results: Award[];
  page_metadata: { page: number; hasNext: boolean };
}

export function dateRange(daysBack: number, now: number): { start_date: string; end_date: string } {
  const end = new Date(now);
  const start = new Date(now - daysBack * 86_400_000);
  return { start_date: start.toISOString().slice(0, 10), end_date: end.toISOString().slice(0, 10) };
}

/** Builds the USAspending filter for new contract awards matching the user's input. */
export function buildFilters(input: Input, now: number): Record<string, unknown> {
  const filters: Record<string, unknown> = {
    award_type_codes: input.awardTypes.map((t) => AWARD_TYPES[t]),
    time_period: [{ ...dateRange(input.daysBack, now), date_type: 'new_awards_only' }],
  };
  if (input.naicsCodes.length) filters.naics_codes = { require: input.naicsCodes };
  if (input.keywords.length) filters.keywords = input.keywords;
  if (input.agencies.length) {
    filters.agencies = input.agencies.map((name) => ({ type: 'awarding', tier: 'toptier', name }));
  }
  if (input.states.length) {
    filters.place_of_performance_locations = input.states.map((state) => ({ country: 'USA', state }));
  }
  if (input.minAmount > 0 || input.maxAmount > 0) {
    const bound: Record<string, number> = {};
    if (input.minAmount > 0) bound.lower_bound = input.minAmount;
    if (input.maxAmount > 0) bound.upper_bound = input.maxAmount;
    filters.award_amounts = [bound];
  }
  return filters;
}

export function searchBody(filters: Record<string, unknown>, page: number, limit = PAGE_SIZE, fields: readonly string[] = FIELDS) {
  return { filters, fields, sort: 'Base Obligation Date', order: 'desc', limit, page };
}

export async function searchPage(http: HttpClient, filters: Record<string, unknown>, page: number): Promise<SearchResponse> {
  const res = await http.postJson<SearchResponse>(SEARCH_URL, searchBody(filters, page));
  return res ?? { results: [], page_metadata: { page, hasNext: false } };
}

/**
 * Of the given awards, returns the internal ids that USAspending files under sole proprietors,
 * by asking again for the same award ids with the sole-proprietorship recipient type.
 */
export async function soleProprietorIds(http: HttpClient, filters: Record<string, unknown>, awards: Award[]): Promise<Set<string>> {
  const ids = [...new Set(awards.map((a) => a['Award ID']).filter(Boolean))];
  const out = new Set<string>();
  if (!ids.length) return out;
  const f = { ...filters, award_ids: ids, recipient_type_names: ['sole_proprietorship'] };
  for (let page = 1; page <= 5; page++) {
    const res = await http.postJson<SearchResponse>(SEARCH_URL, searchBody(f, page, PAGE_SIZE, ['Award ID', 'generated_internal_id', 'Base Obligation Date']));
    for (const r of res?.results ?? []) out.add(r.generated_internal_id);
    if (!res?.page_metadata.hasNext) break;
  }
  return out;
}
