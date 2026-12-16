import { appendFileSync, readFileSync } from 'node:fs';
import {
  buildParts,
  COMPANIES_KEY,
  companyKey,
  DAILY_WINDOW_DAYS,
  fetchAshby,
  fetchGreenhouse,
  fetchLever,
  FIRST_SEEN_KEY,
  gunzipJson,
  gzipJson,
  INDEX_STORE_NAME,
  MAX_MISSES,
  isoDay,
  META_KEY,
  toIndexJob,
  type BoardResult,
  type IndexCompany,
  type IndexJob,
  type IndexMeta,
} from '@company-signals/ats';
import { HttpClient, mapPool } from '@company-signals/core';
import { ApifyStore } from './apify.js';
import {
  afterCheck,
  boardFromSeed,
  boardsFromCdx,
  countByAts,
  dueForRefresh,
  newCandidates,
  summaryMarkdown,
  type BoardRef,
  type RefreshStats,
} from './lib.js';

// Builds the shared jobs index that the Jobs Feed tool reads.
//   discover: finds company boards in Common Crawl's public index and adds the ones that answer.
//   refresh:  reads every board, writes the index parts, then swaps META to the new build.
// Runs on GitHub Actions with the APIFY_TOKEN secret. Nothing here is charged to users.
const mode = process.argv[2];
const token = process.env.APIFY_TOKEN;
if (!token || (mode !== 'discover' && mode !== 'refresh')) {
  console.error('Usage: APIFY_TOKEN=... tsx src/main.ts discover|refresh');
  process.exit(2);
}
const env = (k: string, d: number) => (process.env[k] ? Number(process.env[k]) : d);
const started = Date.now();
const today = isoDay(started);
const UA = 'company-signals-jobs-index/0.1 (+https://apify.com/company-signals)';

const store = await ApifyStore.open(token, process.env.INDEX_STORE ?? INDEX_STORE_NAME);
console.log(`Index store ${store.username}~${store.name}`);
const companies = (await readGz<IndexCompany[]>(COMPANIES_KEY)) ?? [];
console.log(`Known boards: ${companies.length}`);

const boards = new HttpClient({ userAgent: UA, minIntervalMs: env('BOARD_INTERVAL_MS', 100), retries: 3, timeoutMs: 30_000, backoffMs: 2_000 });

if (mode === 'discover') await discover();
else await refresh();

async function discover(): Promise<void> {
  const found: BoardRef[] = [];
  const seeds = JSON.parse(readFileSync(new URL('../seeds.json', import.meta.url), 'utf8')) as { boards: string[] };
  for (const s of seeds.boards) {
    const b = boardFromSeed(s);
    if (b) found.push(b);
  }
  found.push(...(await fromCommonCrawl()));
  const candidates = newCandidates(found, companies).slice(0, env('MAX_NEW', 30_000));
  console.log(`Boards found: ${found.length}; new to check: ${candidates.length}`);

  let added = 0;
  let failed = 0;
  await mapPool(interleave(candidates), env('CONCURRENCY', 24), async (b, i) => {
    try {
      const res = await readBoard(b);
      if (res) {
        companies.push({ ats: b.ats, slug: b.slug, name: res.companyName, ...(b.region === 'eu' ? { region: 'eu' as const } : {}), jobs: res.postings.length, checked: today, misses: 0 });
        added++;
      }
    } catch {
      failed++;
    }
    if (i % 2000 === 0) console.log(`checked ${i}/${candidates.length}, added ${added}`);
  });
  await writeGz(COMPANIES_KEY, companies);
  const byAts = countByAts(companies);
  const line = `Discovery: ${found.length} boards found, ${candidates.length} new checked, ${added} added, ${failed} failed. Now ${companies.length} boards (Greenhouse ${byAts.greenhouse}, Lever ${byAts.lever}, Ashby ${byAts.ashby}).`;
  console.log(line);
  summary(`## Discovery ${today}\n\n${line}\n`);
}

