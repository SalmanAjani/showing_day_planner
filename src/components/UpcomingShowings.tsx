"use client";

import { getCityById } from "@/lib/cities";
import { SHOWING_TIME_SLOTS } from "@/lib/recommendations";
import type { ShowingRow } from "@/lib/supabase/server";

export type ShowingsListState =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | { readonly status: "success"; readonly showings: readonly ShowingRow[] };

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
              className="h-24 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 p-4 dark:border-zinc-800 dark:bg-zinc-900"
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
            return (
              <li
                key={showing.id}
                className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/70"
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

                <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-zinc-100 pt-2.5 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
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
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
