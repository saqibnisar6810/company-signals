import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { evaluate, toMarkdown, type CheckResult } from './lib.js';

// Runs each published tool on a small input through the Apify API and checks the result.
// Needs the APIFY_TOKEN secret. The username is read from the token's own account, so a
// renamed Apify account keeps working (APIFY_USERNAME is only a fallback). Exits 1 if
// anything is broken, so the workflow can open a "broken" issue.
const API = 'https://api.apify.com/v2';
const token = process.env.APIFY_TOKEN;
if (!token) {
  console.error('APIFY_TOKEN must be set');
  process.exit(2);
}
const auth = { Authorization: `Bearer ${token}` };

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, { ...init, headers: { ...auth, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} -> ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return ((await res.json()) as { data: T }).data;
}

interface Run { id: string; status: string; defaultDatasetId: string }

const cfg = JSON.parse(readFileSync(new URL('../checks.json', import.meta.url), 'utf8')) as {
  minPublicSuccessRate: number;
  checks: Array<{ actor: string; input: unknown; minItems: number; shape?: 'signal' | 'job' }>;
};

const me = await fetch(`${API}/users/me`, { headers: auth }).then((r) => (r.ok ? (r.json() as Promise<{ data: { username?: string } }>) : null)).catch(() => null);
const user = me?.data.username ?? process.env.APIFY_USERNAME;
if (!user) {
  console.error('Could not read the Apify username from the token, and APIFY_USERNAME is not set');
  process.exit(2);
}
console.log(`Apify account: ${user}`);

const results: CheckResult[] = [];
for (const c of cfg.checks) {
  const actorId = `${user}~${c.actor}`;
  try {
    let run = await api<Run>(`/acts/${actorId}/runs?waitForFinish=240&memory=256`, { method: 'POST', body: JSON.stringify(c.input) });
    for (let i = 0; i < 5 && ['READY', 'RUNNING'].includes(run.status); i++) {
      run = await api<Run>(`/actor-runs/${run.id}?waitForFinish=60`);
    }
    // The dataset's itemCount can lag a few seconds behind a finished run, so count the items we can read too.
    const ds = await api<{ itemCount: number }>(`/datasets/${run.defaultDatasetId}`);
    const sampleRes = await fetch(`${API}/datasets/${run.defaultDatasetId}/items?limit=20&clean=true`, { headers: auth });
    const sample = sampleRes.ok ? ((await sampleRes.json()) as unknown[]) : [];
    const itemCount = Math.max(ds.itemCount ?? 0, sample.length);
    const act = await api<{ stats?: { publicActorRunStats30Days?: Record<string, number> } }>(`/acts/${actorId}`);
    results.push(
      evaluate({
        actor: c.actor,
        runStatus: run.status,
        runUrl: `https://console.apify.com/actors/runs/${run.id}`,
        itemCount,
        sample,
        minItems: c.minItems,
        publicStats: act.stats?.publicActorRunStats30Days ?? null,
        minPublicSuccessRate: cfg.minPublicSuccessRate,
        shape: c.shape,
      }),
    );
  } catch (e) {
    results.push({ actor: c.actor, ok: false, problems: [String(e)], runUrl: null, items: 0, publicSuccessRate: null });
  }
}

const date = new Date().toISOString().slice(0, 10);
const md = toMarkdown(results, date);
mkdirSync('reports', { recursive: true });
writeFileSync(`reports/health-${date}.md`, md);
writeFileSync('reports/health-latest.json', JSON.stringify({ date, results }, null, 2));
process.stdout.write(md);
process.exit(results.every((r) => r.ok) ? 0 : 1);
