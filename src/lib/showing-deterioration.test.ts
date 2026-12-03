import { describe, expect, it, vi } from "vitest";
import { CITIES, getCityById, type CityId } from "@/lib/cities";
import type {
  ShowingRecommendation,
  ShowingSlotId,
} from "@/lib/recommendations";
import type { ShowingRow } from "@/lib/supabase/server";
import type { CityWeatherForecast, WeatherCondition } from "@/lib/weather";
import {
  SCORE_DROP_THRESHOLD,
  compareShowingForecast,
  evaluateShowingsForecasts,
} from "./showing-deterioration";

function makeShowing(overrides: Partial<ShowingRow> = {}): ShowingRow {
  return {
    id: "showing-1",
    city_id: "toronto",
    property_address: "100 Queen St W",
    showing_date: "2026-06-10",
    time_slot: "slot-14-16",
    agent_name: "Alex Patel",
    booking_suitability_score: 90,
    booking_weather_snapshot: {
      capturedAt: "2026-06-08T12:00:00.000Z",
      forecastFetchedAt: "2026-06-08T12:00:00.000Z",
      date: "2026-06-10",
      slotId: "slot-14-16",
      slotLabel: "2:00 PM–4:00 PM",
      explanation: "Dry, comfortable temperature, and light wind.",
      weatherSummary: {
        averageTemperatureC: 20,
        maxPrecipitationProbability: 10,
        totalPrecipitationMm: 0,
        maxWindSpeedKmh: 10,
        dominantCondition: { label: "Clear sky", icon: "sun" },
      },
    },
    created_at: "2026-06-08T12:00:00.000Z",
    ...overrides,
  };
}

function makeRecommendation(
  score: number,
  condition: WeatherCondition = { label: "Partly cloudy", icon: "partly-cloudy" },
  cityId: CityId = "toronto",
  date = "2026-06-10",
  slotId: ShowingSlotId = "slot-14-16"
): ShowingRecommendation {
  return {
    cityId,
    date,
    slotId,
    slotLabel: "2:00 PM–4:00 PM",
    startHour: 14,
    endHour: 16,
    score,
    rank: 1,
    explanation: "Test explanation.",
    weatherSummary: {
      averageTemperatureC: 19,
      maxPrecipitationProbability: 20,
      totalPrecipitationMm: 0.2,
      maxWindSpeedKmh: 15,
      dominantCondition: condition,
    },
  };
}

function makeCityForecast(
  cityId: CityId,
  date: string,
  startHour: number,
  weatherCode: number
): CityWeatherForecast {
  const city = getCityById(cityId);
  const pad = (h: number) => String(h).padStart(2, "0");
  return {
    cityId: city.id,
    cityName: city.name,
    timezone: "America/Toronto",
    cacheStatus: "fresh",
    daily: [],
    hourly: [
      {
        time: `${date}T${pad(startHour)}:00`,
        temperature: 20,
        precipitationProbability: weatherCode === 95 ? 80 : 10,
        precipitation: weatherCode === 95 ? 5 : 0,
        weatherCode,
        windSpeed: 12,
      },
      {
        time: `${date}T${pad(startHour + 1)}:00`,
        temperature: 20,
        precipitationProbability: weatherCode === 95 ? 80 : 10,
        precipitation: weatherCode === 95 ? 5 : 0,
        weatherCode,
        windSpeed: 12,
      },
    ],
    fetchedAt: "2026-06-10T10:00:00.000Z",
  };
}

const FIXED_MORNING_TORONTO = new Date("2026-06-10T12:00:00.000Z");

