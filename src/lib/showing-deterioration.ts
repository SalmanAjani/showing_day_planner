import { findCityById, type CityConfig, type CityId } from "@/lib/cities";
import {
  generateShowingRecommendations,
  type ShowingRecommendation,
  type SlotWeatherSummary,
} from "@/lib/recommendations";
import type { BookingWeatherSnapshot } from "@/lib/showings";
import type { ShowingRow } from "@/lib/supabase/server";
import type {
  CacheStatus,
  CityWeatherForecast,
  WeatherCondition,
} from "@/lib/weather";
import { getCachedCityForecast } from "@/lib/weather-cache";

/**
 * Minimum suitability score decrease (in points) required to flag a showing as worsened.
 */
export const SCORE_DROP_THRESHOLD = 20;

export type ForecastComparisonStatus =
  | "worsened"
  | "unchanged_or_improved"
  | "forecast_unavailable"
  | "baseline_unavailable";

export interface ShowingForecastComparison {
  readonly status: ForecastComparisonStatus;
  readonly baselineScore: number | null;
  readonly currentScore: number | null;
  readonly scoreDelta: number | null;
  readonly isStaleForecast: boolean;
  readonly reasons: readonly string[];
  readonly currentWeather: SlotWeatherSummary | null;
  readonly currentExplanation: string | null;
}

export interface ShowingWithForecastStatus extends ShowingRow {
  readonly forecastComparison: ShowingForecastComparison;
}

const SEVERE_CONDITION_LABELS = new Set<string>([
  "Thunderstorm",
  "Thunderstorm with slight hail",
  "Thunderstorm with heavy hail",
  "Light freezing drizzle",
  "Dense freezing drizzle",
  "Light freezing rain",
  "Heavy freezing rain",
  "Heavy snow",
  "Heavy snow showers",
  "Heavy rain",
  "Violent rain showers",
]);

/**
 * Returns true if the weather condition represents severe or hazardous weather
 * (thunderstorms, freezing precipitation, heavy snow, or heavy/violent rain).
 */
export function isSevereWeatherCondition(condition: WeatherCondition): boolean {
  return (
    condition.icon === "thunderstorm" ||
    SEVERE_CONDITION_LABELS.has(condition.label)
  );
}

function isValidBookingSnapshot(
  value: unknown
): value is BookingWeatherSnapshot {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<BookingWeatherSnapshot>;
  const summary = candidate.weatherSummary;
  return (
    Boolean(summary) &&
    typeof summary === "object" &&
    Boolean(summary?.dominantCondition) &&
    typeof summary?.dominantCondition?.label === "string" &&
    typeof summary?.dominantCondition?.icon === "string"
  );
}

export interface CompareShowingForecastParams {
  readonly showing: ShowingRow;
  readonly currentRecommendation: ShowingRecommendation | null;
  readonly currentForecastCacheStatus?: CacheStatus;
}

/**
 * Pure comparison between a saved showing's booking-time weather baseline
 * and the latest recommendation for its date and time slot.
 * Never mutates the showing or its saved baseline fields.
 */
