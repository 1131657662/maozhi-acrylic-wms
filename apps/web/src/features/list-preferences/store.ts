import { LIST_PREFERENCES, type ExportKind, type ListPreferenceColumns, type ListPreferences } from '@wms/contracts';
import { clearCache, preferenceCache, preferenceKey, readCache, writeCache, type PreferenceCache } from './cache';
import { restoreColumns, serverColumns } from './column-sync';

type Save = (columns: ListPreferenceColumns) => Promise<ListPreferences>;

function sameColumns(left: ListPreferenceColumns, right: ListPreferenceColumns): boolean {
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (key) =>
        right[key] !== undefined &&
        (['show', 'order', 'fixed', 'width'] as const).every((field) => left[key]![field] === right[key]![field]),
    )
  );
}

// A single writer per identity/list survives route changes while an earlier PUT is in flight.
export class PreferenceStore {
  private snapshot: PreferenceCache;
  private listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private save?: Save;
  private ready = false;
  private writing = false;
  revision = 0;
  readonly key: string;
  constructor(
    readonly identity: string,
    readonly kind: ExportKind,
  ) {
    this.key = preferenceKey(identity, kind);
    this.snapshot = readCache(identity, kind);
  }
  getSnapshot = () => this.snapshot;
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };
  connect(save: Save) {
    this.save = save;
    this.ready = false;
    return () => {
      clearTimeout(this.timer);
      this.save = undefined;
    };
  }
  private cache(value: PreferenceCache) {
    this.snapshot = value;
    if (!value.dirty && value.reset) clearCache(this.identity, this.kind);
    else writeCache(this.key, value);
  }
  private publish(value: PreferenceCache) {
    const changed = !sameColumns(value.columns, this.snapshot.columns);
    this.cache(value);
    if (changed) this.listeners.forEach((notify) => notify());
  }
  // The table has already committed these widths to DOM. Saving them is not a render event.
  resize = (columns: ListPreferenceColumns) => {
    if (sameColumns(columns, this.snapshot.columns)) return;
    this.revision += 1;
    this.cache(preferenceCache(columns, true));
    this.schedule();
  };
  change = (columns: ListPreferenceColumns, reset = false) => {
    if (sameColumns(columns, this.snapshot.columns) && reset === this.snapshot.reset) return;
    this.revision += 1;
    this.publish(preferenceCache(columns, true, reset));
    this.schedule();
  };
  received(record: ListPreferences | undefined, readRevision: number) {
    this.ready = true;
    if (record && !this.snapshot.dirty && this.revision === readRevision) {
      if (record.updatedAt !== null) {
        const columns = restoreColumns(this.kind, this.snapshot.columns, record.columns);
        this.publish(preferenceCache(columns, false, !Object.keys(columns).length));
      } else if (Object.keys(this.snapshot.columns).length) this.change(this.snapshot.columns);
    }
    this.schedule();
  }
  private schedule() {
    clearTimeout(this.timer);
    if (this.ready && this.save && this.snapshot.dirty)
      this.timer = setTimeout(() => void this.flush(), LIST_PREFERENCES.debounceMs);
  }
  private async flush() {
    if (this.writing || !this.save || !this.snapshot.dirty) return;
    const revision = this.revision;
    const pending = this.snapshot;
    this.writing = true;
    try {
      const record = await this.save(serverColumns(this.kind, pending.columns));
      if (this.revision === revision) {
        this.revision += 1; // Fence GET requests that started before this successful PUT.
        const columns = restoreColumns(this.kind, pending.columns, record.columns);
        this.cache(preferenceCache(columns, false, pending.reset && !Object.keys(columns).length));
      }
    } catch {
      // Keep the latest dirty cache. Retry on the next entry, not in an endless network loop.
    } finally {
      this.writing = false;
      if (this.revision !== revision) this.schedule();
    }
  }
}
const stores = new Map<string, PreferenceStore>();
export function getPreferenceStore(identity: string, kind: ExportKind): PreferenceStore {
  const key = preferenceKey(identity, kind);
  let store = stores.get(key);
  if (!store) {
    store = new PreferenceStore(identity, kind);
    stores.set(key, store);
  }
  return store;
}