describe("showing forecast deterioration", () => {
  it("1. flags a warning when score decreases by at least 20 points", () => {
    const showing = makeShowing({ booking_suitability_score: 90 });
    const rec = makeRecommendation(90 - SCORE_DROP_THRESHOLD);

    const result = compareShowingForecast({
      showing,
      currentRecommendation: rec,
    });

    expect(result.status).toBe("worsened");
    expect(result.scoreDelta).toBe(-20);
    expect(result.reasons[0]).toContain("dropped by 20 points");
  });

  it("2. does not flag a warning for a decrease smaller than 20 points without severe weather", () => {
    const showing = makeShowing({ booking_suitability_score: 90 });
    const rec = makeRecommendation(71);

    const result = compareShowingForecast({
      showing,
      currentRecommendation: rec,
    });

    expect(result.status).toBe("unchanged_or_improved");
    expect(result.scoreDelta).toBe(-19);
    expect(result.reasons).toHaveLength(0);
  });

  it("3. does not flag a substantial score improvement", () => {
    const showing = makeShowing({ booking_suitability_score: 55 });
    const rec = makeRecommendation(95);

    const result = compareShowingForecast({
      showing,
      currentRecommendation: rec,
    });

    expect(result.status).toBe("unchanged_or_improved");
    expect(result.scoreDelta).toBe(40);
  });

  it("4. flags newly forecast severe weather even if score drop is under 20 points", () => {
    const showing = makeShowing({ booking_suitability_score: 60 });
    const rec = makeRecommendation(50, {
      label: "Thunderstorm",
      icon: "thunderstorm",
    });

    const result = compareShowingForecast({
      showing,
      currentRecommendation: rec,
    });

    expect(result.status).toBe("worsened");
    expect(result.reasons).toContain(
      "Thunderstorm is now forecast for this slot (not present at booking)."
    );
  });

  it("5. does not flag severe weather solely for remaining severe if already severe at booking", () => {
    const showing = makeShowing({
      booking_suitability_score: 35,
      booking_weather_snapshot: {
        capturedAt: "2026-06-08T12:00:00.000Z",
        forecastFetchedAt: "2026-06-08T12:00:00.000Z",
        date: "2026-06-10",
        slotId: "slot-14-16",
        slotLabel: "2:00 PM–4:00 PM",
        explanation: "Thunderstorms expected during this slot.",
        weatherSummary: {
          averageTemperatureC: 21,
          maxPrecipitationProbability: 80,
          totalPrecipitationMm: 6,
          maxWindSpeedKmh: 30,
          dominantCondition: { label: "Thunderstorm", icon: "thunderstorm" },
        },
      },
    });
    const rec = makeRecommendation(32, {
      label: "Thunderstorm",
      icon: "thunderstorm",
    });

    const result = compareShowingForecast({
      showing,
      currentRecommendation: rec,
    });

    expect(result.status).toBe("unchanged_or_improved");
    expect(result.reasons).toHaveLength(0);
  });

  it("6. returns baseline_unavailable when booking-time snapshot or score is missing", () => {
    const showing = makeShowing({
      booking_suitability_score: null,
      booking_weather_snapshot: null,
    });
    const rec = makeRecommendation(88);

    const result = compareShowingForecast({
      showing,
      currentRecommendation: rec,
    });

    expect(result.status).toBe("baseline_unavailable");
    expect(result.baselineScore).toBeNull();
    expect(result.currentScore).toBe(88);
    expect(result.currentWeather).not.toBeNull();
  });

  it("7. returns forecast_unavailable when current forecast cannot be obtained", async () => {
    const showing = makeShowing({ city_id: "brampton" });
    const getForecast = vi.fn(async () => {
      throw new Error("Upstream failure");
    });

    const results = await evaluateShowingsForecasts([showing], {
      getForecast,
      now: () => FIXED_MORNING_TORONTO,
    });

    expect(results).toHaveLength(1);
    expect(results[0].forecastComparison.status).toBe("forecast_unavailable");
    expect(results[0].forecastComparison.currentWeather).toBeNull();
  });

  it("8. returns forecast_unavailable for showing dates outside the 7-day forecast horizon", async () => {
    const farShowing = makeShowing({
      showing_date: "2026-06-28",
      booking_suitability_score: null,
      booking_weather_snapshot: null,
    });
    const getForecast = vi.fn(async () =>
      makeCityForecast("toronto", "2026-06-10", 14, 0)
    );

    const results = await evaluateShowingsForecasts([farShowing], {
      getForecast,
      now: () => FIXED_MORNING_TORONTO,
    });

    expect(results[0].forecastComparison.status).toBe("forecast_unavailable");
    expect(results[0].forecastComparison.currentScore).toBeNull();
  });

  it("9. never modifies the saved booking-time snapshot or score during comparison", async () => {
    const originalShowing = makeShowing({ booking_suitability_score: 92 });
    const snapshotBefore = JSON.stringify(
      originalShowing.booking_weather_snapshot
    );
    const getForecast = vi.fn(async () =>
      makeCityForecast("toronto", "2026-06-10", 14, 95)
    );

    const results = await evaluateShowingsForecasts([originalShowing], {
      getForecast,
      now: () => FIXED_MORNING_TORONTO,
    });

    expect(results[0].forecastComparison.status).toBe("worsened");
    expect(results[0].booking_suitability_score).toBe(92);
    expect(JSON.stringify(results[0].booking_weather_snapshot)).toBe(
      snapshotBefore
    );
  });

  it("10. evaluates all six cities using their own forecasts and deduplicates per-city fetches", async () => {
    const showings: ShowingRow[] = [
      ...CITIES.map((city, idx) =>
        makeShowing({
          id: `s-${city.id}`,
          city_id: city.id,
          showing_date: "2026-06-10",
          time_slot: "slot-14-16",
          booking_suitability_score: 90,
          property_address: `${idx + 1} Main St`,
        })
      ),
      // Second showing in toronto to verify deduplicated weather fetch
      makeShowing({
        id: "s-toronto-2",
        city_id: "toronto",
        showing_date: "2026-06-10",
        time_slot: "slot-14-16",
        booking_suitability_score: 90,
      }),
    ];

    const getForecast = vi.fn(async (city) =>
      // Make milton have a thunderstorm while others stay clear
      makeCityForecast(
        city.id,
        "2026-06-10",
        14,
        city.id === "milton" ? 95 : 0
      )
    );

    const results = await evaluateShowingsForecasts(showings, {
      getForecast,
      now: () => FIXED_MORNING_TORONTO,
    });

    expect(getForecast).toHaveBeenCalledTimes(CITIES.length);
    const miltonResult = results.find((r) => r.city_id === "milton");
    const torontoResult = results.find((r) => r.city_id === "toronto");
    expect(miltonResult?.forecastComparison.status).toBe("worsened");
    expect(torontoResult?.forecastComparison.status).toBe(
      "unchanged_or_improved"
    );
  });
});
