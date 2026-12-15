import { describe, expect, it } from 'vitest';
import {
  HttpClient,
  HttpError,
  MemoryKeyValue,
  SeenStore,
  htmlToText,
  mapPool,
  redactContactDetails,
  stableId,
  toCompanyDomain,
} from '../src/index.js';

const noSleep = async () => {};

describe('stableId', () => {
  it('is stable and case-insensitive', () => {
    expect(stableId('greenhouse', 'Acme', 123)).toBe(stableId('greenhouse', 'acme', '123'));
    expect(stableId('a', 'b')).not.toBe(stableId('a', 'c'));
    expect(stableId('a')).toHaveLength(24);
  });
});

describe('toCompanyDomain', () => {
  it('cleans company urls', () => {
    expect(toCompanyDomain('https://www.Acme.com/careers')).toBe('acme.com');
    expect(toCompanyDomain('acme.io')).toBe('acme.io');
  });
  it('drops job boards and junk', () => {
    expect(toCompanyDomain('https://boards.greenhouse.io/acme')).toBeNull();
    expect(toCompanyDomain('https://jobs.lever.co/acme')).toBeNull();
    expect(toCompanyDomain('not a url at all')).toBeNull();
    expect(toCompanyDomain(null)).toBeNull();
  });
});

describe('privacy', () => {
  it('removes emails and phone numbers but keeps salaries and years', () => {
    const t = redactContactDetails('Mail jane.doe@acme.com or call +1 (415) 555-0199. Or (020) 7946 0958. Pay $150,000 in 2026, v2.10.3.');
    expect(t).not.toContain('jane.doe');
    expect(t).not.toContain('555-0199');
    expect(t).not.toContain('7946');
    expect(t).toContain('v2.10.3');
    expect(t).toContain('$150,000');
    expect(t).toContain('2026');
  });
  it('turns escaped html into text', () => {
    expect(htmlToText('&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Go&lt;/li&gt;&lt;/ul&gt;')).toBe('Hello & welcome\nGo');
    expect(htmlToText('<p>A<br/>B</p>')).toBe('A\nB');
  });
});

describe('HttpClient', () => {
  it('retries 429 then succeeds', async () => {
    let calls = 0;
    const http = new HttpClient({
      sleep: noSleep,
      fetchImpl: async () => {
        calls++;
        return calls < 3
          ? new Response('slow down', { status: 429, headers: { 'retry-after': '1' } })
          : Response.json({ ok: true });
      },
    });
    await expect(http.getJson('https://x.test/a')).resolves.toEqual({ ok: true });
    expect(calls).toBe(3);
  });
  it('returns null on 404', async () => {
    const http = new HttpClient({ sleep: noSleep, fetchImpl: async () => new Response('', { status: 404 }) });
    await expect(http.getJson('https://x.test/missing')).resolves.toBeNull();
  });
  it('does not retry 403', async () => {
    let calls = 0;
    const http = new HttpClient({
      sleep: noSleep,
      fetchImpl: async () => {
        calls++;
        return new Response('', { status: 403 });
      },
    });
    await expect(http.getJson('https://x.test/f')).rejects.toBeInstanceOf(HttpError);
    expect(calls).toBe(1);
  });
  it('gives up after retries on network errors', async () => {
    let calls = 0;
    const http = new HttpClient({
      retries: 3,
      sleep: noSleep,
      fetchImpl: async () => {
        calls++;
        throw new TypeError('fetch failed');
      },
    });
    await expect(http.getJson('https://x.test/n')).rejects.toThrow('fetch failed');
    expect(calls).toBe(3);
  });
});

describe('SeenStore', () => {
  it('remembers ids across runs and prunes old ones', async () => {
    const kv = new MemoryKeyValue();
    let now = Date.UTC(2026, 0, 1);
    const s1 = new SeenStore(kv, 'task-1', 30, 1000, () => now);
    await s1.load();
    s1.add(['a', 'b']);
    await s1.save();

    now += 10 * 86_400_000;
    const s2 = new SeenStore(kv, 'task-1', 30, 1000, () => now);
    await s2.load();
    expect(s2.has('a')).toBe(true);
    expect(s2.has('c')).toBe(false);
    s2.add(['c']);
    await s2.save();

    now += 25 * 86_400_000; // a and b are now 35 days old
    const s3 = new SeenStore(kv, 'task-1', 30, 1000, () => now);
    await s3.load();
    await s3.save();
    expect(s3.has('a')).toBe(false);
    expect(s3.has('c')).toBe(true);
  });
  it('rejects keys Apify would refuse', () => {
    expect(() => new SeenStore(new MemoryKeyValue(), 'bad key/with slash')).toThrow();
  });
});

describe('mapPool', () => {
  it('keeps order and limits concurrency', async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapPool([1, 2, 3, 4, 5], 2, async (n) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return n * 10;
    });
    expect(out).toEqual([10, 20, 30, 40, 50]);
    expect(peak).toBeLessThanOrEqual(2);
  });
});
