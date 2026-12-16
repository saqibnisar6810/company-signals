import { z } from 'zod';

/** USAspending contract award type codes. */
export const AWARD_TYPES = {
  definitive: 'D',
  purchase_order: 'B',
  delivery_order: 'C',
  bpa_call: 'A',
} as const;
export type AwardTypeName = keyof typeof AWARD_TYPES;

const STATE = /^[A-Z]{2}$/;
const NAICS = /^\d{2,6}$/;

export const Input = z.object({
  daysBack: z.number().int().min(1).max(365).default(7),
  naicsCodes: z.array(z.string().trim().regex(NAICS, 'NAICS codes are 2 to 6 digits')).max(100).default([]),
  keywords: z.array(z.string().trim().min(3, 'Keywords need at least 3 letters')).max(20).default([]),
  agencies: z.array(z.string().trim().min(2)).max(20).default([]),
  states: z
    .array(z.string().trim().toUpperCase().regex(STATE, 'Use 2-letter state codes like TX'))
    .max(60)
    .default([]),
  minAmount: z.number().min(0).default(0),
  maxAmount: z.number().min(0).default(0),
  awardTypes: z
    .array(z.enum(Object.keys(AWARD_TYPES) as [AwardTypeName, ...AwardTypeName[]]))
    .default(['definitive', 'purchase_order', 'delivery_order', 'bpa_call']),
  maxResults: z.number().int().min(1).max(5000).default(200),
  onlyNew: z.boolean().default(false),
  stateKey: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9\-_.]{1,100}$/, 'Use letters, numbers, dots, dashes or underscores')
    .default('default'),
});
export type Input = z.infer<typeof Input>;
