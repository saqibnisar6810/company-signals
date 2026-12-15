import { z } from 'zod';

/**
 * One shared record shape for every tool in the suite, so a user can merge
 * hiring, funding and contract signals into one sheet or one n8n flow.
 * Company data only: no person-level fields, by design.
 */
export const SignalType = z.enum(['hiring', 'funding', 'contract', 'new_company']);
export type SignalType = z.infer<typeof SignalType>;

export const SignalRecord = z.object({
  /** Stable id for this signal, the same across runs. Used for only-new mode. */
  recordId: z.string().min(8),
  signalType: SignalType,
  company: z.object({
    name: z.string().min(1),
    /** Bare domain like "acme.com", when known. */
    domain: z.string().nullable(),
    /** The id the source uses for this company (board token, CIK, UEI, company number). */
    sourceCompanyId: z.string().min(1),
    country: z.string().nullable(),
  }),
  /** One-line human title, e.g. "Senior Backend Engineer" or "Form D: $4.5M raised". */
  title: z.string().min(1),
  /** Link to the original public page. */
  url: z.string().url(),
  /** When the source says the event happened (ISO date-time), if it says. */
  eventDate: z.string().datetime({ offset: true }).nullable(),
  /** When this run saw the record (ISO date-time). */
  observedAt: z.string().datetime({ offset: true }),
  /** True when this record was not in any earlier run with the same state key. */
  isNew: z.boolean(),
  source: z.object({
    name: z.string(),
    url: z.string().url(),
  }),
  /** Tool-specific fields. Kept flat so they map to spreadsheet columns. */
  details: z.record(z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.string())])),
});
export type SignalRecord = z.infer<typeof SignalRecord>;
