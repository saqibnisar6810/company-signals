/**
 * Only-new mode. Remembers which record ids a user has already been sent,
 * per "state key" (the user picks one per saved task), in a named key-value
 * store that outlives runs. Old ids are pruned so the store stays small.
 */
export interface KeyValueLike {
  getValue<T>(key: string): Promise<T | null>;
  setValue(key: string, value: unknown): Promise<void>;
}

interface SeenState {
  version: 1;
  /** recordId -> first-seen epoch day */
  seen: Record<string, number>;
}

const DAY = 86_400_000;

export class SeenStore {
  private state: SeenState = { version: 1, seen: {} };
  private loaded = false;

  constructor(
    private readonly kv: KeyValueLike,
    private readonly key: string,
    private readonly keepDays = 180,
    private readonly maxIds = 200_000,
    private readonly now: () => number = Date.now,
  ) {
    if (!/^[a-zA-Z0-9!\-_.'()]{1,256}$/.test(key)) {
      throw new Error(`State key "${key}" has characters Apify key-value stores do not allow`);
    }
  }

  async load(): Promise<void> {
    const v = await this.kv.getValue<SeenState>(this.key);
    if (v && v.version === 1 && v.seen && typeof v.seen === 'object') this.state = v;
    this.loaded = true;
  }

  has(id: string): boolean {
    this.assertLoaded();
    return id in this.state.seen;
  }

  add(ids: Iterable<string>): void {
    this.assertLoaded();
    const today = Math.floor(this.now() / DAY);
    for (const id of ids) if (!(id in this.state.seen)) this.state.seen[id] = today;
  }

  get size(): number {
    return Object.keys(this.state.seen).length;
  }

  async save(): Promise<void> {
    this.assertLoaded();
    const cutoff = Math.floor(this.now() / DAY) - this.keepDays;
    let entries = Object.entries(this.state.seen).filter(([, d]) => d >= cutoff);
    if (entries.length > this.maxIds) {
      entries = entries.sort((a, b) => b[1] - a[1]).slice(0, this.maxIds);
    }
    this.state = { version: 1, seen: Object.fromEntries(entries) };
    await this.kv.setValue(this.key, this.state);
  }

  private assertLoaded(): void {
    if (!this.loaded) throw new Error('SeenStore.load() must be called first');
  }
}

/** In-memory store for tests and local runs. */
export class MemoryKeyValue implements KeyValueLike {
  readonly data = new Map<string, unknown>();
  async getValue<T>(key: string): Promise<T | null> {
    return (this.data.get(key) as T) ?? null;
  }
  async setValue(key: string, value: unknown): Promise<void> {
    this.data.set(key, structuredClone(value));
  }
}
