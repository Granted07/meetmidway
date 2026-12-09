import type { Suggestion } from "../types";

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

export interface GeoapifyBudget {
  tryConsume(amount?: number): boolean;
  remaining(): number;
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

export class UtcDailyGeoapifyBudget implements GeoapifyBudget {
  private consumed = 0;
  private utcDate = this.currentUtcDate();

  constructor(private readonly cap: number) {}

  private currentUtcDate(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private resetIfNeeded(): void {
    const today = this.currentUtcDate();
    if (today !== this.utcDate) {
      this.utcDate = today;
      this.consumed = 0;
    }
  }

  tryConsume(amount = 1): boolean {
    this.resetIfNeeded();
    if (this.consumed + amount > this.cap) return false;
    this.consumed += amount;
    return true;
  }

  remaining(): number {
    this.resetIfNeeded();
    return Math.max(0, this.cap - this.consumed);
  }
}

export class UtcMonthlyBudget implements GeoapifyBudget {
  private consumed = 0;
  private utcMonth = this.currentUtcMonth();

  constructor(private readonly cap: number) {}

  private currentUtcMonth(): string {
    return new Date().toISOString().slice(0, 7);
  }

  private resetIfNeeded(): void {
    const month = this.currentUtcMonth();
    if (month !== this.utcMonth) {
      this.utcMonth = month;
      this.consumed = 0;
    }
  }

  tryConsume(amount = 1): boolean {
    this.resetIfNeeded();
    if (this.consumed + amount > this.cap) return false;
    this.consumed += amount;
    return true;
  }

  remaining(): number {
    this.resetIfNeeded();
    return Math.max(0, this.cap - this.consumed);
  }
}

function parseDailyCap(): number {
  const configured = Number.parseInt(process.env.GEOAPIFY_DAILY_CAP ?? "2500", 10);
  return Number.isFinite(configured) && configured >= 0 ? configured : 2500;
}

export const suggestionCache = new MemoryLruCache<string, SuggestionResult>(
  24 * 60 * 60 * 1000,
  500
);
export const suggestionCoalescer = new MemoryRequestCoalescer();
export const suggestionIpLimit = new MemorySlidingWindowLimit(30, 60 * 1000);
export const geoapifyBudget = new UtcDailyGeoapifyBudget(parseDailyCap());

export const routeCache = new MemoryLruCache<string, import("../types").RoadRoute>(
  24 * 60 * 60 * 1000,
  500
);
export const routeCoalescer = new MemoryRequestCoalescer();
export const routeIpLimit = new MemorySlidingWindowLimit(60, 60 * 1000);
export const sessionSearchLimit = new MemorySlidingWindowLimit(5, 60 * 1000);

function parseGoogleMonthlyCap(): number {
  const configured = Number.parseInt(process.env.GOOGLE_PLACES_MONTHLY_CAP ?? "800", 10);
  return Number.isFinite(configured) && configured >= 0 ? configured : 800;
}

export const googlePlacesBudget = new UtcMonthlyBudget(parseGoogleMonthlyCap());export const googlePlacesIpLimit = new MemorySlidingWindowLimit(20, 60 * 1000);

export type SuggestionResult = {
  suggestions: Suggestion[];
  source: "geoapify" | "photon";
};

function parseTextSearchMonthlyCap(): number {
  const configured = Number.parseInt(process.env.GOOGLE_TEXT_SEARCH_MONTHLY_CAP ?? "800", 10);
  return Number.isFinite(configured) && configured >= 0 ? configured : 800;
}

// Custom search (Text Search Enterprise) has its own free cap, separate from nearby search.
export const googleTextSearchBudget = new UtcMonthlyBudget(parseTextSearchMonthlyCap());
export const googleTextSearchIpLimit = new MemorySlidingWindowLimit(5, 60 * 1000);
export const googleTextCache = new MemoryLruCache<string, import("../types").Venue[]>(
  10 * 60 * 1000,
  100
);
