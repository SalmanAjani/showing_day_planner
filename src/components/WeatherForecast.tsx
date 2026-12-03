"use client";

import { useEffect, useRef, useState } from "react";
import { getCityById, type CityId } from "@/lib/cities";
import type {
  CityWeatherForecast,
  DailyForecastItem,
  WeatherIconName,
} from "@/lib/weather";

interface WeatherForecastProps {
  readonly selectedCityId: CityId;
}

type ForecastState =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | { readonly status: "success"; readonly data: CityWeatherForecast };

const DAY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  weekday: "short",
  timeZone: "America/Toronto",
});

const DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  timeZone: "America/Toronto",
});

function formatForecastDate(dateStr: string): { day: string; date: string } {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return { day: dateStr, date: "" };
  }
  const [year, month, day] = parts;
  // Use noon UTC so formatting in America/Toronto never shifts to the previous calendar day.
  const utcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return {
    day: DAY_FORMATTER.format(utcNoon),
    date: DATE_FORMATTER.format(utcNoon),
  };
}

function WeatherIcon({ icon }: { readonly icon: WeatherIconName }) {
  const baseClass = "h-6 w-6 shrink-0";

  switch (icon) {
    case "sun":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          aria-hidden="true"
          className={`${baseClass} text-amber-500`}
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
        </svg>
      );
    case "partly-cloudy":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          aria-hidden="true"
          className={`${baseClass} text-amber-500`}
        >
          <path d="M12 3v1.5M5.64 5.64l1.06 1.06M3 12h1.5m13.86-6.36-1.06 1.06" />
          <path d="M8.5 11.5a3.5 3.5 0 0 1 6.26-2.16" />
          <path
            d="M7 19h9a4 4 0 0 0 .5-7.97A5 5 0 0 0 6.6 12.2 3.5 3.5 0 0 0 7 19Z"
            className="text-zinc-500 dark:text-zinc-400"
          />
        </svg>
      );
    case "cloud":
    case "fog":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          aria-hidden="true"
          className={`${baseClass} text-zinc-500 dark:text-zinc-400`}
        >
          <path d="M7 18h10a4 4 0 0 0 .5-7.97A5 5 0 0 0 7.6 11.2 3.5 3.5 0 0 0 7 18Z" />
          {icon === "fog" && <path d="M5 21h14" />}
        </svg>
      );
    case "drizzle":
    case "rain":
    case "showers":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          aria-hidden="true"
          className={`${baseClass} text-sky-600 dark:text-sky-400`}
        >
          <path d="M7 15h10a4 4 0 0 0 .5-7.97A5 5 0 0 0 7.6 8.2 3.5 3.5 0 0 0 7 15Z" />
          <path d="M8.5 18.5 7.5 21m4.5-2.5-1 2.5m4.5-2.5-1 2.5" />
        </svg>
      );
    case "snow":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          aria-hidden="true"
          className={`${baseClass} text-sky-400 dark:text-sky-300`}
        >
          <path d="M7 15h10a4 4 0 0 0 .5-7.97A5 5 0 0 0 7.6 8.2 3.5 3.5 0 0 0 7 15Z" />
          <path d="M8.5 19h.01M12 20h.01M15.5 19h.01" strokeLinecap="round" strokeWidth={2.5} />
        </svg>
      );
    case "thunderstorm":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          aria-hidden="true"
          className={`${baseClass} text-amber-600 dark:text-amber-400`}
        >
          <path d="M7 15h10a4 4 0 0 0 .5-7.97A5 5 0 0 0 7.6 8.2 3.5 3.5 0 0 0 7 15Z" />
          <path d="m13 15-2 4h3l-2 3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

