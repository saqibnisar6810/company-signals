// A small client for the one Apify key-value store the index lives in. Uses the APIFY_TOKEN
// secret; the token never goes into logs.
const API = 'https://api.apify.com/v2';

export class ApifyStore {
  private constructor(
    private readonly token: string,
    readonly id: string,
    readonly username: string,
    readonly name: string,
  ) {}

  /** Gets or creates the named store and makes it readable by anyone who has its name. */
  static async open(token: string, name: string): Promise<ApifyStore> {
    const me = await call<{ username: string }>(token, 'GET', '/users/me');
    const store = await call<{ id: string; generalAccess?: string }>(token, 'POST', `/key-value-stores?name=${encodeURIComponent(name)}`);
    if (store.generalAccess !== 'ANYONE_WITH_NAME_CAN_READ') {
      await call(token, 'PUT', `/key-value-stores/${store.id}`, JSON.stringify({ generalAccess: 'ANYONE_WITH_NAME_CAN_READ' }), 'application/json');
    }
    return new ApifyStore(token, store.id, me.username, name);
  }

  /** The address readers use, with no token. */
  publicRecordUrl(key: string): string {
    return `${API}/key-value-stores/${this.username}~${this.name}/records/${encodeURIComponent(key)}`;
  }

  async get(key: string): Promise<Uint8Array | null> {
    const res = await raw(this.token, 'GET', `/key-value-stores/${this.id}/records/${encodeURIComponent(key)}`);
    if (res.status === 404) return null;
    await ok(res, `GET record ${key}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  async put(key: string, body: Uint8Array | string, contentType: string): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      const res = await raw(this.token, 'PUT', `/key-value-stores/${this.id}/records/${encodeURIComponent(key)}`, body, contentType);
      if (res.ok) return;
      if (attempt >= 4 || (res.status < 500 && res.status !== 429)) return ok(res, `PUT record ${key}`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }

  async delete(key: string): Promise<void> {
    const res = await raw(this.token, 'DELETE', `/key-value-stores/${this.id}/records/${encodeURIComponent(key)}`);
    if (res.status !== 404) await ok(res, `DELETE record ${key}`);
  }

  async keys(): Promise<string[]> {
    const out: string[] = [];
    let start: string | undefined;
    for (;;) {
      const q = `limit=1000${start ? `&exclusiveStartKey=${encodeURIComponent(start)}` : ''}`;
      const page = await call<{ items: Array<{ key: string }>; isTruncated: boolean; nextExclusiveStartKey?: string }>(
        this.token,
        'GET',
        `/key-value-stores/${this.id}/keys?${q}`,
      );
      out.push(...page.items.map((i) => i.key));
      if (!page.isTruncated || !page.nextExclusiveStartKey) return out;
      start = page.nextExclusiveStartKey;
    }
  }
}

async function raw(token: string, method: string, path: string, body?: Uint8Array | string, contentType?: string): Promise<Response> {
  return fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(contentType ? { 'Content-Type': contentType } : {}) },
    body: typeof body === 'string' || body === undefined ? body : new Blob([new Uint8Array(body)]),
    signal: AbortSignal.timeout(120_000),
  });
}

async function ok(res: Response, what: string): Promise<void> {
  if (!res.ok) throw new Error(`${what} -> ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
}

async function call<T = unknown>(token: string, method: string, path: string, body?: string, contentType?: string): Promise<T> {
  const res = await raw(token, method, path, body, contentType);
  await ok(res, `${method} ${path.split('?')[0]}`);
  return ((await res.json()) as { data: T }).data;
}
