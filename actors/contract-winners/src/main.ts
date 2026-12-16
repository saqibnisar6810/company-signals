import { Actor, log } from 'apify';
import { HttpClient, SeenStore } from '@company-signals/core';
import { Input } from './input.js';
import { runContractWinners } from './run.js';

await Actor.init();

const parsed = Input.safeParse((await Actor.getInput()) ?? {});
if (!parsed.success) {
  const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
  await Actor.fail(`Input problem: ${msg}`);
}
const input = parsed.data!;
if (input.maxAmount > 0 && input.minAmount > input.maxAmount) {
  await Actor.fail('Input problem: minimum amount is larger than maximum amount');
}

let seen: SeenStore | null = null;
if (input.onlyNew) {
  // A named store outlives the run, so the next run of the same saved task knows what was sent.
  const kv = await Actor.openKeyValueStore('contract-winners-state');
  seen = new SeenStore(kv, `seen-${input.stateKey}`);
  await seen.load();
}

const http = new HttpClient({ userAgent: 'company-signals-contracts/0.1 (+https://apify.com/company-signals)', minIntervalMs: 300 });

let report;
try {
  report = await runContractWinners(input, {
    http,
    seen,
    log: (m) => log.warning(m),
    push: async (records, event) => {
      const res = await Actor.pushData(records, event);
      return !res.eventChargeLimitReached;
    },
  });
} catch (e) {
  if (seen) await seen.save();
  await Actor.fail(`USAspending did not answer: ${e instanceof Error ? e.message : String(e)}. Try again later.`);
}

if (seen) await seen.save();
await Actor.setValue('RUN_REPORT', report);
const r = report!;
const parts = [
  `${r.awardsSaved} contract awards saved (${r.dateFrom} to ${r.dateTo})`,
  input.onlyNew ? `${r.newAwards} new` : null,
  r.awardsSkippedPeople ? `${r.awardsSkippedPeople} awards to individuals left out` : null,
  r.reachedMaxResults ? 'stopped at your maximum results' : null,
  r.stoppedAtSpendLimit ? 'stopped at your spend limit' : null,
].filter(Boolean);
await Actor.exit(parts.join(', '));