function DailyForecastCard({ item }: { readonly item: DailyForecastItem }) {
  const { day, date } = formatForecastDate(item.date);

  return (
    <article className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/70">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            {day}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{date}</p>
        </div>
        <WeatherIcon icon={item.condition.icon} />
      </div>

      <p className="mt-3 text-sm font-medium text-zinc-700 dark:text-zinc-200">
        {item.condition.label}
      </p>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          {Math.round(item.temperatureMax)}°C
        </span>
        <span className="text-sm text-zinc-500 dark:text-zinc-400">
          / {Math.round(item.temperatureMin)}°C
        </span>
      </div>

      <dl className="mt-4 space-y-1.5 border-t border-zinc-100 pt-3 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
        <div className="flex justify-between gap-2">
          <dt>Precip. chance</dt>
          <dd className="font-mono font-medium text-zinc-800 dark:text-zinc-200">
            {Math.round(item.precipitationProbabilityMax)}%
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>Expected precip.</dt>
          <dd className="font-mono font-medium text-zinc-800 dark:text-zinc-200">
            {item.precipitationSum.toFixed(1)} mm
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>Max wind</dt>
          <dd className="font-mono font-medium text-zinc-800 dark:text-zinc-200">
            {Math.round(item.windSpeedMax)} km/h
          </dd>
        </div>
      </dl>
    </article>
  );
}

/**
 * Fetches and renders the 7-day forecast for the selected GTA city.
 */
export function WeatherForecast({ selectedCityId }: WeatherForecastProps) {
  const [state, setState] = useState<ForecastState>({ status: "loading" });
  const [retryToken, setRetryToken] = useState(0);
  const activeRequestRef = useRef(0);

  const selectedCity = getCityById(selectedCityId);

  useEffect(() => {
    const requestId = activeRequestRef.current + 1;
    activeRequestRef.current = requestId;
    const controller = new AbortController();

    async function loadForecast() {
      setState({ status: "loading" });

      try {
        const response = await fetch(
          `/api/weather?city=${encodeURIComponent(selectedCityId)}`,
          {
            signal: controller.signal,
            cache: "no-store",
          }
        );

        const payload = (await response.json().catch(() => null)) as
          | CityWeatherForecast
          | { error?: string }
          | null;

        if (activeRequestRef.current !== requestId) {
          return;
        }

        if (!response.ok) {
          const errorMessage =
            payload && "error" in payload && typeof payload.error === "string"
              ? payload.error
              : `Unable to load forecast (HTTP ${response.status}).`;
          setState({ status: "error", message: errorMessage });
          return;
        }

        if (!payload || !("daily" in payload) || !Array.isArray(payload.daily)) {
          setState({
            status: "error",
            message: "Received unexpected forecast data from server.",
          });
          return;
        }

        setState({ status: "success", data: payload });
      } catch (error) {
        if (controller.signal.aborted || activeRequestRef.current !== requestId) {
          return;
        }
        const message =
          error instanceof Error
            ? error.message
            : "Network error while loading weather forecast.";
        setState({ status: "error", message });
      }
    }

    void loadForecast();

    return () => {
      controller.abort();
    };
  }, [selectedCityId, retryToken]);

  return (
    <section aria-labelledby="forecast-heading" className="w-full space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="forecast-heading"
          className="text-sm font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
        >
          7-Day Forecast — {selectedCity.name}
        </h2>
        {state.status === "success" && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {state.data.daily.length} days ({state.data.timezone})
          </p>
        )}
      </div>

      {state.status === "loading" && (
        <div
          aria-busy="true"
          aria-label={`Loading 7-day forecast for ${selectedCity.name}`}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 7 }).map((_, index) => (
            <div
              key={index}
              className="h-48 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 p-4 dark:border-zinc-800 dark:bg-zinc-900"
            />
          ))}
        </div>
      )}

      {state.status === "error" && (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          <p className="font-medium">Could not load weather forecast</p>
          <p className="text-xs opacity-90">{state.message}</p>
          <button
            type="button"
            onClick={() => setRetryToken((prev) => prev + 1)}
            className="min-h-10 rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-medium text-red-900 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-red-900/50 dark:text-red-100 dark:hover:bg-red-900"
          >
            Retry
          </button>
        </div>
      )}

      {state.status === "success" && state.data.daily.length === 0 && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-6 text-center text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
          No daily forecast data is currently available for {selectedCity.name}.
        </div>
      )}

      {state.status === "success" && state.data.daily.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {state.data.daily.map((item) => (
            <DailyForecastCard key={item.date} item={item} />
          ))}
        </div>
      )}
    </section>
  );
}
