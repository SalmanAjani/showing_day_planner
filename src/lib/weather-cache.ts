import type { SupabaseClient } from "@supabase/supabase-js";
import type { CityConfig } from "@/lib/cities";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  fetchCityForecast,
  isValidCachedForecast,
  type CityWeatherForecast,
} from "@/lib/weather";

/**
 * Default weather cache lifetime: 1 hour (in milliseconds).
 * Override with WEATHER_CACHE_TTL_SECONDS if a different TTL is needed.
 */
export const DEFAULT_WEATHER_CACHE_TTL_MS = 60 * 60 * 1000;

export function getWeatherCacheTtlMs(): number {
  const envSeconds = process.env.WEATHER_CACHE_TTL_SECONDS;
  if (!envSeconds) {
    return DEFAULT_WEATHER_CACHE_TTL_MS;
  }
  const parsed = Number(envSeconds);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_WEATHER_CACHE_TTL_MS;
  }
  return Math.round(parsed * 1000);
}

/**
 * Computes the UTC expiration timestamp ISO string from fetchedAt + ttlMs.
 */
export function calculateCacheExpiresAt(
  fetchedAt: Date,
  ttlMs: number = getWeatherCacheTtlMs()
): string {
  return new Date(fetchedAt.getTime() + ttlMs).toISOString();
}

export interface WeatherCacheDeps {
  readonly getSupabaseClient?: () => SupabaseClient;
  readonly fetchForecast?: (city: CityConfig) => Promise<CityWeatherForecast>;
  readonly now?: () => Date;
  readonly ttlMs?: number;
}

interface CachedRowResult {
  readonly forecast: CityWeatherForecast;
  readonly fetchedAt: string;
  readonly expiresAtIso: string;
  readonly expiresAtMs: number;
}

async function readWeatherCache(
  client: SupabaseClient,
  city: CityConfig
): Promise<CachedRowResult | null> {
  const { data, error } = await client
    .from("weather_cache")
    .select("city_id, forecast_data, fetched_at, expires_at")
    .eq("city_id", city.id)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  if (!isValidCachedForecast(data.forecast_data, city.id)) {
    return null;
  }

  const expiresAtRaw = String(data.expires_at);
  const expiresAtMs = Date.parse(expiresAtRaw);
  const fetchedAt =
    typeof data.fetched_at === "string"
      ? data.fetched_at
      : data.forecast_data.fetchedAt;

  if (!Number.isFinite(expiresAtMs)) {
    return null;
  }

  return {
    forecast: data.forecast_data,
    fetchedAt,
    expiresAtIso: new Date(expiresAtMs).toISOString(),
    expiresAtMs,
  };
}

async function writeWeatherCache(
  client: SupabaseClient,
  city: CityConfig,
  forecast: CityWeatherForecast,
  fetchedAtIso: string,
  expiresAtIso: string
): Promise<void> {
  const { error } = await client.from("weather_cache").upsert(
    {
      city_id: city.id,
      forecast_data: forecast,
      fetched_at: fetchedAtIso,
      expires_at: expiresAtIso,
    },
    { onConflict: "city_id" }
  );

  if (error) {
    throw new Error("Failed to upsert weather_cache.");
  }
}

/**
 * Retrieves a 7-day forecast for the given city using Supabase `weather_cache`
 * with a 1-hour default TTL and graceful stale fallback on Open-Meteo failure.
 */
export async function getCachedCityForecast(
  city: CityConfig,
  deps: WeatherCacheDeps = {}
): Promise<CityWeatherForecast> {
  const getClient = deps.getSupabaseClient ?? createSupabaseServerClient;
  const fetchForecast = deps.fetchForecast ?? fetchCityForecast;
  const now = (deps.now ?? (() => new Date()))();
  const ttlMs = deps.ttlMs ?? getWeatherCacheTtlMs();

  let supabase: SupabaseClient | null = null;
  try {
    supabase = getClient();
  } catch {
    supabase = null;
  }

  let cached: CachedRowResult | null = null;
  if (supabase) {
    try {
      cached = await readWeatherCache(supabase, city);
    } catch {
      cached = null;
    }
  }

  if (cached && cached.expiresAtMs > now.getTime()) {
    return {
      ...cached.forecast,
      fetchedAt: cached.fetchedAt,
      cacheStatus: "cached",
      cacheDetails: {
        outcome: "cache_hit",
        fetchedAt: cached.fetchedAt,
        expiresAt: cached.expiresAtIso,
        cacheWriteSucceeded: null,
      },
    };
  }

  try {
    const fresh = await fetchForecast(city);
    const parsedFetchedAt = Date.parse(fresh.fetchedAt);
    const fetchedAtDate = Number.isFinite(parsedFetchedAt)
      ? new Date(parsedFetchedAt)
      : now;
    const fetchedAtIso = fetchedAtDate.toISOString();
    const expiresAtIso = calculateCacheExpiresAt(fetchedAtDate, ttlMs);

    let cacheWriteSucceeded = false;
    if (supabase) {
      try {
        await writeWeatherCache(
          supabase,
          city,
          fresh,
          fetchedAtIso,
          expiresAtIso
        );
        cacheWriteSucceeded = true;
      } catch {
        cacheWriteSucceeded = false;
      }
    }

    const outcome = cacheWriteSucceeded
      ? cached
        ? "cache_expired"
        : "cache_miss"
      : "fresh_not_cached";

    return {
      ...fresh,
      fetchedAt: fetchedAtIso,
      cacheStatus: "fresh",
      cacheDetails: {
        outcome,
        fetchedAt: fetchedAtIso,
        expiresAt: cacheWriteSucceeded ? expiresAtIso : null,
        cacheWriteSucceeded,
      },
    };
  } catch {
    if (cached) {
      return {
        ...cached.forecast,
        fetchedAt: cached.fetchedAt,
        cacheStatus: "stale",
        cacheDetails: {
          outcome: "stale_fallback",
          fetchedAt: cached.fetchedAt,
          expiresAt: cached.expiresAtIso,
          cacheWriteSucceeded: null,
        },
      };
    }

    throw new Error(
      "Weather forecast is temporarily unavailable. Please try again shortly."
    );
  }
}
