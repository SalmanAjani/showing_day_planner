import { getWeatherCondition, type HourlyForecastItem } from "@/lib/weather";
import type { ShowingTimeSlot, SlotWeatherSummary } from "./types";

export const TORONTO_TIMEZONE = "America/Toronto" as const;

export const SHOWING_TIME_SLOTS: readonly ShowingTimeSlot[] = [
  { id: "slot-10-12", label: "10:00 AM–12:00 PM", startHour: 10, endHour: 12 },
  { id: "slot-12-14", label: "12:00 PM–2:00 PM", startHour: 12, endHour: 14 },
  { id: "slot-14-16", label: "2:00 PM–4:00 PM", startHour: 14, endHour: 16 },
  { id: "slot-16-18", label: "4:00 PM–6:00 PM", startHour: 16, endHour: 18 },
] as const;

/**
 * Product-defined scoring thresholds and penalties (not meteorological safety standards).
 * Scores start at 100, subtract applicable penalties, and clamp to [0, 100].
 */
export const SCORING_THRESHOLDS = {
  baseScore: 100,
  precipitationProbability: [
    { minPercent: 80, penalty: 30 },
    { minPercent: 60, penalty: 22 },
    { minPercent: 40, penalty: 14 },
    { minPercent: 20, penalty: 6 },
  ],
  precipitationAmountMm: [
    { minMm: 10, penalty: 30 },
    { minMm: 4, penalty: 20 },
    { minMm: 1, penalty: 12 },
    { minMm: 0.1, penalty: 5 },
  ],
  windSpeedKmh: [
    { minKmh: 50, penalty: 25 },
    { minKmh: 35, penalty: 16 },
    { minKmh: 25, penalty: 8 },
  ],
  temperatureComfort: {
    idealMinC: 10,
    idealMaxC: 24,
    mildPenalty: 6, // 4..10°C or 24..28°C
    coolOrWarmMinC: 4,
    coolOrWarmMaxC: 28,
    moderatePenalty: 14, // -5..4°C or 28..32°C
    coldOrHotMinC: -5,
    coldOrHotMaxC: 32,
    strongPenalty: 24, // -15..-5°C or 32..36°C
    extremeMinC: -15,
    extremeMaxC: 36,
    extremePenalty: 35, // < -15°C or > 36°C
  },
  severeWeatherPenalty: {
    thunderstorm: 50, // WMO 95, 96, 99
    freezingPrecipitation: 40, // WMO 56, 57, 66, 67
    heavySnow: 35, // WMO 75, 86
    heavyRain: 25, // WMO 65, 82
    snow: 20, // WMO 71, 73, 77, 85
    fog: 10, // WMO 45, 48
  },
} as const;

const THUNDERSTORM_CODES = new Set([95, 96, 99]);
const FREEZING_PRECIP_CODES = new Set([56, 57, 66, 67]);
const HEAVY_SNOW_CODES = new Set([75, 86]);
const HEAVY_RAIN_CODES = new Set([65, 82]);
const SNOW_CODES = new Set([71, 73, 77, 85]);
const FOG_CODES = new Set([45, 48]);

function getPrecipitationProbabilityPenalty(maxProb: number): number {
  for (const tier of SCORING_THRESHOLDS.precipitationProbability) {
    if (maxProb >= tier.minPercent) {
      return tier.penalty;
    }
  }
  return 0;
}

function getPrecipitationAmountPenalty(totalMm: number): number {
  for (const tier of SCORING_THRESHOLDS.precipitationAmountMm) {
    if (totalMm >= tier.minMm) {
      return tier.penalty;
    }
  }
  return 0;
}

function getWindPenalty(maxWindKmh: number): number {
  for (const tier of SCORING_THRESHOLDS.windSpeedKmh) {
    if (maxWindKmh >= tier.minKmh) {
      return tier.penalty;
    }
  }
  return 0;
}

function getTemperaturePenalty(avgTempC: number): number {
  const t = SCORING_THRESHOLDS.temperatureComfort;
  if (avgTempC >= t.idealMinC && avgTempC <= t.idealMaxC) {
    return 0;
  }
  if (avgTempC >= t.coolOrWarmMinC && avgTempC <= t.coolOrWarmMaxC) {
    return t.mildPenalty;
  }
  if (avgTempC >= t.coldOrHotMinC && avgTempC <= t.coldOrHotMaxC) {
    return t.moderatePenalty;
  }
  if (avgTempC >= t.extremeMinC && avgTempC <= t.extremeMaxC) {
    return t.strongPenalty;
  }
  return t.extremePenalty;
}

function getSevereWeatherPenaltyForCode(code: number): number {
  const p = SCORING_THRESHOLDS.severeWeatherPenalty;
  if (THUNDERSTORM_CODES.has(code)) return p.thunderstorm;
  if (FREEZING_PRECIP_CODES.has(code)) return p.freezingPrecipitation;
  if (HEAVY_SNOW_CODES.has(code)) return p.heavySnow;
  if (HEAVY_RAIN_CODES.has(code)) return p.heavyRain;
  if (SNOW_CODES.has(code)) return p.snow;
  if (FOG_CODES.has(code)) return p.fog;
  return 0;
}

