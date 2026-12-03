import type { SupabaseClient } from "@supabase/supabase-js";
import { findCityById, type CityConfig, type CityId } from "@/lib/cities";
import {
  SHOWING_TIME_SLOTS,
  TORONTO_TIMEZONE,
  generateShowingRecommendations,
  type ShowingSlotId,
  type ShowingTimeSlot,
  type SlotWeatherSummary,
} from "@/lib/recommendations";
import {
  createSupabaseServerClient,
  type ShowingRow,
} from "@/lib/supabase/server";
import type { CacheStatus, CityWeatherForecast } from "@/lib/weather";
import { getCachedCityForecast } from "@/lib/weather-cache";

export interface CreateShowingInput {
  readonly propertyAddress: string;
  readonly cityId: CityId;
  readonly showingDate: string;
  readonly timeSlot: ShowingSlotId;
  readonly agentName: string;
}

export type ShowingFieldName =
  | "propertyAddress"
  | "cityId"
  | "showingDate"
  | "timeSlot"
  | "agentName";

export type ShowingFieldErrors = Partial<Record<ShowingFieldName, string>>;

export interface BookingWeatherSnapshot {
  readonly capturedAt: string;
  readonly forecastFetchedAt: string;
  readonly cacheStatus?: CacheStatus;
  readonly date: string;
  readonly slotId: ShowingSlotId;
  readonly slotLabel: string;
  readonly explanation: string;
  readonly weatherSummary: SlotWeatherSummary;
}

export class ShowingValidationError extends Error {
  readonly fieldErrors: ShowingFieldErrors;

  constructor(message: string, fieldErrors: ShowingFieldErrors) {
    super(message);
    this.name = "ShowingValidationError";
    this.fieldErrors = fieldErrors;
  }
}

export const TIME_SLOT_ORDER: Record<ShowingSlotId, number> = {
  "slot-10-12": 0,
  "slot-12-14": 1,
  "slot-14-16": 2,
  "slot-16-18": 3,
};

export function findShowingSlotById(
  id: string
): ShowingTimeSlot | undefined {
  return SHOWING_TIME_SLOTS.find((slot) => slot.id === id);
}

const TORONTO_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: TORONTO_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Returns today's calendar date (YYYY-MM-DD) in America/Toronto.
 */
