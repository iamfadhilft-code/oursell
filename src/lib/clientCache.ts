/**
 * Lightweight stale-while-revalidate (SWR) cache backed by memory + sessionStorage.
 * Eliminates repeated loading spinners and redundant Supabase fetches when switching
 * between POS Register, Inventory, Staff, Barcodes, Orders, Admin Console, and other sections.
 */

interface CacheEntry<T> {
  ts: number;
  data: T;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const PREFIX = 'oursell_swr_v1:';

export function getCached<T>(key: string): CacheEntry<T> | null {
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem) return mem;

  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (parsed && typeof parsed.ts === 'number' && 'data' in parsed) {
      memoryCache.set(key, parsed as CacheEntry<unknown>);
      return parsed;
    }
  } catch {
    // Ignore storage read errors / corrupted cache entries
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
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors gracefully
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
      try {
        const fullPrefix = PREFIX + keyOrPrefix;
        const toRemove: string[] = [];
        for (let i = 0; i < sessionStorage.length; i++) {
          const k = sessionStorage.key(i);
          if (k && k.startsWith(fullPrefix)) {
            toRemove.push(k);
          }
        }
        toRemove.forEach((k) => sessionStorage.removeItem(k));
      } catch {
        // Ignore storage errors
      }
    }
    return;
  }

  memoryCache.delete(keyOrPrefix);
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(PREFIX + keyOrPrefix);
    } catch {
      // Ignore storage errors
    }
  }
}

/**
 * Helper to fetch store data from `/api/store/data` using the verified store session cookie.
 */
export async function storeDataGet<T = any>(entity: string, params?: Record<string, string>): Promise<T | null> {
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
): Promise<{ ok: boolean; data: T | null; error?: string }> {
  const res = await fetch('/api/store/data', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entity, action, payload }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    return { ok: false, data: null, error: json?.error || 'Request failed' };
  }
  return { ok: true, data: (json.data ?? json) as T };
}

export function isUuid(val: string | undefined | null): boolean {
  if (!val) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}
