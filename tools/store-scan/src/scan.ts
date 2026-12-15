import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { HttpClient } from '../../../packages/core/src/http.js';
import { judge, toMarkdown, type StoreItem } from './lib.js';

// Public Store search, no token needed: https://docs.apify.com/api/v2/store-get
const STORE = 'https://api.apify.com/v2/store';

const cfg = JSON.parse(readFileSync(new URL('../searches.json', import.meta.url), 'utf8')) as {
  tools: Array<{ tool: string; terms: string[]; outsideChannel: boolean }>;
};
const http = new HttpClient({ userAgent: 'company-signals-store-scan/0.1', minIntervalMs: 500 });
const date = new Date().toISOString().slice(0, 10);
const raw: Record<string, StoreItem[]> = {};

const rows = [];
for (const t of cfg.tools) {
  const items: StoreItem[] = [];
  for (const term of t.terms) {
    const res = await http.getJson<{ data?: { items?: StoreItem[] } }>(
      `${STORE}?search=${encodeURIComponent(term)}&limit=20&sortBy=popularity`,
    );
    items.push(...(res?.data?.items ?? []));
  }
  raw[t.tool] = items;
  rows.push(judge(t.tool, items, t.outsideChannel));
}

mkdirSync('reports', { recursive: true });
const md = toMarkdown(rows, date);
writeFileSync(`reports/store-scan-${date}.md`, md);
writeFileSync(`reports/store-scan-${date}.json`, JSON.stringify({ date, rows, raw }, null, 2));
process.stdout.write(md);
