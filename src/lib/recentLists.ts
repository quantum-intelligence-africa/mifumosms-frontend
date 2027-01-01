/**
 * The last few lists a person looked at, kept in memory only (never in browser storage), so coming back to a page shows
 * them at once while a fresh copy loads. A screen that shows a remembered list must say it is updating until the fresh copy arrives.
 *
 * Keys must carry who is looking (the user id) and everything that decides the rows: filters, page and page size.
 * Everything is dropped on sign-out.
 */
type Entry = { value: unknown; at: number };

const MAX_ENTRIES = 24;
const MAX_AGE_MS = 5 * 60_000;
const store = new Map<string, Entry>();

export function recallList<T>(key: string): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > MAX_AGE_MS) {
    store.delete(key);
    return null;
  }
  return entry.value as T;
}

export function rememberList<T>(key: string, value: T): void {
  store.delete(key); // re-insert so the most recent stays last
  store.set(key, { value, at: Date.now() });
  while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
}

/** Drop remembered lists: all of them, or those whose key starts with `prefix` (after a change that makes them wrong). */
export function forgetLists(prefix?: string): void {
  if (!prefix) return store.clear();
  for (const key of [...store.keys()]) if (key.startsWith(prefix)) store.delete(key);
}
