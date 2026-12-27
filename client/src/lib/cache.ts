import type { PublicProfile } from "@twiggy/shared";
import { api, getStoredToken, type MenuData, type SearchData } from "../api";

const TTL_MS = 60_000;
const MAX_ENTRIES = 60;

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
}

const store = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();
let activeScope: string | null = null;

export interface CachePeek<T> {
  data: T;
  stale: boolean;
}

export function profileCacheScope(profile: PublicProfile): string {
  const allergens = [...profile.allergens].sort().join(",");
  return `${profile.city}|${profile.diet}|${allergens}|${profile.address}`;
}

export function ensureCacheScope(scope: string): void {
  if (activeScope !== scope) {
    store.clear();
    inFlight.clear();
    activeScope = scope;
  }
}

export function clearClientCache(): void {
  store.clear();
  inFlight.clear();
  activeScope = null;
}

function setEntry<T>(key: string, data: T): void {
  if (store.has(key)) store.delete(key);
  store.set(key, { data, fetchedAt: Date.now() });
  while (store.size > MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
}

export function searchCacheKey(filters: Record<string, string>): string {
  const params = new URLSearchParams();
  for (const key of Object.keys(filters).sort()) {
    const value = filters[key];
    if (value !== undefined && value !== "") {
      params.set(key, value);
    }
  }
  return `search:${params.toString()}`;
}

export function menuCacheKey(restaurantId: string): string {
  return `menu:${restaurantId}`;
}

function peek<T>(key: string, scope: string): CachePeek<T> | null {
  ensureCacheScope(scope);
  const entry = store.get(key) as CacheEntry<T> | undefined;
  if (!entry) return null;
  return {
    data: entry.data,
    stale: Date.now() - entry.fetchedAt >= TTL_MS,
  };
}

function fetchCached<T>(
  key: string,
  scope: string,
  fetcher: () => Promise<T>,
  force = false
): Promise<T> {
  ensureCacheScope(scope);
  if (!force) {
    const existing = inFlight.get(key) as Promise<T> | undefined;
    if (existing) return existing;
  }
  const request = fetcher()
    .then((data) => {
      if (activeScope === scope) {
        setEntry(key, data);
      }
      return data;
    })
    .finally(() => {
      if (inFlight.get(key) === request) {
        inFlight.delete(key);
      }
    });
  inFlight.set(key, request);
  return request;
}

export function peekSearch(filters: Record<string, string>, scope: string): CachePeek<SearchData> | null {
  return peek<SearchData>(searchCacheKey(filters), scope);
}

export function peekMenu(restaurantId: string, scope: string): CachePeek<MenuData> | null {
  return peek<MenuData>(menuCacheKey(restaurantId), scope);
}

export function fetchSearchCached(
  filters: Record<string, string>,
  scope: string,
  force = false
): Promise<SearchData> {
  const key = searchCacheKey(filters);
  return fetchCached(key, scope, () => api.search(filters), force);
}

export function fetchMenuCached(
  restaurantId: string,
  scope: string,
  force = false
): Promise<MenuData> {
  const key = menuCacheKey(restaurantId);
  return fetchCached(key, scope, () => api.getMenu(restaurantId), force);
}

export function prefetchMenu(restaurantId: string, scope: string): void {
  if (!restaurantId || !navigator.onLine || !getStoredToken()) return;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;

  const key = menuCacheKey(restaurantId);
  const cached = peekMenu(restaurantId, scope);
  if ((cached && !cached.stale) || inFlight.has(key)) return;

  void fetchMenuCached(restaurantId, scope).catch(() => {});
}
