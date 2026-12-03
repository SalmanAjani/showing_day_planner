"use client";

import { getCityById, type CityId } from "@/lib/cities";
import type { ForecastState } from "@/components/ShowingRecommendations";
import type { CacheOperationOutcome } from "@/lib/weather";

interface WeatherCacheDetailsProps {
  readonly selectedCityId: CityId;
  readonly state: ForecastState;
}

interface OutcomeDisplay {
  readonly label: string;
  readonly explanation: string;
  readonly badgeClass: string;
}

const OUTCOME_DISPLAY: Record<CacheOperationOutcome, OutcomeDisplay> = {
  cache_hit: {
    label: "Cache hit",
    explanation:
      "Forecast returned from Supabase weather_cache without calling Open-Meteo.",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200",
  },
  cache_miss: {
    label: "Cache miss",
    explanation:
      "No cached entry existed, so Open-Meteo was called and saved to Supabase.",
    badgeClass:
      "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200",
  },
  cache_expired: {
    label: "Cache expired",
    explanation:
      "An expired cached entry was refreshed from Open-Meteo and updated in Supabase.",
    badgeClass:
      "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200",
  },
  stale_fallback: {
    label: "Stale fallback",
    explanation:
      "Open-Meteo failed, so an older cached forecast from Supabase was returned.",
    badgeClass:
      "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200",
  },
  fresh_not_cached: {
    label: "Fresh but not cached",
    explanation:
      "Open-Meteo succeeded, but saving the forecast to Supabase failed.",
    badgeClass:
      "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200",
  },
};

const TIMESTAMP_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "America/Toronto",
});

function formatTimestamp(iso: string | null): string {
  if (!iso) return "Not cached";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return `${TIMESTAMP_FORMATTER.format(parsed)} ET`;
}

/**
 * Diagnostics panel showing the server-side Supabase weather cache operation.
 * Only rendered when NEXT_PUBLIC_SHOW_CACHE_DIAGNOSTICS === "true".
 */
export function WeatherCacheDetails({
  selectedCityId,
  state,
}: WeatherCacheDetailsProps) {
  const selectedCity = getCityById(selectedCityId);
  const forecastForCity =
    state.status === "success" && state.data.cityId === selectedCityId
      ? state.data
      : null;
  const details = forecastForCity?.cacheDetails ?? null;
  const display = details ? OUTCOME_DISPLAY[details.outcome] : null;

  return (
    <section
      aria-labelledby="cache-details-heading"
      className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/80 p-4 dark:border-zinc-700 dark:bg-zinc-900/50"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="cache-details-heading"
          className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300"
        >
          Weather Cache Details — {selectedCity.name}
        </h2>
        {display && (
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${display.badgeClass}`}
          >
            {display.label}
          </span>
        )}
      </div>

      {state.status === "loading" && (
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          Checking Supabase weather_cache for {selectedCity.name}...
        </p>
      )}

      {state.status === "error" && (
        <p className="mt-2 text-xs text-red-700 dark:text-red-300">
          No usable cached or live forecast was available for{" "}
          {selectedCity.name}.
        </p>
      )}

      {forecastForCity && details && display && (
        <div className="mt-2.5 space-y-2.5">
          <p className="text-xs text-zinc-700 dark:text-zinc-300">
            {display.explanation}
          </p>
          <dl className="grid grid-cols-1 gap-2 border-t border-zinc-200 pt-2.5 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400 sm:grid-cols-3">
            <div>
              <dt className="font-medium text-zinc-700 dark:text-zinc-300">
                Fetched at
              </dt>
              <dd className="font-mono">{formatTimestamp(details.fetchedAt)}</dd>
            </div>
            <div>
              <dt className="font-medium text-zinc-700 dark:text-zinc-300">
                Cache expires at
              </dt>
              <dd className="font-mono">{formatTimestamp(details.expiresAt)}</dd>
            </div>
            <div>
              <dt className="font-medium text-zinc-700 dark:text-zinc-300">
                Supabase write
              </dt>
              <dd className="font-mono">
                {details.cacheWriteSucceeded === true
                  ? "Succeeded"
                  : details.cacheWriteSucceeded === false
                    ? "Failed"
                    : "Not required"}
              </dd>
            </div>
          </dl>
        </div>
      )}

      {forecastForCity && !details && (
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          Cache diagnostics metadata was not included in the server response.
        </p>
      )}
    </section>
  );
}
