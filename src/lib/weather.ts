import type { CityConfig, CityId } from "@/lib/cities";

const OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast";

export type WeatherIconName =
  | "sun"
  | "partly-cloudy"
  | "cloud"
  | "fog"
  | "drizzle"
  | "rain"
  | "snow"
  | "showers"
  | "thunderstorm";

export interface WeatherCondition {
  readonly label: string;
  readonly icon: WeatherIconName;
}

export interface DailyForecastItem {
  readonly date: string;
  readonly weatherCode: number;
  readonly condition: WeatherCondition;
  readonly temperatureMax: number;
  readonly temperatureMin: number;
  readonly precipitationProbabilityMax: number;
  readonly precipitationSum: number;
  readonly windSpeedMax: number;
}

export interface HourlyForecastItem {
  readonly time: string;
  readonly temperature: number;
  readonly precipitationProbability: number;
  readonly precipitation: number;
  readonly weatherCode: number;
  readonly windSpeed: number;
}

export type CacheStatus = "fresh" | "cached" | "stale";

export type CacheOperationOutcome =
  | "cache_hit"
  | "cache_miss"
  | "cache_expired"
  | "stale_fallback"
  | "fresh_not_cached";

export interface WeatherCacheDiagnostics {
  readonly outcome: CacheOperationOutcome;
  readonly fetchedAt: string;
  readonly expiresAt: string | null;
  readonly cacheWriteSucceeded: boolean | null;
}

export interface CityWeatherForecast {
  readonly cityId: CityId;
  readonly cityName: string;
  readonly timezone: "America/Toronto";
  readonly daily: readonly DailyForecastItem[];
  readonly hourly: readonly HourlyForecastItem[];
  readonly fetchedAt: string;
  readonly cacheStatus?: CacheStatus;
  readonly cacheDetails?: WeatherCacheDiagnostics;
}

interface OpenMeteoDailyRaw {
  time: unknown;
  weather_code: unknown;
  temperature_2m_max: unknown;
  temperature_2m_min: unknown;
  precipitation_probability_max: unknown;
  precipitation_sum: unknown;
  wind_speed_10m_max: unknown;
}

interface OpenMeteoHourlyRaw {
  time: unknown;
  temperature_2m: unknown;
  precipitation_probability: unknown;
  precipitation: unknown;
  weather_code: unknown;
  wind_speed_10m: unknown;
}

interface OpenMeteoResponseRaw {
  daily?: Partial<OpenMeteoDailyRaw>;
  hourly?: Partial<OpenMeteoHourlyRaw>;
  reason?: unknown;
}

const WMO_WEATHER_CODES: Record<number, WeatherCondition> = {
  0: { label: "Clear sky", icon: "sun" },
  1: { label: "Mainly clear", icon: "partly-cloudy" },
  2: { label: "Partly cloudy", icon: "partly-cloudy" },
  3: { label: "Overcast", icon: "cloud" },
  45: { label: "Fog", icon: "fog" },
  48: { label: "Depositing rime fog", icon: "fog" },
  51: { label: "Light drizzle", icon: "drizzle" },
  53: { label: "Moderate drizzle", icon: "drizzle" },
  55: { label: "Dense drizzle", icon: "drizzle" },
  56: { label: "Light freezing drizzle", icon: "drizzle" },
  57: { label: "Dense freezing drizzle", icon: "drizzle" },
  61: { label: "Slight rain", icon: "rain" },
  63: { label: "Moderate rain", icon: "rain" },
  65: { label: "Heavy rain", icon: "rain" },
  66: { label: "Light freezing rain", icon: "rain" },
  67: { label: "Heavy freezing rain", icon: "rain" },
  71: { label: "Slight snow", icon: "snow" },
  73: { label: "Moderate snow", icon: "snow" },
  75: { label: "Heavy snow", icon: "snow" },
  77: { label: "Snow grains", icon: "snow" },
  80: { label: "Slight rain showers", icon: "showers" },
  81: { label: "Moderate rain showers", icon: "showers" },
  82: { label: "Violent rain showers", icon: "showers" },
  85: { label: "Slight snow showers", icon: "snow" },
  86: { label: "Heavy snow showers", icon: "snow" },
  95: { label: "Thunderstorm", icon: "thunderstorm" },
  96: { label: "Thunderstorm with slight hail", icon: "thunderstorm" },
  99: { label: "Thunderstorm with heavy hail", icon: "thunderstorm" },
};

/**
 * Maps an Open-Meteo WMO weather code into a human-readable description and icon key.
 */
export function getWeatherCondition(code: number): WeatherCondition {
  return WMO_WEATHER_CODES[code] ?? { label: "Mixed conditions", icon: "cloud" };
}

/**
 * Validates that a cached JSONB payload matches the expected CityWeatherForecast shape.
 */
export function isValidCachedForecast(
  value: unknown,
  expectedCityId: CityId
): value is CityWeatherForecast {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<CityWeatherForecast>;
  return (
    candidate.cityId === expectedCityId &&
    typeof candidate.cityName === "string" &&
    candidate.timezone === "America/Toronto" &&
    typeof candidate.fetchedAt === "string" &&
    Array.isArray(candidate.daily) &&
    candidate.daily.length > 0 &&
    Array.isArray(candidate.hourly) &&
    candidate.hourly.length > 0
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isNumberArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === "number" && Number.isFinite(item))
  );
}

