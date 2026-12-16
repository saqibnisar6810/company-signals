import { z } from 'zod';

const terms = z.array(z.string().trim().min(1).max(200)).max(200).default([]);

export const Input = z.object({
  keywords: terms,
  excludeKeywords: terms,
  locations: terms,
  remoteOnly: z.boolean().default(false),
  postedWithinDays: z.number().int().min(0).max(3650).default(7),
  companies: z.array(z.string().trim().min(1).max(200)).max(5000).default([]),
  ats: z.array(z.enum(['greenhouse', 'lever', 'ashby'])).default([]),
  includeDescription: z.boolean().default(false),
  onlyNew: z.boolean().default(false),
  stateKey: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9\-_.]{1,100}$/, 'Use letters, numbers, dots, dashes or underscores')
    .default('default'),
  maxResults: z.number().int().min(1).max(200_000).default(1000),
});
export type Input = z.infer<typeof Input>;
