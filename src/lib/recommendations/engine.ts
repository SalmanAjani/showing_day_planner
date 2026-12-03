import type { CityWeatherForecast, HourlyForecastItem } from "@/lib/weather";
import {
  SHOWING_TIME_SLOTS,
  TORONTO_TIMEZONE,
  scoreSlotWeather,
} from "./scoring";
import type { RecommendationOptions, ShowingRecommendation } from "./types";

interface LocalDateHour {
  readonly date: string;
  readonly hour: number;
}

interface TorontoNow {
  readonly date: string;
  readonly totalMinutes: number;
}

const TORONTO_PARTS_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: TORONTO_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const LOCAL_ISO_NO_TZ_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/;
const HAS_TZ_RE = /(?:Z|[+-]\d{2}:?\d{2})$/i;

function extractTorontoParts(date: Date): {
  date: string;
  hour: number;
  minute: number;
} {
  const parts = TORONTO_PARTS_FORMATTER.formatToParts(date);
  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const year = lookup.year;
  const month = lookup.month;
  const day = lookup.day;
  const hour = Number(lookup.hour);
  const minute = Number(lookup.minute);

  return {
    date: `${year}-${month}-${day}`,
    hour,
    minute,
  };
}

/**
 * Parses an hourly forecast timestamp into its local America/Toronto date and hour.
 * Open-Meteo timestamps requested with timezone=America/Toronto have no offset suffix
 * and already represent Toronto local wall-clock time; offset/Z timestamps are converted.
 */
export function parseTorontoLocalTimestamp(
  timestamp: string
): LocalDateHour | null {
  if (HAS_TZ_RE.test(timestamp)) {
    const parsed = new Date(timestamp);
    if (Number.isNaN(parsed.getTime())) {
      return null;
    }
    const { date, hour } = extractTorontoParts(parsed);
    return { date, hour };
  }

  const match = LOCAL_ISO_NO_TZ_RE.exec(timestamp);
  if (!match) {
    return null;
  }

  const [, yearStr, monthStr, dayStr, hourStr, minuteStr] = match;
  const month = Number(monthStr);
  const day = Number(dayStr);
  const hour = Number(hourStr);
  const minute = Number(minuteStr);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  return {
    date: `${yearStr}-${monthStr}-${dayStr}`,
    hour,
  };
}

function getTorontoNow(now: Date): TorontoNow {
  const { date, hour, minute } = extractTorontoParts(now);
  return {
    date,
    totalMinutes: hour * 60 + minute,
  };
}

function isValidHourlyRecord(record: HourlyForecastItem): boolean {
  return (
    Number.isFinite(record.temperature) &&
    Number.isFinite(record.precipitationProbability) &&
    Number.isFinite(record.precipitation) &&
    Number.isFinite(record.weatherCode) &&
    Number.isFinite(record.windSpeed)
  );
}

/**
 * Generates ranked 2-hour showing recommendations for a city's hourly forecast.
 *
 * - Evaluates all four Toronto-local showing slots (10 AM–12 PM, 12–2 PM, 2–4 PM, 4–6 PM).
 * - Excludes historical dates and slots whose end time has already passed in America/Toronto.
 * - Omits any slot missing one or both of its required hourly records rather than fabricating data.
 */
export function generateShowingRecommendations(
  forecast: CityWeatherForecast,
  options: RecommendationOptions = {}
): ShowingRecommendation[] {
  const nowToronto = getTorontoNow(options.now ?? new Date());

  // Group valid hourly records by Toronto local date -> hour -> record.
  const byDateAndHour = new Map<string, Map<number, HourlyForecastItem>>();

  for (const record of forecast.hourly) {
    if (!isValidHourlyRecord(record)) {
      continue;
    }
    const local = parseTorontoLocalTimestamp(record.time);
    if (!local) {
      continue;
    }
    let hoursMap = byDateAndHour.get(local.date);
    if (!hoursMap) {
      hoursMap = new Map<number, HourlyForecastItem>();
      byDateAndHour.set(local.date, hoursMap);
    }
    if (!hoursMap.has(local.hour)) {
      hoursMap.set(local.hour, record);
    }
  }

  const dates = Array.from(byDateAndHour.keys()).sort();
  const candidates: Omit<ShowingRecommendation, "rank">[] = [];

  for (const date of dates) {
    if (date < nowToronto.date) {
      continue;
    }

    const hoursMap = byDateAndHour.get(date);
    if (!hoursMap) {
      continue;
    }

    for (const slot of SHOWING_TIME_SLOTS) {
      // Skip slots that have already ended in Toronto local time.
      if (
        date === nowToronto.date &&
        nowToronto.totalMinutes >= slot.endHour * 60
      ) {
        continue;
      }

      const slotRecords: HourlyForecastItem[] = [];
      let isComplete = true;
      for (let h = slot.startHour; h < slot.endHour; h += 1) {
        const record = hoursMap.get(h);
        if (!record) {
          isComplete = false;
          break;
        }
        slotRecords.push(record);
      }

      if (!isComplete || slotRecords.length !== slot.endHour - slot.startHour) {
        continue;
      }

      const { score, summary, explanation } = scoreSlotWeather(slotRecords);

      candidates.push({
        cityId: forecast.cityId,
        date,
        slotId: slot.id,
        slotLabel: slot.label,
        startHour: slot.startHour,
        endHour: slot.endHour,
        score,
        explanation,
        weatherSummary: summary,
      });
    }
  }

  // Deterministic sort: highest score -> lower precipitation -> lower precip prob -> earlier date -> earlier slot.
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (
      a.weatherSummary.totalPrecipitationMm !==
      b.weatherSummary.totalPrecipitationMm
    ) {
      return (
        a.weatherSummary.totalPrecipitationMm -
        b.weatherSummary.totalPrecipitationMm
      );
    }
    if (
      a.weatherSummary.maxPrecipitationProbability !==
      b.weatherSummary.maxPrecipitationProbability
    ) {
      return (
        a.weatherSummary.maxPrecipitationProbability -
        b.weatherSummary.maxPrecipitationProbability
      );
    }
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.startHour - b.startHour;
  });

  return candidates.map((item, index) => ({
    ...item,
    rank: index + 1,
  }));
}
