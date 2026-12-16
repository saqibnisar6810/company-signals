import { stableId, truncate } from '@company-signals/core';
import type { Award, Location } from './usaspending.js';

export const SOURCE = { name: 'USAspending.gov API', url: 'https://api.usaspending.gov/docs/endpoints' };

const BUSINESS_WORDS =
  /\b(LLC|L\.L\.C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|LP|LLP|PLLC|PC|PA|GROUP|HOLDINGS|PARTNERS|ASSOCIATES|ENTERPRISES?|SERVICES?|SOLUTIONS|SYSTEMS|TECHNOLOG(Y|IES)|CONSULTING|CONSTRUCTION|CONTRACTORS?|INDUSTRIES|INTERNATIONAL|SUPPLY|LABS?|SOCIEDAD|S\.?A\.?|GMBH|AG|TRUST|FOUNDATION|UNIVERSITY|COLLEGE|INSTITUTE|ASSOCIATION|AGENCY|CENTER|CENTRE|HOSPITAL|CLINIC|FARMS?|BROTHERS|BROS|SONS)\b\.?/i;
const HIDDEN_NAMES = /^(MULTIPLE RECIPIENTS|REDACTED|MISCELLANEOUS)/i;

/** True when the recipient name shows it is an organisation and not a person. */
export function looksLikeOrganisation(name: string): boolean {
  return BUSINESS_WORDS.test(name.replace(/,/g, ' '));
}

/**
 * Company data only: drop awards to sole proprietors that trade under a person's name,
 * and awards whose recipient USAspending hides.
 */
export function keepAward(a: Award, soleProps: Set<string>): boolean {
  const name = (a['Recipient Name'] ?? '').trim();
  if (!name || HIDDEN_NAMES.test(name)) return false;
  if (soleProps.has(a.generated_internal_id) && !looksLikeOrganisation(name)) return false;
  return true;
}

export function awardRecordId(a: Award): string {
  return stableId('contract-award', a.generated_internal_id);
}

export function awardUrl(a: Award): string {
  return `https://www.usaspending.gov/award/${encodeURIComponent(a.generated_internal_id)}`;
}

function place(l: Location | null | undefined) {
  return {
    city: titleCase(l?.city_name ?? null),
    state: l?.state_code ?? null,
    country: l?.location_country_code ?? null,
    zip: l?.zip5 ?? null,
  };
}

export function titleCase(s: string | null): string | null {
  if (!s) return s;
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export function formatUsd(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return 'an undisclosed amount';
  const abs = Math.abs(n);
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

function toIsoDate(d: string | null): string | null {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return null;
  return `${d.slice(0, 10)}T00:00:00.000Z`;
}

export function toAwardRecord(a: Award, opts: { observedAt: string; isNew: boolean }) {
  const recipient = (a['Recipient Name'] ?? '').trim();
  const agency = a['Awarding Agency'] ?? 'a federal agency';
  const rl = place(a['Recipient Location']);
  const pp = place(a['Primary Place of Performance']);
  return {
    recordId: awardRecordId(a),
    signalType: 'contract' as const,
    company: {
      name: recipient,
      domain: null,
      sourceCompanyId: a['Recipient UEI'] ? `uei:${a['Recipient UEI']}` : `usaspending:${a.recipient_id ?? a.generated_internal_id}`,
      country: rl.country,
    },
    title: `${recipient} won ${formatUsd(a['Award Amount'])} from ${agency}`,
    url: awardUrl(a),
    eventDate: toIsoDate(a['Base Obligation Date']),
    observedAt: opts.observedAt,
    isNew: opts.isNew,
    source: SOURCE,
    details: {
      recordKind: 'contract_award',
      awardId: a['Award ID'],
      usaspendingId: a.generated_internal_id,
      amountUsd: a['Award Amount'],
      awardType: a['Contract Award Type'],
      awardedOn: a['Base Obligation Date'],
      startDate: a['Start Date'],
      endDate: a['End Date'],
      awardingAgency: a['Awarding Agency'],
      awardingSubAgency: a['Awarding Sub Agency'],
      naicsCode: a.NAICS?.code ?? null,
      naicsDescription: titleCase(a.NAICS?.description ?? null),
      pscCode: a.PSC?.code ?? null,
      pscDescription: titleCase(a.PSC?.description ?? null),
      description: a.Description ? truncate(a.Description, 500) : null,
      recipientUei: a['Recipient UEI'],
      recipientCity: rl.city,
      recipientState: rl.state,
      recipientZip: rl.zip,
      workCity: pp.city,
      workState: pp.state,
      workCountry: pp.country,
    },
  };
}
