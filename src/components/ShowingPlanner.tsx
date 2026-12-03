"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CityPicker } from "@/components/CityPicker";
import {
  ShowingRecommendations,
  type ForecastState,
} from "@/components/ShowingRecommendations";
import { WeatherForecast } from "@/components/WeatherForecast";
import { DEFAULT_CITY_ID, type CityId } from "@/lib/cities";
import type { CityWeatherForecast } from "@/lib/weather";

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

  const handleRetry = useCallback(() => {
    setRetryToken((prev) => prev + 1);
  }, []);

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

  return (
    <div className="space-y-8">
      <CityPicker
        selectedCityId={selectedCityId}
        onSelectCity={setSelectedCityId}
      />
      <ShowingRecommendations
        selectedCityId={selectedCityId}
        state={forecastState}
        onRetry={handleRetry}
      />
      <WeatherForecast
        selectedCityId={selectedCityId}
        state={forecastState}
        onRetry={handleRetry}
      />
    </div>
  );
}
