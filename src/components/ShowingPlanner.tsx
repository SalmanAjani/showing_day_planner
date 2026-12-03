"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookShowingForm } from "@/components/BookShowingForm";
import { CityPicker } from "@/components/CityPicker";
import {
  ShowingRecommendations,
  type ForecastState,
} from "@/components/ShowingRecommendations";
import {
  UpcomingShowings,
  type ShowingsListState,
} from "@/components/UpcomingShowings";
import { WeatherForecast } from "@/components/WeatherForecast";
import { DEFAULT_CITY_ID, type CityId } from "@/lib/cities";
import type { ShowingRow } from "@/lib/supabase/server";
import type { CityWeatherForecast } from "@/lib/weather";

const STALE_TIME_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Toronto",
});

function formatFetchedTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return "earlier";
  }
  return `${STALE_TIME_FORMATTER.format(parsed)} ET`;
}

/**
 * Coordinates city selection, forecast fetching, and showing recommendations.
 */
export function ShowingPlanner() {
  const [selectedCityId, setSelectedCityId] = useState<CityId>(DEFAULT_CITY_ID);
  const [forecastState, setForecastState] = useState<ForecastState>({
    status: "loading",
  });
  const [retryToken, setRetryToken] = useState(0);
  const activeRequestRef = useRef(0);

  const [showingsState, setShowingsState] = useState<ShowingsListState>({
    status: "loading",
  });
  const [showingsRefreshToken, setShowingsRefreshToken] = useState(0);

  const handleRetry = useCallback(() => {
    setRetryToken((prev) => prev + 1);
  }, []);

  const refreshShowings = useCallback(() => {
    setShowingsRefreshToken((prev) => prev + 1);
  }, []);

  const handleRetryShowings = useCallback(() => {
    setShowingsState({ status: "loading" });
    setShowingsRefreshToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadShowings() {
      try {
        const response = await fetch("/api/showings", {
          signal: controller.signal,
          cache: "no-store",
        });
        const payload = (await response.json().catch(() => null)) as
          | { showings?: ShowingRow[]; error?: string }
          | null;

        if (controller.signal.aborted) return;

        if (!response.ok || !payload || !Array.isArray(payload.showings)) {
          setShowingsState({
            status: "error",
            message:
              payload?.error ??
              `Unable to load upcoming showings (HTTP ${response.status}).`,
          });
          return;
        }

        setShowingsState({ status: "success", showings: payload.showings });
      } catch (error) {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error
            ? error.message
            : "Network error while loading upcoming showings.";
        setShowingsState({ status: "error", message });
      }
    }

    void loadShowings();

    return () => {
      controller.abort();
    };
  }, [showingsRefreshToken]);

  useEffect(() => {
    const requestId = activeRequestRef.current + 1;
    activeRequestRef.current = requestId;
    const controller = new AbortController();

    async function loadForecast() {
      setForecastState({ status: "loading" });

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
          setForecastState({ status: "error", message: errorMessage });
          return;
        }

        if (
          !payload ||
          !("daily" in payload) ||
          !Array.isArray(payload.daily) ||
          !Array.isArray(payload.hourly)
        ) {
          setForecastState({
            status: "error",
            message: "Received unexpected forecast data from server.",
          });
          return;
        }

        setForecastState({ status: "success", data: payload });
      } catch (error) {
        if (
          controller.signal.aborted ||
          activeRequestRef.current !== requestId
        ) {
          return;
        }
        const message =
          error instanceof Error
            ? error.message
            : "Network error while loading weather forecast.";
        setForecastState({ status: "error", message });
      }
    }

    void loadForecast();

    return () => {
      controller.abort();
    };
  }, [selectedCityId, retryToken]);

  const isStaleFallback =
    forecastState.status === "success" &&
    forecastState.data.cityId === selectedCityId &&
    forecastState.data.cacheStatus === "stale";

  return (
    <div className="space-y-8">
      <CityPicker
        selectedCityId={selectedCityId}
        onSelectCity={setSelectedCityId}
      />
      {isStaleFallback && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <p>
            <span className="font-semibold">Showing cached forecast</span>{" "}
            (last updated {formatFetchedTime(forecastState.data.fetchedAt)}).
            Live weather updates are temporarily unavailable.
          </p>
          <button
            type="button"
            onClick={handleRetry}
            className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-medium text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-100 dark:hover:bg-amber-900"
          >
            Retry
          </button>
        </div>
      )}
      <ShowingRecommendations
        selectedCityId={selectedCityId}
        state={forecastState}
        onRetry={handleRetry}
      />
      <BookShowingForm
        selectedCityId={selectedCityId}
        onBookingCreated={refreshShowings}
      />
      <UpcomingShowings
        state={showingsState}
        onRetry={handleRetryShowings}
      />
      <WeatherForecast
        selectedCityId={selectedCityId}
        state={forecastState}
        onRetry={handleRetry}
      />
    </div>
  );
}
