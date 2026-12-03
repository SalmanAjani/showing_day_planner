"use client";

import { CITIES, getCityById, type CityId } from "@/lib/cities";

interface CityPickerProps {
  readonly selectedCityId: CityId;
  readonly onSelectCity: (cityId: CityId) => void;
}

/**
 * Interactive city selector backed by the centralized GTA city configuration.
 */
export function CityPicker({ selectedCityId, onSelectCity }: CityPickerProps) {
  const selectedCity = getCityById(selectedCityId);

  return (
    <section aria-labelledby="city-picker-heading" className="w-full space-y-6">
      <div className="space-y-2">
        <h2
          id="city-picker-heading"
          className="text-sm font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
        >
          Select GTA City
        </h2>
        <div
          role="group"
          aria-label="Greater Toronto Area cities"
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
        >
          {CITIES.map((city) => {
            const isSelected = city.id === selectedCity.id;
            return (
              <button
                key={city.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectCity(city.id)}
                className={`min-h-11 rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100 ${
                  isSelected
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
                }`}
              >
                {city.name}
              </button>
            );
          })}
        </div>
      </div>

      <div
        aria-live="polite"
        className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900/60"
      >
        <p className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Selected City
        </p>
        <p className="mt-1 text-xl font-semibold text-zinc-900 dark:text-zinc-50">
          {selectedCity.name}
        </p>
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex gap-1.5">
            <dt className="font-medium text-zinc-700 dark:text-zinc-300">
              Coordinates:
            </dt>
            <dd className="font-mono">
              {selectedCity.latitude.toFixed(4)}, {selectedCity.longitude.toFixed(4)}
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="font-medium text-zinc-700 dark:text-zinc-300">
              Timezone:
            </dt>
            <dd className="font-mono">{selectedCity.timezone}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