function parseDailyForecast(raw: Partial<OpenMeteoDailyRaw> | undefined): DailyForecastItem[] {
  if (
    !raw ||
    !isStringArray(raw.time) ||
    !isNumberArray(raw.weather_code) ||
    !isNumberArray(raw.temperature_2m_max) ||
    !isNumberArray(raw.temperature_2m_min) ||
    !isNumberArray(raw.precipitation_probability_max) ||
    !isNumberArray(raw.precipitation_sum) ||
    !isNumberArray(raw.wind_speed_10m_max)
  ) {
    throw new Error("Weather response is missing expected daily forecast fields.");
  }

  const {
    time,
    weather_code: weatherCodes,
    temperature_2m_max: tempMax,
    temperature_2m_min: tempMin,
    precipitation_probability_max: precipProbMax,
    precipitation_sum: precipSum,
    wind_speed_10m_max: windMax,
  } = raw;

  const length = time.length;
  if (
    length === 0 ||
    weatherCodes.length !== length ||
    tempMax.length !== length ||
    tempMin.length !== length ||
    precipProbMax.length !== length ||
    precipSum.length !== length ||
    windMax.length !== length
  ) {
    throw new Error("Weather response daily forecast arrays have inconsistent lengths.");
  }

  return time.map((date, index) => {
    const weatherCode = weatherCodes[index];
    return {
      date,
      weatherCode,
      condition: getWeatherCondition(weatherCode),
      temperatureMax: tempMax[index],
      temperatureMin: tempMin[index],
      precipitationProbabilityMax: precipProbMax[index],
      precipitationSum: precipSum[index],
      windSpeedMax: windMax[index],
    };
  });
}

function parseHourlyForecast(raw: Partial<OpenMeteoHourlyRaw> | undefined): HourlyForecastItem[] {
  if (
    !raw ||
    !isStringArray(raw.time) ||
    !isNumberArray(raw.temperature_2m) ||
    !isNumberArray(raw.precipitation_probability) ||
    !isNumberArray(raw.precipitation) ||
    !isNumberArray(raw.weather_code) ||
    !isNumberArray(raw.wind_speed_10m)
  ) {
    throw new Error("Weather response is missing expected hourly forecast fields.");
  }

  const {
    time,
    temperature_2m: temperatures,
    precipitation_probability: precipProbs,
    precipitation: precipAmounts,
    weather_code: weatherCodes,
    wind_speed_10m: windSpeeds,
  } = raw;

  const length = time.length;
  if (
    length === 0 ||
    temperatures.length !== length ||
    precipProbs.length !== length ||
    precipAmounts.length !== length ||
    weatherCodes.length !== length ||
    windSpeeds.length !== length
  ) {
    throw new Error("Weather response hourly forecast arrays have inconsistent lengths.");
  }

  return time.map((entryTime, index) => ({
    time: entryTime,
    temperature: temperatures[index],
    precipitationProbability: precipProbs[index],
    precipitation: precipAmounts[index],
    weatherCode: weatherCodes[index],
    windSpeed: windSpeeds[index],
  }));
}

/**
 * Fetches a 7-day daily and hourly forecast from Open-Meteo for the given GTA city.
 */
export async function fetchCityForecast(city: CityConfig): Promise<CityWeatherForecast> {
  const params = new URLSearchParams({
    latitude: city.latitude.toString(),
    longitude: city.longitude.toString(),
    daily: [
      "weather_code",
      "temperature_2m_max",
      "temperature_2m_min",
      "precipitation_probability_max",
      "precipitation_sum",
      "wind_speed_10m_max",
    ].join(","),
    hourly: [
      "temperature_2m",
      "precipitation_probability",
      "precipitation",
      "weather_code",
      "wind_speed_10m",
    ].join(","),
    temperature_unit: "celsius",
    wind_speed_unit: "kmh",
    timezone: city.timezone,
    forecast_days: "7",
  });

  let response: Response;
  try {
    response = await fetch(`${OPEN_METEO_ENDPOINT}?${params.toString()}`, {
      cache: "no-store",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Network error while contacting Open-Meteo.";
    throw new Error(`Unable to reach weather service: ${message}`);
  }

  if (!response.ok) {
    throw new Error(`Weather service returned HTTP ${response.status}.`);
  }

  let payload: OpenMeteoResponseRaw;
  try {
    payload = (await response.json()) as OpenMeteoResponseRaw;
  } catch {
    throw new Error("Weather service returned invalid JSON.");
  }

  if (typeof payload.reason === "string" && payload.reason.length > 0) {
    throw new Error(`Weather service error: ${payload.reason}`);
  }

  const daily = parseDailyForecast(payload.daily);
  const hourly = parseHourlyForecast(payload.hourly);

  return {
    cityId: city.id,
    cityName: city.name,
    timezone: city.timezone,
    daily,
    hourly,
    fetchedAt: new Date().toISOString(),
  };
}
