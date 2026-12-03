"use client";

import { useState } from "react";
import { CityPicker } from "@/components/CityPicker";
import { WeatherForecast } from "@/components/WeatherForecast";
import { DEFAULT_CITY_ID, type CityId } from "@/lib/cities";

/**
 * Coordinates city selection and the 7-day weather forecast view.
 */
export function ShowingPlanner() {
  const [selectedCityId, setSelectedCityId] = useState<CityId>(DEFAULT_CITY_ID);

  return (
    <div className="space-y-8">
      <CityPicker
        selectedCityId={selectedCityId}
        onSelectCity={setSelectedCityId}
      />
      <WeatherForecast selectedCityId={selectedCityId} />
    </div>
  );
}