export function compareShowingForecast({
  showing,
  currentRecommendation,
  currentForecastCacheStatus,
}: CompareShowingForecastParams): ShowingForecastComparison {
  if (!currentRecommendation) {
    return {
      status: "forecast_unavailable",
      baselineScore:
        typeof showing.booking_suitability_score === "number"
          ? showing.booking_suitability_score
          : null,
      currentScore: null,
      scoreDelta: null,
      isStaleForecast: false,
      reasons: [],
      currentWeather: null,
      currentExplanation: null,
    };
  }

  const isStaleForecast = currentForecastCacheStatus === "stale";
  const baselineScore = showing.booking_suitability_score;
  const baselineSnapshot = showing.booking_weather_snapshot;

  if (
    typeof baselineScore !== "number" ||
    !Number.isFinite(baselineScore) ||
    !isValidBookingSnapshot(baselineSnapshot)
  ) {
    return {
      status: "baseline_unavailable",
      baselineScore: null,
      currentScore: currentRecommendation.score,
      scoreDelta: null,
      isStaleForecast,
      reasons: [],
      currentWeather: currentRecommendation.weatherSummary,
      currentExplanation: currentRecommendation.explanation,
    };
  }

  const currentScore = currentRecommendation.score;
  const scoreDelta = currentScore - baselineScore;
  const scoreDrop = baselineScore - currentScore;

  const reasons: string[] = [];

  if (scoreDrop >= SCORE_DROP_THRESHOLD) {
    reasons.push(
      `Suitability score dropped by ${scoreDrop} points (from ${baselineScore} to ${currentScore}).`
    );
  }

  const wasSevereAtBooking = isSevereWeatherCondition(
    baselineSnapshot.weatherSummary.dominantCondition
  );
  const isSevereNow = isSevereWeatherCondition(
    currentRecommendation.weatherSummary.dominantCondition
  );

  if (isSevereNow && !wasSevereAtBooking) {
    reasons.push(
      `${currentRecommendation.weatherSummary.dominantCondition.label} is now forecast for this slot (not present at booking).`
    );
  }

  const status: ForecastComparisonStatus =
    reasons.length > 0 ? "worsened" : "unchanged_or_improved";

  return {
    status,
    baselineScore,
    currentScore,
    scoreDelta,
    isStaleForecast,
    reasons,
    currentWeather: currentRecommendation.weatherSummary,
    currentExplanation: currentRecommendation.explanation,
  };
}

export interface EvaluateShowingsDeps {
  readonly getForecast?: (city: CityConfig) => Promise<CityWeatherForecast>;
  readonly now?: () => Date;
}

interface CityEvaluationEntry {
  readonly recommendationsBySlotKey: Map<string, ShowingRecommendation>;
  readonly cacheStatus?: CacheStatus;
}

/**
 * Evaluates current forecast status for a list of upcoming showings,
 * fetching each distinct city's forecast at most once.
 */
export async function evaluateShowingsForecasts(
  showings: readonly ShowingRow[],
  deps: EvaluateShowingsDeps = {}
): Promise<ShowingWithForecastStatus[]> {
  if (showings.length === 0) {
    return [];
  }

  const getForecast = deps.getForecast ?? getCachedCityForecast;
  const now = (deps.now ?? (() => new Date()))();

  const distinctCityIds = Array.from(
    new Set(showings.map((showing) => showing.city_id))
  );

  const cityEvaluations = new Map<CityId, CityEvaluationEntry | null>();

  await Promise.all(
    distinctCityIds.map(async (cityId) => {
      const city = findCityById(cityId);
      if (!city) {
        cityEvaluations.set(cityId, null);
        return;
      }

      try {
        const forecast = await getForecast(city);
        const recommendations = generateShowingRecommendations(forecast, {
          now,
        });
        const recommendationsBySlotKey = new Map<
          string,
          ShowingRecommendation
        >();
        for (const rec of recommendations) {
          recommendationsBySlotKey.set(`${rec.date}:${rec.slotId}`, rec);
        }
        cityEvaluations.set(cityId, {
          recommendationsBySlotKey,
          cacheStatus: forecast.cacheStatus,
        });
      } catch {
        cityEvaluations.set(cityId, null);
      }
    })
  );

  return showings.map((showing) => {
    const cityEntry = cityEvaluations.get(showing.city_id) ?? null;
    const slotKey = `${showing.showing_date}:${showing.time_slot}`;
    const currentRecommendation =
      cityEntry?.recommendationsBySlotKey.get(slotKey) ?? null;

    const forecastComparison = compareShowingForecast({
      showing,
      currentRecommendation,
      currentForecastCacheStatus: cityEntry?.cacheStatus,
    });

    return {
      ...showing,
      forecastComparison,
    };
  });
}
