import { describe, expect, it } from "vitest";
import { CITIES, type CityId } from "@/lib/cities";
import type { CityWeatherForecast, HourlyForecastItem } from "@/lib/weather";
import {
  generateShowingRecommendations,
  parseTorontoLocalTimestamp,
  scoreSlotWeather,
} from "./index";

function makeHour(
  time: string,
  overrides: Partial<Omit<HourlyForecastItem, "time">> = {}
): HourlyForecastItem {
  return {
    time,
    temperature: 20,
    precipitationProbability: 0,
    precipitation: 0,
    weatherCode: 0,
    windSpeed: 10,
    ...overrides,
  };
}

function makeSlotHours(
  date: string,
  startHour: number,
  overrides: Partial<Omit<HourlyForecastItem, "time">> = {}
): HourlyForecastItem[] {
  const pad = (h: number) => String(h).padStart(2, "0");
  return [
    makeHour(`${date}T${pad(startHour)}:00`, overrides),
    makeHour(`${date}T${pad(startHour + 1)}:00`, overrides),
  ];
}

function makeForecast(
  hourly: HourlyForecastItem[],
  cityId: CityId = "brampton"
): CityWeatherForecast {
  return {
    cityId,
    cityName: "Brampton",
    timezone: "America/Toronto",
    daily: [],
    hourly,
    fetchedAt: "2026-06-10T08:00:00.000Z",
  };
}

const FIXED_MORNING_TORONTO = new Date("2026-06-10T12:00:00.000Z"); // 08:00 EDT in Toronto