async function fromCommonCrawl(): Promise<BoardRef[]> {
  const cc = new HttpClient({ userAgent: UA, minIntervalMs: 1_500, retries: 6, backoffMs: 5_000, timeoutMs: 180_000 });
  const colls = (await cc.getJson<Array<{ id: string; 'cdx-api': string }>>('https://index.commoncrawl.org/collinfo.json')) ?? [];
  const use = colls.slice(0, env('CC_COLLECTIONS', 1));
  const patterns = ['boards.greenhouse.io/*', 'job-boards.greenhouse.io/*', 'jobs.lever.co/*', 'jobs.eu.lever.co/*', 'jobs.ashbyhq.com/*'];
  const maxPages = env('CC_MAX_PAGES', 150);
  const out = new Map<string, BoardRef>();
  for (const c of use) {
    for (const p of patterns) {
      const base = `${c['cdx-api']}?url=${encodeURIComponent(p)}&output=json&fl=url&filter=status:200`;
      let pages = 0;
      try {
        pages = (await cc.getJson<{ pages: number }>(`${base}&showNumPages=true`))?.pages ?? 0;
      } catch (e) {
        console.log(`${c.id} ${p}: could not count pages (${(e as Error).message.slice(0, 120)})`);
        continue;
      }
      const before = out.size;
      let ok = 0;
      for (let page = 0; page < Math.min(pages, maxPages); page++) {
        try {
          const text = await cc.getText(`${base}&page=${page}`);
          if (text) for (const b of boardsFromCdx(text)) out.set(companyKey(b.ats, b.slug), b);
          ok++;
        } catch (e) {
          console.log(`${c.id} ${p} page ${page}: ${(e as Error).message.slice(0, 120)}`);
        }
      }
      console.log(`${c.id} ${p}: ${ok}/${pages} pages read${pages > maxPages ? ` (capped at ${maxPages})` : ''}, ${out.size - before} new boards`);
    }
  }
  return [...out.values()];
}

async function refresh(): Promise<void> {
  const prevMeta = await readJson<IndexMeta>(META_KEY);
  const firstSeen = (await readGz<Record<string, string>>(FIRST_SEEN_KEY)) ?? {};
  const due = dueForRefresh(companies, today);
  console.log(`Boards due today: ${due.length}`);

  const stats: RefreshStats = { checked: due.length, found: 0, notFound: 0, failed: 0, failures: [], seconds: 0 };
  const jobs: IndexJob[] = [];
  const updated = new Map<string, IndexCompany>();
  await mapPool(interleave(due), env('CONCURRENCY', 24), async (c, i) => {
    const key = companyKey(c.ats, c.slug);
    try {
      const res = await readBoard(c, c.name);
      updated.set(key, afterCheck(c, res ? { jobs: res.postings.length, name: res.companyName } : null, today));
      if (!res) {
        stats.notFound++;
        return;
      }
      stats.found++;
      for (const p of res.postings) {
        const j = toIndexJob(p, res.companyName, firstSeen[`${p.ats}:${p.slug}:${p.jobId}`] ?? today);
        jobs.push(j);
      }
    } catch (e) {
      stats.failed++;
      if (stats.failures.length < 50) stats.failures.push(`${key}: ${(e as Error).message.slice(0, 160)}`);
    }
    if (i % 2000 === 0) console.log(`checked ${i}/${due.length}, ${jobs.length} jobs so far`);
  });
  stats.seconds = (Date.now() - started) / 1000;

  // Do not replace a good index with a broken one: stop if many boards failed or the job count collapsed.
  const failRate = due.length ? stats.failed / due.length : 0;
  if (failRate > env('MAX_FAIL_RATE', 0.1)) fail(`${stats.failed} of ${due.length} boards failed (${Math.round(failRate * 100)}%). Kept the previous index.`, stats);
  if (prevMeta && jobs.length < prevMeta.jobs * 0.5) fail(`Only ${jobs.length} jobs against ${prevMeta.jobs} last time. Kept the previous index.`, stats);
  if (!jobs.length) fail('No jobs found at all. Kept the previous index.', stats);

  // Dedupe (a board can be listed under two spellings) and keep the first-seen days for jobs still open.
  const unique = [...new Map(jobs.map((j) => [j.id, j])).values()];
  const nextFirstSeen: Record<string, string> = {};
  for (const j of unique) nextFirstSeen[j.id] = j.f;

  const build = `B${new Date(started).toISOString().replace(/[-:T]/g, '').slice(0, 12)}`;
  const parts = buildParts(unique, build, today);
  let bytes = 0;
  await mapPool(parts, 4, async (p) => {
    const gz = gzipJson(p.items);
    bytes += gz.length;
    await store.put(p.key, gz, 'application/octet-stream');
  });

  const nextCompanies = companies.map((c) => updated.get(companyKey(c.ats, c.slug)) ?? c).filter((c) => c.misses < MAX_MISSES);
  const live = nextCompanies.filter((c) => c.misses === 0 && c.checked);
  const meta: IndexMeta = {
    version: 1,
    build,
    updatedAt: new Date().toISOString(),
    companies: live.length,
    companiesByAts: countByAts(live),
    jobs: unique.length,
    dailyWindowDays: DAILY_WINDOW_DAYS,
    parts: parts.map(({ key, day, jobs: n }) => ({ key, day, jobs: n })),
  };
  // META is the switch: readers follow it, so it goes last, after every part it names exists.
  await store.put(META_KEY, JSON.stringify(meta), 'application/json; charset=utf-8');
  await writeGz(COMPANIES_KEY, nextCompanies);
  await writeGz(FIRST_SEEN_KEY, nextFirstSeen);

  // Old builds' parts go once META no longer names them.
  const keep = new Set(parts.map((p) => p.key));
  const stale = (await store.keys()).filter((k) => /^B\d{12}-/.test(k) && !keep.has(k));
  await mapPool(stale, 4, (k) => store.delete(k));

  // Check that a reader with no token can get the index, as the Jobs Feed tool will.
  const anon = await fetch(store.publicRecordUrl(META_KEY));
  const anonOk = anon.ok && ((await anon.json()) as IndexMeta).build === build;
  const md = summaryMarkdown(meta, stats, unique, today, bytes) + `\n\nPublic read check: ${anonOk ? 'ok' : `FAILED (${anon.status})`}. Old parts deleted: ${stale.length}.\n`;
  console.log(md);
  summary(md);
  if (!anonOk) process.exit(1);
}

