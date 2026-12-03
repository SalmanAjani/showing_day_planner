import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/weather/route";
import { getCityById } from "@/lib/cities";
import type { CityWeatherForecast } from "@/lib/weather";
import {
  DEFAULT_WEATHER_CACHE_TTL_MS,
  calculateCacheExpiresAt,
  getCachedCityForecast,
} from "./weather-cache";

function makeSampleForecast(
  cityId: "toronto" | "brampton" = "toronto",
  fetchedAt = "2026-06-10T12:00:00.000Z"
): CityWeatherForecast {
  const city = getCityById(cityId);
  return {
    cityId: city.id,
    cityName: city.name,
    timezone: "America/Toronto",
    daily: [
      {
        date: "2026-06-10",
        weatherCode: 1,
        condition: { label: "Mainly clear", icon: "partly-cloudy" },
        temperatureMax: 22,
        temperatureMin: 13,
        precipitationProbabilityMax: 10,
        precipitationSum: 0,
        windSpeedMax: 14,
      },
    ],
    hourly: [
      {
        time: "2026-06-10T10:00",
        temperature: 20,
        precipitationProbability: 10,
        precipitation: 0,
        weatherCode: 1,
        windSpeed: 12,
      },
    ],
    fetchedAt,
  };
}

interface MockCacheRow {
  city_id: string;
  forecast_data: unknown;
  fetched_at: string;
  expires_at: string;
}

function createMockSupabase(options: {
  row?: MockCacheRow | null;
  readError?: { message: string } | null;
  writeError?: { message: string } | null;
}) {
  const upsertSpy = vi.fn(async () => ({
    error: options.writeError ?? null,
  }));

  const maybeSingleSpy = vi.fn(async () => ({
    data: options.row ?? null,
    error: options.readError ?? null,
  }));

  const eqSpy = vi.fn(() => ({ maybeSingle: maybeSingleSpy }));
  const selectSpy = vi.fn(() => ({ eq: eqSpy }));

  const client = {
    from: vi.fn(() => ({
      select: selectSpy,
      upsert: upsertSpy,
    })),
  } as unknown as SupabaseClient;

  return { client, upsertSpy, maybeSingleSpy };
}

