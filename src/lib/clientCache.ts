/**
 * Lightweight stale-while-revalidate (SWR) cache backed by memory + sessionStorage + localStorage.
 * Eliminates repeated loading spinners online and survives tab reloads/restarts offline.
 */

interface CacheEntry<T> {
  ts: number;
  data: T;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const SESSION_PREFIX = 'oursell_swr_v1:';
const DURABLE_PREFIX = 'oursell_durable_v1:';
const MAX_DURABLE_BYTES = 250_000;

export function getCached<T>(key: string): CacheEntry<T> | null {
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem) return mem;

  if (typeof window === 'undefined') return null;

  // Check sessionStorage first, then durable localStorage (survives tab close / offline restart)
  for (const [storage, prefix] of [
    [sessionStorage, SESSION_PREFIX],
    [localStorage, DURABLE_PREFIX],
  ] as const) {
    try {
      const raw = storage.getItem(prefix + key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as CacheEntry<T>;
      if (parsed && typeof parsed.ts === 'number' && 'data' in parsed) {
        memoryCache.set(key, parsed as CacheEntry<unknown>);
        return parsed;
      }
    } catch {
      // Ignore storage read errors / corrupted cache entries
    }
  }
  return null;
}

export function isCacheFresh(key: string, ttlMs: number): boolean {
  const entry = getCached(key);
  if (!entry) return false;
  return Date.now() - entry.ts < ttlMs;
}

export function setCached<T>(key: string, data: T): void {
  const entry: CacheEntry<T> = { ts: Date.now(), data };
  memoryCache.set(key, entry as CacheEntry<unknown>);

  if (typeof window === 'undefined') return;
  let serialized = '';
  try {
    serialized = JSON.stringify(entry);
    sessionStorage.setItem(SESSION_PREFIX + key, serialized);
  } catch {
    // Ignore sessionStorage quota errors gracefully
  }

  // Mirror reasonably sized snapshots into localStorage for offline restarts
  if (serialized && serialized.length <= MAX_DURABLE_BYTES) {
    try {
      localStorage.setItem(DURABLE_PREFIX + key, serialized);
    } catch {
      // Ignore localStorage quota errors gracefully
    }
  }
}

export function invalidateCached(keyOrPrefix: string, isPrefix = false): void {
  if (isPrefix) {
    for (const k of Array.from(memoryCache.keys())) {
      if (k.startsWith(keyOrPrefix)) {
        memoryCache.delete(k);
      }
    }
    if (typeof window !== 'undefined') {
      for (const [storage, prefix] of [
        [sessionStorage, SESSION_PREFIX],
        [localStorage, DURABLE_PREFIX],
      ] as const) {
        try {
          const fullPrefix = prefix + keyOrPrefix;
          const toRemove: string[] = [];
          for (let i = 0; i < storage.length; i++) {
            const k = storage.key(i);
            if (k && k.startsWith(fullPrefix)) {
              toRemove.push(k);
            }
          }
          toRemove.forEach((k) => storage.removeItem(k));
        } catch {
          // Ignore storage errors
        }
      }
    }
    return;
  }

  memoryCache.delete(keyOrPrefix);
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(SESSION_PREFIX + keyOrPrefix);
    } catch {}
    try {
      localStorage.removeItem(DURABLE_PREFIX + keyOrPrefix);
    } catch {}
  }
}

/**
 * Helper to fetch store data from `/api/store/data` using the verified store session cookie.
 */
export async function storeDataGet<T = any>(entity: string, params?: Record<string, string>): Promise<T | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }
  const qs = new URLSearchParams({ entity, ...(params || {}) });
  const res = await fetch(`/api/store/data?${qs.toString()}`, { cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    return null;
  }
  return data as T;
}

export async function storeDataMutate<T = any>(
  entity: string,
  action: string,
  payload: Record<string, any> = {}
): Promise<{ ok: boolean; data: T | null; error?: string; offline?: boolean; status?: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, data: null, offline: true, error: 'Device is offline.' };
  }
  try {
    const res = await fetch('/api/store/data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity, action, payload }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return {
        ok: false,
        data: null,
        status: res.status,
        offline: res.status >= 502 && res.status <= 504,
        error: json?.error || 'Request failed',
      };
    }
    return { ok: true, data: (json.data ?? json) as T, status: res.status };
  } catch (err: any) {
    return {
      ok: false,
      data: null,
      offline: true,
      error: err?.message || 'Network unavailable',
    };
  }
}

export function isUuid(val: string | undefined | null): boolean {
  if (!val) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}
