"use client";

import { useMemo, useState } from "react";
import { getCityById, type CityId } from "@/lib/cities";
import {
  generateShowingRecommendations,
  type ShowingRecommendation,
} from "@/lib/recommendations";
import type { CityWeatherForecast } from "@/lib/weather";

export type ForecastState =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | { readonly status: "success"; readonly data: CityWeatherForecast };

interface ShowingRecommendationsProps {
  readonly selectedCityId: CityId;
  readonly state: ForecastState;
  readonly onRetry: () => void;
}

const DAY_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "America/Toronto",
});

function formatRecommendationDate(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateStr;
  }
  const [year, month, day] = parts;
  // Use noon UTC so formatting in America/Toronto never shifts to the previous calendar day.
  const utcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return DAY_DATE_FORMATTER.format(utcNoon);
}

interface SuitabilityBadge {
  readonly label: string;
  readonly badgeClass: string;
  readonly barClass: string;
}

function getSuitabilityIndicator(score: number): SuitabilityBadge {
  if (score >= 85) {
    return {
      label: "Ideal",
      badgeClass:
        "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-200",
      barClass: "bg-emerald-600 dark:bg-emerald-400",
    };
  }
  if (score >= 65) {
    return {
      label: "Good",
      badgeClass:
        "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/60 dark:text-sky-200",
      barClass: "bg-sky-600 dark:bg-sky-400",
    };
  }
  if (score >= 45) {
    return {
      label: "Fair",
      badgeClass:
        "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-200",
      barClass: "bg-amber-500 dark:bg-amber-400",
    };
  }
  return {
    label: "Poor",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-200",
    barClass: "bg-rose-600 dark:bg-rose-400",
  };
}

function RecommendationCard({ item }: { readonly item: ShowingRecommendation }) {
  const formattedDate = formatRecommendationDate(item.date);
  const suitability = getSuitabilityIndicator(item.score);
  const isTopPick = item.rank === 1;

  return (
    <li
      className={`rounded-xl border p-4 transition-colors ${
        isTopPick
          ? "border-zinc-900 bg-zinc-50/90 dark:border-zinc-200 dark:bg-zinc-900"
          : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-zinc-900 px-2 py-0.5 font-mono text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
              #{item.rank}
            </span>
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
              {formattedDate}
            </p>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${suitability.badgeClass}`}
            >
              {suitability.label}
            </span>
          </div>
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {item.slotLabel}
          </p>
        </div>

        <div className="text-right">
          <p className="font-mono text-lg font-bold text-zinc-900 dark:text-zinc-50">
            {item.score}
            <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
              /100
            </span>
          </p>
          <div
            aria-hidden="true"
            className="mt-1 h-1.5 w-20 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
          >
            <div
              className={`h-full rounded-full ${suitability.barClass}`}
              style={{ width: `${item.score}%` }}
            />
          </div>
        </div>
      </div>

      <p className="mt-3 text-sm leading-5 text-zinc-700 dark:text-zinc-300">
        {item.explanation}
      </p>

      <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-zinc-100 pt-2.5 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
        <div>
          <dt className="sr-only">Condition</dt>
          <dd className="font-medium text-zinc-700 dark:text-zinc-300">
            {item.weatherSummary.dominantCondition.label}
          </dd>
        </div>
        <div>
          <dt className="sr-only">Average temperature</dt>
          <dd className="font-mono">
            {item.weatherSummary.averageTemperatureC}°C
          </dd>
        </div>
        <div>
          <dt className="sr-only">Precipitation chance</dt>
          <dd className="font-mono">
            {item.weatherSummary.maxPrecipitationProbability}% rain
          </dd>
        </div>
        <div>
          <dt className="sr-only">Wind speed</dt>
          <dd className="font-mono">
            {item.weatherSummary.maxWindSpeedKmh} km/h wind
          </dd>
        </div>
      </dl>
    </li>
  );
}

const DEFAULT_VISIBLE_RECOMMENDATIONS = 5;

/**
 * Displays ranked showing time-slot recommendations for the currently selected city.
 */
export function ShowingRecommendations({
  selectedCityId,
  state,
  onRetry,
}: ShowingRecommendationsProps) {
  const [expandedCityId, setExpandedCityId] = useState<CityId | null>(null);
  const selectedCity = getCityById(selectedCityId);
  const isExpanded = expandedCityId === selectedCityId;

  const forecastForCity =
    state.status === "success" && state.data.cityId === selectedCityId
      ? state.data
      : null;

  const recommendations = useMemo(() => {
    if (!forecastForCity) {
      return [];
    }
    return generateShowingRecommendations(forecastForCity);
  }, [forecastForCity]);

  const hasMoreRecommendations =
    recommendations.length > DEFAULT_VISIBLE_RECOMMENDATIONS;
  const visibleRecommendations =
    isExpanded || !hasMoreRecommendations
      ? recommendations
      : recommendations.slice(0, DEFAULT_VISIBLE_RECOMMENDATIONS);

  return (
    <section
      aria-labelledby="recommendations-heading"
      className="w-full space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="recommendations-heading"
          className="text-sm font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
        >
          Showing Recommendations — {selectedCity.name}
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Toronto time (ET) • Best to worst
        </p>
      </div>

      {state.status === "loading" && (
        <div
          aria-busy="true"
          aria-label={`Loading showing recommendations for ${selectedCity.name}`}
          className="space-y-3"
        >
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-28 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 p-4 dark:border-zinc-800 dark:bg-zinc-900"
            />
          ))}
        </div>
      )}

      {state.status === "error" && (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          <p className="font-medium">
            Showing recommendations unavailable for {selectedCity.name}
          </p>
          <p className="text-xs opacity-90">{state.message}</p>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-10 rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-medium text-red-900 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-red-900/50 dark:text-red-100 dark:hover:bg-red-900"
          >
            Retry
          </button>
        </div>
      )}

      {forecastForCity && recommendations.length === 0 && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-6 text-center text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
          No upcoming showing time slots with complete forecast data are
          available for {selectedCity.name}.
        </div>
      )}

      {forecastForCity && recommendations.length > 0 && (
        <div className="space-y-4">
          <ol className="space-y-3">
            {visibleRecommendations.map((item) => (
              <RecommendationCard
                key={`${item.cityId}-${item.date}-${item.slotId}`}
                item={item}
              />
            ))}
          </ol>

          {hasMoreRecommendations && (
            <div className="flex justify-center">
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() =>
                  setExpandedCityId(isExpanded ? null : selectedCityId)
                }
                className="min-h-11 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 transition-colors hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-500 dark:hover:bg-zinc-800"
              >
                {isExpanded
                  ? "Show top 5 recommendations"
                  : `View all recommendations (${recommendations.length})`}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
