import { Actor, log } from 'apify';
import { HttpClient, SeenStore } from '@company-signals/core';
import { Input } from './input.js';
import { runHiringSignals } from './run.js';

await Actor.init();

const parsed = Input.safeParse((await Actor.getInput()) ?? {});
if (!parsed.success) {
  const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
  await Actor.fail(`Input problem: ${msg}`);
}
const input = parsed.data!;

let seen: SeenStore | null = null;
if (input.onlyNew) {
  // A named store outlives the run, so the next run of the same saved task knows what was sent.
  const kv = await Actor.openKeyValueStore('hiring-signals-state');
  seen = new SeenStore(kv, `seen-${input.stateKey}`);
  await seen.load();
}

const http = new HttpClient({ userAgent: 'company-signals-hiring/0.1 (+https://apify.com)', minIntervalMs: 200 });

const report = await runHiringSignals(input, {
  http,
  seen,
  log: (m) => log.warning(m),
  push: async (records, event) => {
    const res = await Actor.pushData(records, event);
    return !res.eventChargeLimitReached;
  },
});

if (seen) await seen.save();
await Actor.setValue('RUN_REPORT', report);

const parts = [
  `${report.companiesFound}/${report.companiesRequested} companies found`,
  `${report.postingsSaved} postings saved`,
  input.onlyNew ? `${report.newPostings} new` : null,
  report.summariesSaved ? `${report.summariesSaved} summaries` : null,
  report.companiesNotFound.length ? `${report.companiesNotFound.length} not found` : null,
  report.invalidInputs.length ? `${report.invalidInputs.length} invalid inputs` : null,
  report.companiesFailed.length ? `${report.companiesFailed.length} failed` : null,
  report.stoppedAtSpendLimit ? 'stopped at your spend limit' : null,
].filter(Boolean);
const message = parts.join(', ');

const validCount = report.companiesRequested - report.invalidInputs.length;
if (validCount > 0 && report.companiesFailed.length === validCount) {
  await Actor.fail(`Every company failed to load. ${message}. See RUN_REPORT.`);
} else {
  await Actor.exit(message);
}
