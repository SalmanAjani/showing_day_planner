import type { CityId } from "@/lib/cities";
import type { WeatherCondition } from "@/lib/weather";

export type ShowingSlotId =
  | "slot-10-12"
  | "slot-12-14"
  | "slot-14-16"
  | "slot-16-18";

export interface ShowingTimeSlot {
  readonly id: ShowingSlotId;
  readonly label: string;
  /** Inclusive local start hour in America/Toronto (0-23). */
  readonly startHour: number;
  /** Exclusive local end hour in America/Toronto (0-23). */
  readonly endHour: number;
}

export interface SlotWeatherSummary {
  readonly averageTemperatureC: number;
  readonly maxPrecipitationProbability: number;
  readonly totalPrecipitationMm: number;
  readonly maxWindSpeedKmh: number;
  readonly dominantCondition: WeatherCondition;
}

export interface ShowingRecommendation {
  readonly cityId: CityId;
  readonly date: string;
  readonly slotId: ShowingSlotId;
  readonly slotLabel: string;
  readonly startHour: number;
  readonly endHour: number;
  readonly score: number;
  readonly rank: number;
  readonly explanation: string;
  readonly weatherSummary: SlotWeatherSummary;
}

export interface RecommendationOptions {
  /** Override current time for deterministic evaluation/testing. */
  readonly now?: Date;
}
