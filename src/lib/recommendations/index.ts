export {
  generateShowingRecommendations,
  parseTorontoLocalTimestamp,
} from "./engine";
export {
  SCORING_THRESHOLDS,
  SHOWING_TIME_SLOTS,
  TORONTO_TIMEZONE,
  buildSlotExplanation,
  scoreSlotWeather,
} from "./scoring";
export type {
  RecommendationOptions,
  ShowingRecommendation,
  ShowingSlotId,
  ShowingTimeSlot,
  SlotWeatherSummary,
} from "./types";
