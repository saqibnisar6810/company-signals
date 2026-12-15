import { createHash } from 'node:crypto';

/** Stable short id from parts, e.g. stableId('greenhouse', 'acme', '12345'). */
export function stableId(...parts: Array<string | number>): string {
  const h = createHash('sha256');
  h.update(parts.map((p) => String(p).trim().toLowerCase()).join('␟'));
  return h.digest('hex').slice(0, 24);
}
