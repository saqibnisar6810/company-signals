import { Actor, log } from 'apify';
import { gunzipJson, INDEX_STORE_NAME, META_KEY, type IndexJob, type IndexMeta } from '@company-signals/ats';
import { HttpClient, SeenStore } from '@company-signals/core';
import { Input } from './input.js';
import { runJobsFeed, type IndexReader } from './run.js';

await Actor.init();

const parsed = Input.safeParse((await Actor.getInput()) ?? {});
if (!parsed.success) {
  const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
  await Actor.fail(`Input problem: ${msg}`);
}
const input = parsed.data!;

// The index is a key-value store on the owner's account that anyone with its name can read.
// It is read with no token, because runs of a Store tool happen on the user's own account.
const STORE = process.env.JOBS_INDEX_STORE ?? `company-signals~${INDEX_STORE_NAME}`;
const recordUrl = (key: string) => `https://api.apify.com/v2/key-value-stores/${STORE}/records/${encodeURIComponent(key)}`;
const indexHttp = new HttpClient({ userAgent: 'company-signals-jobs-feed/0.1', minIntervalMs: 0, retries: 4, timeoutMs: 120_000 });
const index: IndexReader = {
  async meta() {
    const m = await indexHttp.getJson<IndexMeta>(recordUrl(META_KEY));
    if (!m || m.version !== 1) throw new Error('The jobs index is not available right now. Please try again in a few minutes.');
    return m;
  },
  async part(key) {
    const bytes = await indexHttp.getBytes(recordUrl(key));
    return bytes ? gunzipJson<IndexJob[]>(bytes) : null;
  },
};

let seen: SeenStore | null = null;
if (input.onlyNew) {
  // A named store outlives the run, so the next run of the same saved task knows what was sent.
  const kv = await Actor.openKeyValueStore('jobs-feed-state');
  seen = new SeenStore(kv, `seen-${input.stateKey}`, 120, 500_000);
  await seen.load();
}

const http = new HttpClient({ userAgent: 'company-signals-jobs-feed/0.1 (+https://apify.com)', minIntervalMs: 200 });

let report;
try {
  report = await runJobsFeed(input, {
    index,
    http,
    seen,
    log: (m) => log.warning(m),
    push: async (records) => {
      const res = await Actor.pushData(records, 'job');
      return !res.eventChargeLimitReached;
    },
  });
} catch (e) {
  await Actor.fail((e as Error).message);
  throw e;
}

for (const w of report.warnings) log.warning(w);
if (seen) await seen.save();
await Actor.setValue('RUN_REPORT', report);

const message = [
  `${report.jobsSaved} jobs saved`,
  `${report.jobsMatched} matched out of ${report.jobsScanned} scanned`,
  input.onlyNew ? `${report.newJobs} new` : null,
  report.descriptionsMissing ? `${report.descriptionsMissing} without a description` : null,
  report.stoppedAtSpendLimit ? 'stopped at your spend limit' : null,
  `index updated ${report.indexAgeHours}h ago`,
]
  .filter(Boolean)
  .join(', ');
await Actor.exit(message);
