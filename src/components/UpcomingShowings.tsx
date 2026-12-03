"use client";

import { getCityById } from "@/lib/cities";
import { SHOWING_TIME_SLOTS } from "@/lib/recommendations";
import type {
  ForecastComparisonStatus,
  ShowingWithForecastStatus,
} from "@/lib/showing-deterioration";

export type ShowingsListState =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | {
      readonly status: "success";
      readonly showings: readonly ShowingWithForecastStatus[];
    };

interface UpcomingShowingsProps {
  readonly state: ShowingsListState;
  readonly onRetry: () => void;
}

const DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "America/Toronto",
});

function formatShowingDate(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateStr;
  }
  const [year, month, day] = parts;
  // Use noon UTC so formatting in America/Toronto never shifts to the previous calendar day.
  const utcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return DATE_FORMATTER.format(utcNoon);
}

function getSlotLabel(slotId: string): string {
  return (
    SHOWING_TIME_SLOTS.find((slot) => slot.id === slotId)?.label ?? slotId
  );
}

interface StatusBadgeStyle {
  readonly label: string;
  readonly prefix: string;
  readonly badgeClass: string;
  readonly cardBorderClass: string;
}

function getStatusBadge(status: ForecastComparisonStatus): StatusBadgeStyle {
  switch (status) {
    case "worsened":
      return {
        label: "Weather worsened",
        prefix: "!",
        badgeClass:
          "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200",
        cardBorderClass:
          "border-rose-300 dark:border-rose-800/80",
      };
    case "unchanged_or_improved":
      return {
        label: "Conditions unchanged or improved",
        prefix: "✓",
        badgeClass:
          "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200",
        cardBorderClass: "border-zinc-200 dark:border-zinc-800",
      };
    case "baseline_unavailable":
      return {
        label: "Baseline unavailable",
        prefix: "–",
        badgeClass:
          "border-zinc-300 bg-zinc-100 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200",
        cardBorderClass: "border-zinc-200 dark:border-zinc-800",
      };
    case "forecast_unavailable":
      return {
        label: "Forecast unavailable",
        prefix: "?",
        badgeClass:
          "border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
        cardBorderClass: "border-zinc-200 dark:border-zinc-800",
      };
  }
}

export function UpcomingShowings({ state, onRetry }: UpcomingShowingsProps) {
  return (
    <section
      aria-labelledby="upcoming-showings-heading"
      className="w-full space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="upcoming-showings-heading"
          className="text-sm font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
        >
          Upcoming Showings
        </h2>
        {state.status === "success" && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {state.showings.length}{" "}
            {state.showings.length === 1 ? "showing" : "showings"}
          </p>
        )}
      </div>

      {state.status === "loading" && (
        <div
          aria-busy="true"
          aria-label="Loading upcoming showings"
          className="space-y-3"
        >
          {Array.from({ length: 2 }).map((_, index) => (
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
          <p className="font-medium">Could not load upcoming showings</p>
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

      {state.status === "success" && state.showings.length === 0 && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-6 text-center text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
          No upcoming showings scheduled yet. Use the form above to book your
          first showing.
        </div>
      )}

      {state.status === "success" && state.showings.length > 0 && (
        <ul className="space-y-3">
          {state.showings.map((showing) => {
            const city = getCityById(showing.city_id);
            const comparison = showing.forecastComparison;
            const badge = getStatusBadge(comparison.status);

            return (
              <li
                key={showing.id}
                className={`rounded-xl border bg-white p-4 dark:bg-zinc-900/70 ${badge.cardBorderClass}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                      {showing.property_address}
                    </p>
                    <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      {city.name}
                    </p>
                  </div>
                  <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    Agent: {showing.agent_name}
                  </span>
                </div>

                <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
                  <div className="flex gap-1.5">
                    <dt className="font-medium text-zinc-700 dark:text-zinc-300">
                      Date:
                    </dt>
                    <dd>{formatShowingDate(showing.showing_date)}</dd>
                  </div>
                  <div className="flex gap-1.5">
                    <dt className="font-medium text-zinc-700 dark:text-zinc-300">
                      Time:
                    </dt>
                    <dd>{getSlotLabel(showing.time_slot)}</dd>
                  </div>
                </dl>

                <div className="mt-3 space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.badgeClass}`}
                    >
                      <span
                        aria-hidden="true"
                        className="font-mono font-bold"
                      >
                        {badge.prefix}
                      </span>
                      {badge.label}
                    </span>

                    {comparison.currentScore !== null &&
                      comparison.currentScore < 65 && (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            comparison.currentScore < 45
                              ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
                              : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                          }`}
                        >
                          <span aria-hidden="true" className="font-bold">
                            ⚠
                          </span>
                          {comparison.currentScore < 45
                            ? "Poor weather conditions"
                            : "Low suitability conditions"}
                        </span>
                      )}

                    {comparison.isStaleForecast && (
                      <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                        Freshness uncertain (cached fallback)
                      </span>
                    )}
                  </div>

                  {comparison.reasons.length > 0 && (
                    <ul className="space-y-1 text-xs text-rose-800 dark:text-rose-200">
                      {comparison.reasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  )}

                  {comparison.currentWeather && (
                    <div className="space-y-1.5">
                      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
                        <div>
                          <dt className="sr-only">Current condition</dt>
                          <dd className="font-medium text-zinc-700 dark:text-zinc-300">
                            {comparison.currentWeather.dominantCondition.label}
                          </dd>
                        </div>
                        {comparison.currentScore !== null && (
                          <div>
                            <dt className="sr-only">Current score</dt>
                            <dd className="font-mono">
                              Score: {comparison.currentScore}/100
                              {comparison.baselineScore !== null &&
                                ` (booked at ${comparison.baselineScore}/100)`}
                            </dd>
                          </div>
                        )}
                        <div>
                          <dt className="sr-only">Temperature</dt>
                          <dd className="font-mono">
                            {comparison.currentWeather.averageTemperatureC}°C
                          </dd>
                        </div>
                        <div>
                          <dt className="sr-only">Precipitation probability</dt>
                          <dd className="font-mono">
                            {
                              comparison.currentWeather
                                .maxPrecipitationProbability
                            }
                            % rain
                          </dd>
                        </div>
                        <div>
                          <dt className="sr-only">Wind speed</dt>
                          <dd className="font-mono">
                            {comparison.currentWeather.maxWindSpeedKmh} km/h
                            wind
                          </dd>
                        </div>
                      </dl>
                      {comparison.currentScore !== null &&
                        comparison.currentScore < 65 &&
                        comparison.currentExplanation && (
                          <p className="text-xs text-amber-900 dark:text-amber-200">
                            {comparison.currentExplanation}
                          </p>
                        )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
