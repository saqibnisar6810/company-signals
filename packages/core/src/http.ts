export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly url: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export interface HttpOptions {
  /** Max attempts including the first. */
  retries?: number;
  /** Per-request timeout. */
  timeoutMs?: number;
  /** Base backoff; doubles each retry, with jitter. */
  backoffMs?: number;
  /** Sent on every request. SEC asks for a contact in the User-Agent. */
  userAgent?: string;
  /** Minimum gap between requests to the same host. */
  minIntervalMs?: number;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
}

const RETRY_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

/**
 * Small JSON client: timeouts, retry with backoff on 429/5xx and network errors,
 * honours Retry-After, and spaces requests per host so we stay polite.
 */
export class HttpClient {
  private readonly lastCall = new Map<string, number>();
  private readonly o: Required<Omit<HttpOptions, 'fetchImpl' | 'sleep'>> & {
    fetchImpl: FetchLike;
    sleep: (ms: number) => Promise<void>;
  };

  constructor(opts: HttpOptions = {}) {
    this.o = {
      retries: opts.retries ?? 4,
      timeoutMs: opts.timeoutMs ?? 30_000,
      backoffMs: opts.backoffMs ?? 1_000,
      userAgent: opts.userAgent ?? 'company-signals/0.1',
      minIntervalMs: opts.minIntervalMs ?? 250,
      fetchImpl: opts.fetchImpl ?? ((i, init) => fetch(i, init)),
      sleep: opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
    };
  }

  /** GET JSON. Returns null on 404, so a wrong board name is "no data", not a crash. */
  async getJson<T = unknown>(url: string, headers: Record<string, string> = {}): Promise<T | null> {
    return this.requestJson<T>('GET', url, undefined, headers);
  }

  /** POST a JSON body and read JSON back. Same retries and spacing as getJson; 404 gives null. */
  async postJson<T = unknown>(url: string, body: unknown, headers: Record<string, string> = {}): Promise<T | null> {
    return this.requestJson<T>('POST', url, body, headers);
  }

  /** GET text (for line-based feeds). Same retries and spacing; 404 gives null. */
  async getText(url: string, headers: Record<string, string> = {}): Promise<string | null> {
    return this.request('GET', url, undefined, { Accept: '*/*', ...headers }, (res) => res.text());
  }

  /** GET raw bytes (for gzipped files). Same retries and spacing; 404 gives null. */
  async getBytes(url: string, headers: Record<string, string> = {}): Promise<Uint8Array | null> {
    return this.request('GET', url, undefined, { Accept: '*/*', ...headers }, async (res) => new Uint8Array(await res.arrayBuffer()));
  }

  private async requestJson<T>(method: 'GET' | 'POST', url: string, body: unknown, headers: Record<string, string>): Promise<T | null> {
    return this.request(method, url, body, headers, async (res) => (await res.json()) as T);
  }

  private async request<T>(
    method: 'GET' | 'POST',
    url: string,
    body: unknown,
    headers: Record<string, string>,
    read: (res: Response) => Promise<T>,
  ): Promise<T | null> {
    const host = new URL(url).host;
    let lastErr: unknown;
    for (let attempt = 1; attempt <= this.o.retries; attempt++) {
      await this.space(host);
      try {
        const res = await this.o.fetchImpl(url, {
          method,
          headers: {
            'User-Agent': this.o.userAgent,
            Accept: 'application/json',
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
            ...headers,
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(this.o.timeoutMs),
        });
        if (res.status === 404) return null;
        if (res.ok) return await read(res);
        const detail = RETRY_STATUS.has(res.status) ? '' : (await res.text().catch(() => '')).slice(0, 300);
        const err = new HttpError(`${method} ${url} -> ${res.status}${detail ? `: ${detail}` : ''}`, res.status, url);
        if (!RETRY_STATUS.has(res.status)) throw err;
        lastErr = err;
        await this.o.sleep(this.retryDelay(attempt, res.headers.get('retry-after')));
      } catch (e) {
        if (e instanceof HttpError && !RETRY_STATUS.has(e.status)) throw e;
        lastErr = e;
        if (attempt < this.o.retries) await this.o.sleep(this.retryDelay(attempt, null));
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  /** Reserves the next free slot for the host first, so parallel callers stay spaced too. */
  private async space(host: string): Promise<void> {
    const prev = this.lastCall.get(host);
    const now = Date.now();
    const slot = prev === undefined ? now : Math.max(now, prev + this.o.minIntervalMs);
    this.lastCall.set(host, slot);
    if (slot > now) await this.o.sleep(slot - now);
  }

  private retryDelay(attempt: number, retryAfter: string | null): number {
    if (retryAfter) {
      const secs = Number(retryAfter);
      if (Number.isFinite(secs)) return Math.min(secs * 1000, 60_000);
      const at = Date.parse(retryAfter);
      if (Number.isFinite(at)) return Math.max(0, Math.min(at - Date.now(), 60_000));
    }
    const base = this.o.backoffMs * 2 ** (attempt - 1);
    return base + Math.floor(Math.random() * base * 0.25);
  }
}