describe("recommendation engine", () => {
  it("1. produces a high score and grounded explanation for dry, comfortable weather", () => {
    const forecast = makeForecast(
      makeSlotHours("2026-06-10", 10, {
        temperature: 20,
        precipitationProbability: 5,
        precipitation: 0,
        weatherCode: 1,
        windSpeed: 12,
      })
    );

    const results = generateShowingRecommendations(forecast, {
      now: FIXED_MORNING_TORONTO,
    });

    expect(results).toHaveLength(1);
    expect(results[0].score).toBe(100);
    expect(results[0].rank).toBe(1);
    expect(results[0].explanation).toBe(
      "Dry, comfortable temperature, and light wind."
    );
  });

  it("2. reduces suitability as rain probability increases", () => {
    const lowProb = scoreSlotWeather(
      makeSlotHours("2026-06-10", 10, { precipitationProbability: 10 })
    );
    const medProb = scoreSlotWeather(
      makeSlotHours("2026-06-10", 10, { precipitationProbability: 50 })
    );
    const highProb = scoreSlotWeather(
      makeSlotHours("2026-06-10", 10, { precipitationProbability: 85 })
    );

    expect(lowProb.score).toBeGreaterThan(medProb.score);
    expect(medProb.score).toBeGreaterThan(highProb.score);
  });

  it("3. reduces suitability as expected precipitation increases", () => {
    const dry = scoreSlotWeather(
      makeSlotHours("2026-06-10", 12, { precipitation: 0 })
    );
    const lightRain = scoreSlotWeather(
      makeSlotHours("2026-06-10", 12, { precipitation: 1.5 })
    );
    const heavyRain = scoreSlotWeather(
      makeSlotHours("2026-06-10", 12, { precipitation: 6 })
    );

    expect(dry.score).toBeGreaterThan(lightRain.score);
    expect(lightRain.score).toBeGreaterThan(heavyRain.score);
  });

  it("4. reduces suitability for strong winds", () => {
    const calm = scoreSlotWeather(
      makeSlotHours("2026-06-10", 14, { windSpeed: 10 })
    );
    const moderate = scoreSlotWeather(
      makeSlotHours("2026-06-10", 14, { windSpeed: 28 })
    );
    const strong = scoreSlotWeather(
      makeSlotHours("2026-06-10", 14, { windSpeed: 55 })
    );

    expect(calm.score).toBeGreaterThan(moderate.score);
    expect(moderate.score).toBeGreaterThan(strong.score);
    expect(strong.explanation.toLowerCase()).toContain("wind");
  });

  it("5. reduces suitability for extreme cold and extreme heat", () => {
    const ideal = scoreSlotWeather(
      makeSlotHours("2026-06-10", 12, { temperature: 20 })
    );
    const extremeCold = scoreSlotWeather(
      makeSlotHours("2026-06-10", 12, { temperature: -20 })
    );
    const extremeHeat = scoreSlotWeather(
      makeSlotHours("2026-06-10", 12, { temperature: 38 })
    );

    expect(extremeCold.score).toBeLessThan(ideal.score - 25);
    expect(extremeHeat.score).toBeLessThan(ideal.score - 25);
  });

  it("6. applies a substantial penalty for thunderstorms even when temperature is comfortable", () => {
    const thunderstorm = scoreSlotWeather(
      makeSlotHours("2026-06-10", 14, {
        temperature: 21,
        precipitationProbability: 70,
        precipitation: 3,
        weatherCode: 95,
        windSpeed: 20,
      })
    );

    expect(thunderstorm.score).toBeLessThanOrEqual(40);
    expect(thunderstorm.explanation).toContain("Thunderstorms expected");
  });

  it("7. omits slots with missing or incomplete hourly data instead of fabricating scores", () => {
    const forecast = makeForecast([
      // Slot 10-12 has only 10:00 (missing 11:00) -> must be omitted
      makeHour("2026-06-10T10:00"),
      // Slot 12-14 has both 12:00 and 13:00 -> valid
      ...makeSlotHours("2026-06-10", 12),
      // Slot 14-16 has a non-finite value -> must be omitted
      makeHour("2026-06-10T14:00", { temperature: Number.NaN }),
      makeHour("2026-06-10T15:00"),
    ]);

    const results = generateShowingRecommendations(forecast, {
      now: FIXED_MORNING_TORONTO,
    });

    expect(results).toHaveLength(1);
    expect(results[0].slotId).toBe("slot-12-14");
  });

  it("8. clamps all scores between 0 and 100", () => {
    const worstCase = scoreSlotWeather(
      makeSlotHours("2026-06-10", 16, {
        temperature: -25,
        precipitationProbability: 100,
        precipitation: 25,
        weatherCode: 99,
        windSpeed: 75,
      })
    );
    const bestCase = scoreSlotWeather(
      makeSlotHours("2026-06-10", 10, {
        temperature: 20,
        precipitationProbability: 0,
        precipitation: 0,
        weatherCode: 0,
        windSpeed: 5,
      })
    );

    expect(worstCase.score).toBeGreaterThanOrEqual(0);
    expect(worstCase.score).toBeLessThanOrEqual(100);
    expect(worstCase.score).toBe(0);
    expect(bestCase.score).toBe(100);
  });

  it("9. orders recommendations from highest score to lowest score with sequential ranks", () => {
    const forecast = makeForecast([
      ...makeSlotHours("2026-06-10", 10, {
        precipitationProbability: 85,
        precipitation: 5,
        weatherCode: 63,
      }),
      ...makeSlotHours("2026-06-10", 12, {
        temperature: 20,
        precipitationProbability: 0,
        precipitation: 0,
        weatherCode: 0,
        windSpeed: 8,
      }),
      ...makeSlotHours("2026-06-10", 14, {
        temperature: 20,
        precipitationProbability: 30,
        precipitation: 0.5,
        weatherCode: 2,
        windSpeed: 15,
      }),
    ]);

    const results = generateShowingRecommendations(forecast, {
      now: FIXED_MORNING_TORONTO,
    });

    expect(results.map((r) => r.slotId)).toEqual([
      "slot-12-14",
      "slot-14-16",
      "slot-10-12",
    ]);
    expect(results.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(results[0].score).toBeGreaterThan(results[1].score);
    expect(results[1].score).toBeGreaterThan(results[2].score);
  });

  it("10. breaks equal scores deterministically by lower precipitation, earlier date, then earlier slot", () => {
    const forecast = makeForecast([
      // Equal score (both 100), later date
      ...makeSlotHours("2026-06-11", 10, { precipitation: 0 }),
      // Equal score (both 100), earlier date, later slot
      ...makeSlotHours("2026-06-10", 14, { precipitation: 0 }),
      // Equal score (both 100), earlier date, earlier slot
      ...makeSlotHours("2026-06-10", 10, { precipitation: 0 }),
    ]);

    const results = generateShowingRecommendations(forecast, {
      now: FIXED_MORNING_TORONTO,
    });

    expect(results.map((r) => `${r.date}:${r.slotId}`)).toEqual([
      "2026-06-10:slot-10-12",
      "2026-06-10:slot-14-16",
      "2026-06-11:slot-10-12",
    ]);
  });

  it("11. handles local time-slot boundaries, UTC conversions, and excludes past slots in Toronto", () => {
    // 2026-06-10T16:30:00Z is 12:30 PM EDT in Toronto:
    // - 2026-06-09 is historical -> excluded
    // - 2026-06-10 10:00 AM–12:00 PM has already ended -> excluded
    // - 2026-06-10 12:00 PM–2:00 PM is ongoing -> included
    // - 2026-06-10 09:00 and 18:00 are outside showing hours -> excluded
    const nowToronto = new Date("2026-06-10T16:30:00.000Z");

    const forecast = makeForecast([
      ...makeSlotHours("2026-06-09", 14),
      makeHour("2026-06-10T09:00"),
      ...makeSlotHours("2026-06-10", 10),
      ...makeSlotHours("2026-06-10", 12),
      // UTC timestamps corresponding to 16:00 EDT (20:00Z) and 17:00 EDT (21:00Z)
      makeHour("2026-06-10T20:00:00Z"),
      makeHour("2026-06-10T21:00:00Z"),
      makeHour("2026-06-10T18:00"),
    ]);

    const results = generateShowingRecommendations(forecast, {
      now: nowToronto,
    });

    expect(results.map((r) => r.slotId)).toEqual(["slot-12-14", "slot-16-18"]);
    expect(parseTorontoLocalTimestamp("2026-06-10T20:00:00Z")).toEqual({
      date: "2026-06-10",
      hour: 16,
    });
  });

  it("12. supports all six configured GTA cities without hardcoding Toronto", () => {
    for (const city of CITIES) {
      const forecast: CityWeatherForecast = {
        cityId: city.id,
        cityName: city.name,
        timezone: city.timezone,
        daily: [],
        hourly: makeSlotHours("2026-06-10", 14),
        fetchedAt: "2026-06-10T08:00:00.000Z",
      };

      const results = generateShowingRecommendations(forecast, {
        now: FIXED_MORNING_TORONTO,
      });

      expect(results).toHaveLength(1);
      expect(results[0].cityId).toBe(city.id);
    }
  });
});