export function getTorontoTodayDateString(now: Date = new Date()): string {
  const parts = TORONTO_DATE_FORMATTER.formatToParts(now);
  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidCalendarDate(dateStr: string): boolean {
  const match = DATE_RE.exec(dateStr);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export type ValidationResult =
  | { readonly ok: true; readonly data: CreateShowingInput }
  | {
      readonly ok: false;
      readonly message: string;
      readonly fieldErrors: ShowingFieldErrors;
    };

/**
 * Validates and normalizes incoming booking input against configured cities,
 * supported time slots, non-empty text rules, and Toronto-local non-past dates.
 */
export function validateCreateShowingInput(
  raw: unknown,
  now: Date = new Date()
): ValidationResult {
  if (!raw || typeof raw !== "object") {
    return {
      ok: false,
      message: "Invalid booking payload.",
      fieldErrors: {},
    };
  }

  const record = raw as Record<string, unknown>;
  const fieldErrors: ShowingFieldErrors = {};

  const rawAddress =
    typeof record.propertyAddress === "string"
      ? record.propertyAddress.trim()
      : "";
  if (rawAddress.length === 0) {
    fieldErrors.propertyAddress = "Property address is required.";
  }

  const rawCityId = typeof record.cityId === "string" ? record.cityId : "";
  const city = findCityById(rawCityId);
  if (!city) {
    fieldErrors.cityId = "Please select a valid GTA city.";
  }

  const rawDate =
    typeof record.showingDate === "string" ? record.showingDate.trim() : "";
  const torontoToday = getTorontoTodayDateString(now);
  if (!rawDate) {
    fieldErrors.showingDate = "Showing date is required.";
  } else if (!isValidCalendarDate(rawDate)) {
    fieldErrors.showingDate = "Please enter a valid date (YYYY-MM-DD).";
  } else if (rawDate < torontoToday) {
    fieldErrors.showingDate =
      "Showing date cannot be in the past (Toronto time).";
  }

  const rawTimeSlot =
    typeof record.timeSlot === "string" ? record.timeSlot : "";
  const slot = findShowingSlotById(rawTimeSlot);
  if (!slot) {
    fieldErrors.timeSlot = "Please select a valid showing time slot.";
  }

  const rawAgent =
    typeof record.agentName === "string" ? record.agentName.trim() : "";
  if (rawAgent.length === 0) {
    fieldErrors.agentName = "Agent name is required.";
  }

  if (
    Object.keys(fieldErrors).length > 0 ||
    !city ||
    !slot
  ) {
    return {
      ok: false,
      message: "Please fix the highlighted booking fields.",
      fieldErrors,
    };
  }

  return {
    ok: true,
    data: {
      propertyAddress: rawAddress,
      cityId: city.id,
      showingDate: rawDate,
      timeSlot: slot.id,
      agentName: rawAgent,
    },
  };
}

export interface ShowingsDeps {
  readonly getSupabaseClient?: () => SupabaseClient;
  readonly getForecast?: (city: CityConfig) => Promise<CityWeatherForecast>;
  readonly now?: () => Date;
}

async function buildBookingWeatherBaseline(
  city: CityConfig,
  showingDate: string,
  timeSlot: ShowingSlotId,
  now: Date,
  getForecast: (city: CityConfig) => Promise<CityWeatherForecast>
): Promise<{
  readonly snapshot: BookingWeatherSnapshot | null;
  readonly score: number | null;
}> {
  try {
    const forecast = await getForecast(city);
    const recommendations = generateShowingRecommendations(forecast, { now });
    const match = recommendations.find(
      (rec) => rec.date === showingDate && rec.slotId === timeSlot
    );

    if (!match) {
      return { snapshot: null, score: null };
    }

    return {
      snapshot: {
        capturedAt: now.toISOString(),
        forecastFetchedAt: forecast.fetchedAt,
        cacheStatus: forecast.cacheStatus,
        date: match.date,
        slotId: match.slotId,
        slotLabel: match.slotLabel,
        explanation: match.explanation,
        weatherSummary: match.weatherSummary,
      },
      score: match.score,
    };
  } catch {
    return { snapshot: null, score: null };
  }
}

/**
 * Validates booking input, captures the booking-time weather baseline when available,
 * and inserts the showing into Supabase `public.showings`.
 */
export async function createShowing(
  rawInput: unknown,
  deps: ShowingsDeps = {}
): Promise<ShowingRow> {
  const now = (deps.now ?? (() => new Date()))();
  const validation = validateCreateShowingInput(rawInput, now);
  if (!validation.ok) {
    throw new ShowingValidationError(
      validation.message,
      validation.fieldErrors
    );
  }

  const input = validation.data;
  const city = findCityById(input.cityId);
  if (!city) {
    throw new ShowingValidationError("Please select a valid GTA city.", {
      cityId: "Please select a valid GTA city.",
    });
  }

  const getForecast = deps.getForecast ?? getCachedCityForecast;
  const baseline = await buildBookingWeatherBaseline(
    city,
    input.showingDate,
    input.timeSlot,
    now,
    getForecast
  );

  let client: SupabaseClient;
  try {
    client = (deps.getSupabaseClient ?? createSupabaseServerClient)();
  } catch {
    throw new Error("Unable to connect to the bookings database.");
  }

  const { data, error } = await client
    .from("showings")
    .insert({
      city_id: input.cityId,
      property_address: input.propertyAddress,
      showing_date: input.showingDate,
      time_slot: input.timeSlot,
      agent_name: input.agentName,
      booking_weather_snapshot: baseline.snapshot,
      booking_suitability_score: baseline.score,
    })
    .select(
      "id, city_id, property_address, showing_date, time_slot, agent_name, booking_weather_snapshot, booking_suitability_score, created_at"
    )
    .single();

  if (error || !data) {
    throw new Error("Unable to save showing right now. Please try again.");
  }

  return data as ShowingRow;
}

/**
 * Sorts showings chronologically by Toronto calendar date, then by showing time slot,
 * then by creation timestamp.
 */
export function sortShowingsChronologically(
  rows: readonly ShowingRow[]
): ShowingRow[] {
  return [...rows].sort((a, b) => {
    if (a.showing_date !== b.showing_date) {
      return a.showing_date.localeCompare(b.showing_date);
    }
    const slotDiff =
      (TIME_SLOT_ORDER[a.time_slot] ?? 99) -
      (TIME_SLOT_ORDER[b.time_slot] ?? 99);
    if (slotDiff !== 0) return slotDiff;
    return a.created_at.localeCompare(b.created_at);
  });
}

/**
 * Retrieves upcoming showings (today or later in America/Toronto) from Supabase,
 * ordered earliest first.
 */
export async function listUpcomingShowings(
  deps: ShowingsDeps = {}
): Promise<ShowingRow[]> {
  const now = (deps.now ?? (() => new Date()))();
  const torontoToday = getTorontoTodayDateString(now);

  let client: SupabaseClient;
  try {
    client = (deps.getSupabaseClient ?? createSupabaseServerClient)();
  } catch {
    throw new Error("Unable to connect to the bookings database.");
  }

  const { data, error } = await client
    .from("showings")
    .select(
      "id, city_id, property_address, showing_date, time_slot, agent_name, booking_weather_snapshot, booking_suitability_score, created_at"
    )
    .gte("showing_date", torontoToday)
    .order("showing_date", { ascending: true })
    .order("time_slot", { ascending: true });

  if (error || !Array.isArray(data)) {
    throw new Error("Unable to load upcoming showings right now.");
  }

  return sortShowingsChronologically(data as ShowingRow[]);
}