async function readBoard(b: BoardRef, knownName?: string): Promise<BoardResult | null> {
  if (b.ats === 'greenhouse') return fetchGreenhouse(boards, b.slug, false, knownName);
  if (b.ats === 'lever') {
    const r = await fetchLever(boards, b.slug, b.region ?? 'global');
    return r && knownName ? { ...r, companyName: knownName } : r;
  }
  const r = await fetchAshby(boards, b.slug);
  return r && knownName ? { ...r, companyName: knownName } : r;
}

/** Alternates job board hosts so parallel requests are spread across them. */
function interleave<T extends { ats: string; region?: string }>(items: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const it of items) {
    const g = `${it.ats}${it.region === 'eu' ? '-eu' : ''}`;
    let list = groups.get(g);
    if (!list) groups.set(g, (list = []));
    list.push(it);
  }
  const lists = [...groups.values()];
  const out: T[] = [];
  for (let i = 0; out.length < items.length; i++) for (const l of lists) if (i < l.length) out.push(l[i]!);
  return out;
}

async function readGz<T>(key: string): Promise<T | null> {
  const b = await store.get(key);
  return b ? gunzipJson<T>(b) : null;
}

async function readJson<T>(key: string): Promise<T | null> {
  const b = await store.get(key);
  return b ? (JSON.parse(Buffer.from(b).toString('utf8')) as T) : null;
}

async function writeGz(key: string, value: unknown): Promise<void> {
  await store.put(key, gzipJson(value), 'application/octet-stream');
}

function summary(md: string): void {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
}

function fail(msg: string, stats: RefreshStats): never {
  const md = `## Jobs index NOT updated\n\n${msg}\n\nChecked ${stats.checked}, found ${stats.found}, gone ${stats.notFound}, failed ${stats.failed}.\n${stats.failures.slice(0, 10).map((f) => `- ${f}`).join('\n')}\n`;
  console.error(md);
  summary(md);
  process.exit(1);
}
