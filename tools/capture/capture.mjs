// Fetches the requests listed in a JSON file and prints each response (cut to a size limit),
// so real sample data can be read from the GitHub Actions log for writing tests.
// Usage: node tools/capture/capture.mjs tools/capture/<file>.json
import { readFile } from 'node:fs/promises';
const reqs = JSON.parse(await readFile(process.argv[2], 'utf8'));
for (const r of reqs.requests) {
  const res = await fetch(r.url, {
    method: r.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', 'User-Agent': reqs.userAgent ?? 'company-signals-capture', ...(r.headers ?? {}) },
    body: r.body ? JSON.stringify(r.body) : undefined,
  });
  const text = await res.text();
  console.log(`=== ${r.name} HTTP ${res.status}`);
  console.log(text.slice(0, r.maxChars ?? 20000));
  console.log(`=== end ${r.name} (${text.length} chars)`);
  await new Promise((s) => setTimeout(s, 500));
}
