export type CityId =
  | "brampton"
  | "mississauga"
  | "toronto"
  | "vaughan"
  | "oakville"
  | "milton";

export interface CityConfig {
  readonly id: CityId;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly timezone: "America/Toronto";
}

export const CITIES: readonly CityConfig[] = [
  {
    id: "brampton",
    name: "Brampton",
    latitude: 43.7315,
    longitude: -79.7624,
    timezone: "America/Toronto",
  },
  {
    id: "mississauga",
    name: "Mississauga",
    latitude: 43.589,
    longitude: -79.6441,
    timezone: "America/Toronto",
  },
  {
    id: "toronto",
    name: "Toronto",
    latitude: 43.6532,
    longitude: -79.3832,
    timezone: "America/Toronto",
  },
  {
    id: "vaughan",
    name: "Vaughan",
    latitude: 43.8361,
    longitude: -79.4983,
    timezone: "America/Toronto",
  },
  {
    id: "oakville",
    name: "Oakville",
    latitude: 43.4675,
    longitude: -79.6877,
    timezone: "America/Toronto",
  },
  {
    id: "milton",
    name: "Milton",
    latitude: 43.5183,
    longitude: -79.8774,
    timezone: "America/Toronto",
  },
] as const;

export const DEFAULT_CITY_ID: CityId = "toronto";

/**
 * Returns the city configuration matching the given ID, or undefined if not found.
 */
export function findCityById(id: string): CityConfig | undefined {
  return CITIES.find((city) => city.id === id);
}

/**
 * Returns the city configuration matching the given ID, falling back to the default city.
 */
export function getCityById(id: CityId): CityConfig {
  return findCityById(id) ?? CITIES[0];
}
