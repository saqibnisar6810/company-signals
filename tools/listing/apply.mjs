// Fills in the Store listing of one actor through the Apify API: text, SEO, categories,
// permission level, default run options, pay-per-event prices and (when it can be hosted
// publicly) the logo. It never sets isPublic: publishing and accepting the Apify terms
// stay manual in the Console. Usage: node tools/listing/apply.mjs tools/listing/<file>.json
import { readFile } from 'node:fs/promises';

const token = process.env.APIFY_TOKEN;
if (!token) { console.error('APIFY_TOKEN is not set'); process.exit(1); }
const cfg = JSON.parse(await readFile(process.argv[2] ?? 'tools/listing/hiring-signals.json', 'utf8'));
const API = 'https://api.apify.com/v2';
const auth = { Authorization: `Bearer ${token}` };
const results = [];

async function api(method, path, body, headers = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...auth, ...(body && !(body instanceof Uint8Array) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body instanceof Uint8Array ? body : body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { ok: res.ok, status: res.status, json };
}
const errMsg = (r) => (r.json && r.json.error ? `${r.json.error.type}: ${r.json.error.message}` : `HTTP ${r.status}`);

async function step(name, body) {
  if ('isPublic' in body) throw new Error('refusing to send isPublic');
  const r = await api('PUT', `/acts/${cfg.actorId}`, body);
  results.push({ step: name, ok: r.ok, detail: r.ok ? 'saved' : errMsg(r) });
  console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${name}${r.ok ? '' : ` -> ${errMsg(r)}`}`);
  return r.ok;
}

const before = await api('GET', `/acts/${cfg.actorId}`);
if (!before.ok) { console.error(`Cannot read actor: ${errMsg(before)}`); process.exit(1); }
const act = before.json.data;
console.log(`Actor ${act.username}/${act.name} public=${act.isPublic}`);

const f = cfg.fields;
if (f.seoTitle && (f.seoTitle.length < 40 || f.seoTitle.length > 50)) console.log(`WARN seoTitle is ${f.seoTitle.length} chars (40-50 advised)`);
if (f.seoDescription && (f.seoDescription.length < 140 || f.seoDescription.length > 156)) console.log(`WARN seoDescription is ${f.seoDescription.length} chars (140-156 advised)`);

await step('title and description', { title: f.title, description: f.description });
await step('SEO title and description', { seoTitle: f.seoTitle, seoDescription: f.seoDescription });
await step('permission level', { actorPermissionLevel: f.actorPermissionLevel });
await step('default run options', { defaultRunOptions: f.defaultRunOptions });

let input;
try { input = JSON.parse(await readFile(`actors/${act.name}/.actor/input_schema.json`, 'utf8')); } catch {}
if (input) {
  const body = {};
  for (const [k, p] of Object.entries(input.properties ?? {})) if (p.prefill !== undefined) body[k] = p.prefill;
  await step('example run input', { exampleRunInput: { body: JSON.stringify(body, null, 2), contentType: 'application/json; charset=utf-8' } });
}

for (const cats of cfg.categories ?? []) {
  if (await step(`categories ${cats.join(', ')}`, { categories: cats })) break;
}

if (act.isPublic) {
  console.log('SKIP pricing: the actor is already public, so price changes need the Console and 14 days notice');
  results.push({ step: 'pricing', ok: false, detail: 'skipped, actor is public' });
} else {
  await step('pay-per-event pricing', { pricingInfos: [cfg.pricing] });
}

// Logo: host the PNG in a named key-value store and use its URL, but only if that URL
// opens without a token (otherwise the Store could not show it).
if (cfg.logo) {
  const png = new Uint8Array(await readFile(cfg.logo));
  const store = await api('POST', `/key-value-stores?name=${act.name}-assets`, {});
  const storeId = store.json?.data?.id;
  if (!storeId) {
    results.push({ step: 'logo', ok: false, detail: `store: ${errMsg(store)}` });
    console.log(`FAIL logo store -> ${errMsg(store)}`);
  } else {
    const put = await api('PUT', `/key-value-stores/${storeId}/records/logo.png`, png, { 'Content-Type': 'image/png' });
    const url = `${API}/key-value-stores/${storeId}/records/logo.png`;
    const pub = put.ok ? await fetch(url) : null;
    const isPublicImage = pub && pub.ok && (pub.headers.get('content-type') ?? '').startsWith('image/');
    if (!isPublicImage) {
      results.push({ step: 'logo', ok: false, detail: `the logo URL is not public (HTTP ${pub ? pub.status : put.status}), upload it in the Console` });
      console.log(`SKIP logo: hosted copy is not public (HTTP ${pub ? pub.status : put.status})`);
    } else {
      await step('logo', { pictureUrl: url });
    }
  }
}

const after = (await api('GET', `/acts/${cfg.actorId}`)).json.data;
const summary = {
  isPublic: after.isPublic,
  title: after.title,
  seoTitle: after.seoTitle,
  categories: after.categories,
  actorPermissionLevel: after.actorPermissionLevel,
  isSourceCodeHidden: after.isSourceCodeHidden,
  pictureUrl: after.pictureUrl ?? null,
  pricingInfos: after.pricingInfos,
  defaultRunOptions: after.defaultRunOptions,
};
console.log('RESULT ' + JSON.stringify({ steps: results, actor: summary }, null, 2));
if (after.pictureUrl === undefined && results.some((r) => r.step === 'logo' && r.ok)) console.log('NOTE pictureUrl did not stick');
