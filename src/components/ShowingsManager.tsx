"use client";

import { useCallback, useEffect, useState } from "react";
import { BookShowingForm } from "@/components/BookShowingForm";
import {
  UpcomingShowings,
  type ShowingsListState,
} from "@/components/UpcomingShowings";
import { DEFAULT_CITY_ID } from "@/lib/cities";
import type { ShowingWithForecastStatus } from "@/lib/showing-deterioration";

/**
 * Coordinates booking creation and upcoming saved showings on `/showings`.
 */
export function ShowingsManager() {
  const [showingsState, setShowingsState] = useState<ShowingsListState>({
    status: "loading",
  });
  const [refreshToken, setRefreshToken] = useState(0);

  const refreshShowings = useCallback(() => {
    setRefreshToken((prev) => prev + 1);
  }, []);

  const handleRetryShowings = useCallback(() => {
    setShowingsState({ status: "loading" });
    setRefreshToken((prev) => prev + 1);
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
          | { showings?: ShowingWithForecastStatus[]; error?: string }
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
  }, [refreshToken]);

  return (
    <div className="space-y-8">
      <BookShowingForm
        selectedCityId={DEFAULT_CITY_ID}
        onBookingCreated={refreshShowings}
      />
      <UpcomingShowings
        state={showingsState}
        onRetry={handleRetryShowings}
      />
    </div>
  );
}