function selectDominantWeatherCode(records: readonly HourlyForecastItem[]): number {
  // Prefer the most severe weather code in the slot, falling back to the highest WMO code.
  return records.reduce((bestCode, current) => {
    const bestPenalty = getSevereWeatherPenaltyForCode(bestCode);
    const currentPenalty = getSevereWeatherPenaltyForCode(current.weatherCode);
    if (currentPenalty !== bestPenalty) {
      return currentPenalty > bestPenalty ? current.weatherCode : bestCode;
    }
    return current.weatherCode > bestCode ? current.weatherCode : bestCode;
  }, records[0].weatherCode);
}

function describeTemperature(avgTempC: number): string {
  if (avgTempC < -5) return "very cold conditions";
  if (avgTempC < 4) return "cold temperature";
  if (avgTempC < 10) return "cool temperature";
  if (avgTempC <= 24) return "comfortable temperature";
  if (avgTempC <= 28) return "warm temperature";
  return "hot conditions";
}

function describeWind(maxWindKmh: number): string {
  if (maxWindKmh >= 50) return "very strong wind";
  if (maxWindKmh >= 35) return "strong wind";
  if (maxWindKmh >= 25) return "moderate wind";
  return "light wind";
}

function formatClauseList(clauses: readonly string[]): string {
  if (clauses.length === 0) return "Mixed conditions.";
  const capitalized =
    clauses[0].charAt(0).toUpperCase() + clauses[0].slice(1);
  if (clauses.length === 1) return `${capitalized}.`;
  if (clauses.length === 2) return `${capitalized} and ${clauses[1]}.`;
  const rest = clauses.slice(1, -1).join(", ");
  return `${capitalized}, ${rest}, and ${clauses[clauses.length - 1]}.`;
}

export function buildSlotExplanation(
  summary: SlotWeatherSummary,
  dominantCode: number
): string {
  if (THUNDERSTORM_CODES.has(dominantCode)) {
    const extras: string[] = ["thunderstorms expected during this slot"];
    if (summary.maxWindSpeedKmh >= 35) {
      extras.push(describeWind(summary.maxWindSpeedKmh));
    }
    return formatClauseList(extras);
  }

  if (FREEZING_PRECIP_CODES.has(dominantCode)) {
    return formatClauseList([
      "freezing precipitation expected",
      describeTemperature(summary.averageTemperatureC),
    ]);
  }

  if (HEAVY_SNOW_CODES.has(dominantCode) || SNOW_CODES.has(dominantCode)) {
    return formatClauseList([
      HEAVY_SNOW_CODES.has(dominantCode)
        ? "heavy snow expected"
        : "snow expected",
      describeTemperature(summary.averageTemperatureC),
      describeWind(summary.maxWindSpeedKmh),
    ]);
  }

  const clauses: string[] = [];

  if (
    summary.maxPrecipitationProbability >= 60 ||
    summary.totalPrecipitationMm >= 4
  ) {
    clauses.push("high chance of rain");
  } else if (
    summary.maxPrecipitationProbability >= 25 ||
    summary.totalPrecipitationMm >= 0.5
  ) {
    clauses.push("chance of rain");
  } else {
    clauses.push("dry");
  }

  clauses.push(describeTemperature(summary.averageTemperatureC));
  clauses.push(describeWind(summary.maxWindSpeedKmh));

  return formatClauseList(clauses);
}

export interface ScoredSlotResult {
  readonly score: number;
  readonly summary: SlotWeatherSummary;
  readonly explanation: string;
}

/**
 * Computes a 0-100 suitability score, summary metrics, and plain-English explanation
 * for a complete set of hourly records belonging to one 2-hour showing slot.
 */
export function scoreSlotWeather(
  records: readonly HourlyForecastItem[]
): ScoredSlotResult {
  const avgTempC =
    records.reduce((sum, r) => sum + r.temperature, 0) / records.length;
  const maxPrecipProb = Math.max(
    ...records.map((r) => r.precipitationProbability)
  );
  const totalPrecipMm = records.reduce((sum, r) => sum + r.precipitation, 0);
  const maxWindKmh = Math.max(...records.map((r) => r.windSpeed));
  const dominantCode = selectDominantWeatherCode(records);

  const severePenalty = Math.max(
    ...records.map((r) => getSevereWeatherPenaltyForCode(r.weatherCode))
  );

  const rawScore =
    SCORING_THRESHOLDS.baseScore -
    getPrecipitationProbabilityPenalty(maxPrecipProb) -
    getPrecipitationAmountPenalty(totalPrecipMm) -
    getWindPenalty(maxWindKmh) -
    getTemperaturePenalty(avgTempC) -
    severePenalty;

  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  const summary: SlotWeatherSummary = {
    averageTemperatureC: Number(avgTempC.toFixed(1)),
    maxPrecipitationProbability: Math.round(maxPrecipProb),
    totalPrecipitationMm: Number(totalPrecipMm.toFixed(1)),
    maxWindSpeedKmh: Math.round(maxWindKmh),
    dominantCondition: getWeatherCondition(dominantCode),
  };

  return {
    score,
    summary,
    explanation: buildSlotExplanation(summary, dominantCode),
  };
}
