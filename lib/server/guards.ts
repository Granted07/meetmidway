import { getAdminClient } from "./supabaseAdmin";
import type { Suggestion } from "../types";
import { logger } from "./logger";

export interface LruCache<K, V> {
  get(key: K): V | null;
  set(key: K, value: V): void;
}

export interface RequestCoalescer {
  run<T>(key: string, task: () => Promise<T>): Promise<T>;
}

export interface SlidingWindowLimit {
  allow(key: string): boolean;
}


export class MemoryLruCache<K, V> implements LruCache<K, V> {
  private readonly entries = new Map<K, { value: V; expiresAt: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number
  ) {}

  get(key: K): V | null {
    const entry = this.entries.get(key);
    if (!entry) return null;

    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return null;
    }

    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: K, value: V): void {
    this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });

    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value as K | undefined;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}

export class MemoryRequestCoalescer implements RequestCoalescer {
  private readonly inflight = new Map<string, Promise<unknown>>();

  async run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key);
    if (existing) return existing as Promise<T>;

    const promise = task().finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, promise);
    return promise;
  }
}

export class MemorySlidingWindowLimit implements SlidingWindowLimit {
  private readonly requests = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number
  ) {}

  allow(key: string): boolean {
    const now = Date.now();
    if (this.requests.size > 2000) {
      for (const [visitor, times] of this.requests) {
        if (times[times.length - 1] <= now - this.windowMs) this.requests.delete(visitor);
      }
    }
    const timestamps = (this.requests.get(key) ?? []).filter(
      (timestamp) => timestamp > now - this.windowMs
    );

    if (timestamps.length >= this.maxRequests) {
      this.requests.set(key, timestamps);
      return false;
    }

    timestamps.push(now);
    this.requests.set(key, timestamps);
    return true;
  }
}

// Reserve both UTC caps atomically before sending a paid request. A failed
// database call must never reset a shared budget to a fresh local counter.
export class ProviderBudget {
  private day = "";
  private month = "";
  private daily = 0;
  private monthly = 0;

  constructor(private name: string, private dayCap: number, private monthCap: number) {}

  async tryConsume(amount = 1): Promise<boolean> {
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        const { data, error } = await getAdminClient().rpc("reserve_provider_calls", {
          p_provider: this.name, p_amount: amount,
          p_day_cap: this.dayCap, p_month_cap: this.monthCap,
        });
        if (!error) return data === true;
      } catch {
        // Keep private client details out of logs.
      }
      logger.error("budget_store_unavailable", { provider: this.name });
      return false;
    }
    if (process.env.NODE_ENV === "production") return false;
    const today = new Date().toISOString().slice(0, 10);
    if (this.day !== today) { this.day = today; this.daily = 0; }
    if (this.month !== today.slice(0, 7)) { this.month = today.slice(0, 7); this.monthly = 0; }
    if (this.daily + amount > this.dayCap || this.monthly + amount > this.monthCap) return false;
    this.daily += amount;
    this.monthly += amount;
    return true;
  }
}

export function cap(name: string, fallback: number) {
  const n = Number(process.env[name] ?? fallback);
  return Number.isSafeInteger(n) && n >= 0 && n <= 2147483647 ? n : fallback;
}

export const meetingIpLimit = new MemorySlidingWindowLimit(10, 60_000);
export const suggestionCache = new MemoryLruCache<string, SuggestionResult>(
  24 * 60 * 60 * 1000,
  500
);
export const suggestionCoalescer = new MemoryRequestCoalescer();
export const suggestionIpLimit = new MemorySlidingWindowLimit(30, 60 * 1000);
export const geoapifyBudget = new ProviderBudget("geoapify", cap("GEOAPIFY_DAILY_CAP", 2500), 2147483647);

export const routeCache = new MemoryLruCache<string, import("../types").RoadRoute>(
  24 * 60 * 60 * 1000,
  500
);
export const routeCoalescer = new MemoryRequestCoalescer();
export const routeIpLimit = new MemorySlidingWindowLimit(60, 60 * 1000);
export const sessionSearchLimit = new MemorySlidingWindowLimit(5, 60 * 1000);

export const googlePlacesBudget = new ProviderBudget("places",
  cap("GOOGLE_PLACES_DAILY_CAP", 100), cap("GOOGLE_PLACES_MONTHLY_CAP", 800));
export const googlePlacesIpLimit = new MemorySlidingWindowLimit(20, 60 * 1000);

export type SuggestionResult = {
  suggestions: Suggestion[];
  source: "geoapify" | "photon";
};

export const googleTextSearchBudget = new ProviderBudget("text", 2147483647,
  cap("GOOGLE_TEXT_SEARCH_MONTHLY_CAP", 800));
export const googleTextSearchIpLimit = new MemorySlidingWindowLimit(5, 60 * 1000);
export const googleTextCache = new MemoryLruCache<string, import("../types").Venue[]>(
  10 * 60 * 1000,
  100
);