describe("weather cache integration", () => {
  it("1. returns valid non-expired cached forecast without calling Open-Meteo", async () => {
    const toronto = getCityById("toronto");
    const cachedForecast = makeSampleForecast(
      "toronto",
      "2026-06-10T12:00:00.000Z"
    );
    const { client } = createMockSupabase({
      row: {
        city_id: "toronto",
        forecast_data: cachedForecast,
        fetched_at: "2026-06-10T12:00:00.000Z",
        expires_at: "2026-06-10T13:00:00.000Z",
      },
    });
    const fetchForecast = vi.fn();

    const result = await getCachedCityForecast(toronto, {
      getSupabaseClient: () => client,
      fetchForecast,
      now: () => new Date("2026-06-10T12:30:00.000Z"),
    });

    expect(fetchForecast).not.toHaveBeenCalled();
    expect(result.cacheStatus).toBe("cached");
    expect(result.cityId).toBe("toronto");
    expect(result.fetchedAt).toBe("2026-06-10T12:00:00.000Z");
    expect(result.cacheDetails).toEqual({
      outcome: "cache_hit",
      fetchedAt: "2026-06-10T12:00:00.000Z",
      expiresAt: "2026-06-10T13:00:00.000Z",
      cacheWriteSucceeded: null,
    });
  });

  it("2. fetches and stores fresh forecast when cache is missing", async () => {
    const brampton = getCityById("brampton");
    const freshForecast = makeSampleForecast(
      "brampton",
      "2026-06-10T14:00:00.000Z"
    );
    const { client, upsertSpy } = createMockSupabase({ row: null });
    const fetchForecast = vi.fn(async () => freshForecast);

    const result = await getCachedCityForecast(brampton, {
      getSupabaseClient: () => client,
      fetchForecast,
      now: () => new Date("2026-06-10T14:00:00.000Z"),
    });

    expect(fetchForecast).toHaveBeenCalledTimes(1);
    expect(upsertSpy).toHaveBeenCalledWith(
      {
        city_id: "brampton",
        forecast_data: freshForecast,
        fetched_at: "2026-06-10T14:00:00.000Z",
        expires_at: "2026-06-10T15:00:00.000Z",
      },
      { onConflict: "city_id" }
    );
    expect(result.cacheStatus).toBe("fresh");
    expect(result.cacheDetails).toEqual({
      outcome: "cache_miss",
      fetchedAt: "2026-06-10T14:00:00.000Z",
      expiresAt: "2026-06-10T15:00:00.000Z",
      cacheWriteSucceeded: true,
    });
  });

  it("3. refreshes expired cache from Open-Meteo and updates Supabase", async () => {
    const toronto = getCityById("toronto");
    const oldForecast = makeSampleForecast(
      "toronto",
      "2026-06-10T10:00:00.000Z"
    );
    const freshForecast = makeSampleForecast(
      "toronto",
      "2026-06-10T12:05:00.000Z"
    );
    const { client, upsertSpy } = createMockSupabase({
      row: {
        city_id: "toronto",
        forecast_data: oldForecast,
        fetched_at: "2026-06-10T10:00:00.000Z",
        expires_at: "2026-06-10T11:00:00.000Z",
      },
    });
    const fetchForecast = vi.fn(async () => freshForecast);

    const result = await getCachedCityForecast(toronto, {
      getSupabaseClient: () => client,
      fetchForecast,
      now: () => new Date("2026-06-10T12:05:00.000Z"),
    });

    expect(fetchForecast).toHaveBeenCalledTimes(1);
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(result.cacheStatus).toBe("fresh");
    expect(result.fetchedAt).toBe("2026-06-10T12:05:00.000Z");
    expect(result.cacheDetails).toEqual({
      outcome: "cache_expired",
      fetchedAt: "2026-06-10T12:05:00.000Z",
      expiresAt: "2026-06-10T13:05:00.000Z",
      cacheWriteSucceeded: true,
    });
  });

  it("4. falls back to stale cached forecast when Open-Meteo fails", async () => {
    const toronto = getCityById("toronto");
    const staleForecast = makeSampleForecast(
      "toronto",
      "2026-06-10T09:00:00.000Z"
    );
    const { client } = createMockSupabase({
      row: {
        city_id: "toronto",
        forecast_data: staleForecast,
        fetched_at: "2026-06-10T09:00:00.000Z",
        expires_at: "2026-06-10T10:00:00.000Z",
      },
    });
    const fetchForecast = vi.fn(async () => {
      throw new Error("Open-Meteo HTTP 503");
    });

    const result = await getCachedCityForecast(toronto, {
      getSupabaseClient: () => client,
      fetchForecast,
      now: () => new Date("2026-06-10T12:00:00.000Z"),
    });

    expect(result.cacheStatus).toBe("stale");
    expect(result.fetchedAt).toBe("2026-06-10T09:00:00.000Z");
    expect(result.cityId).toBe("toronto");
    expect(result.cacheDetails).toEqual({
      outcome: "stale_fallback",
      fetchedAt: "2026-06-10T09:00:00.000Z",
      expiresAt: "2026-06-10T10:00:00.000Z",
      cacheWriteSucceeded: null,
    });
  });

  it("5. throws a safe error when Open-Meteo fails and no cached data exists", async () => {
    const toronto = getCityById("toronto");
    const { client } = createMockSupabase({
      row: null,
      readError: { message: "secret internal postgres connection detail" },
    });
    const fetchForecast = vi.fn(async () => {
      throw new Error("Upstream timeout");
    });

    await expect(
      getCachedCityForecast(toronto, {
        getSupabaseClient: () => client,
        fetchForecast,
        now: () => new Date("2026-06-10T12:00:00.000Z"),
      })
    ).rejects.toThrow(
      "Weather forecast is temporarily unavailable. Please try again shortly."
    );
  });

  it("6. returns fresh weather even when Supabase upsert fails", async () => {
    const toronto = getCityById("toronto");
    const freshForecast = makeSampleForecast(
      "toronto",
      "2026-06-10T12:00:00.000Z"
    );
    const { client, upsertSpy } = createMockSupabase({
      row: null,
      writeError: { message: "permission denied" },
    });
    const fetchForecast = vi.fn(async () => freshForecast);

    const result = await getCachedCityForecast(toronto, {
      getSupabaseClient: () => client,
      fetchForecast,
      now: () => new Date("2026-06-10T12:00:00.000Z"),
    });

    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(result.cacheStatus).toBe("fresh");
    expect(result.cityId).toBe("toronto");
    expect(result.cacheDetails).toEqual({
      outcome: "fresh_not_cached",
      fetchedAt: "2026-06-10T12:00:00.000Z",
      expiresAt: null,
      cacheWriteSucceeded: false,
    });
  });

  it("7. rejects missing or invalid city query parameter with HTTP 400", async () => {
    const missingRes = await GET(new Request("http://localhost/api/weather"));
    expect(missingRes.status).toBe(400);

    const invalidRes = await GET(
      new Request("http://localhost/api/weather?city=ottawa")
    );
    expect(invalidRes.status).toBe(400);
    const body = (await invalidRes.json()) as { error: string };
    expect(body.error).toContain("Unsupported city");
  });

  it("8. calculates cache expiration in UTC using the 1-hour default TTL", () => {
    const fetchedAt = new Date("2026-06-10T23:30:00.000Z");
    const expiresAt = calculateCacheExpiresAt(fetchedAt);

    expect(DEFAULT_WEATHER_CACHE_TTL_MS).toBe(3_600_000);
    expect(expiresAt).toBe("2026-06-11T00:30:00.000Z");
  });

  it("9. proceeds to Open-Meteo when Supabase read fails instead of crashing or faking a cache hit", async () => {
    const toronto = getCityById("toronto");
    const freshForecast = makeSampleForecast(
      "toronto",
      "2026-06-10T12:00:00.000Z"
    );
    const { client } = createMockSupabase({
      row: null,
      readError: { message: "connection reset" },
    });
    const fetchForecast = vi.fn(async () => freshForecast);

    const result = await getCachedCityForecast(toronto, {
      getSupabaseClient: () => client,
      fetchForecast,
      now: () => new Date("2026-06-10T12:00:00.000Z"),
    });

    expect(fetchForecast).toHaveBeenCalledTimes(1);
    expect(result.cacheStatus).toBe("fresh");
  });
});
