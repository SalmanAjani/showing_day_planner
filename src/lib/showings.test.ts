import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/showings/route";
import { getCityById } from "@/lib/cities";
import type { ShowingRow } from "@/lib/supabase/server";
import type { CityWeatherForecast } from "@/lib/weather";
import {
  ShowingValidationError,
  createShowing,
  listUpcomingShowings,
  validateCreateShowingInput,
} from "./showings";

function makeForecastForSlot(
  cityId: "toronto" | "brampton",
  date: string,
  startHour: number
): CityWeatherForecast {
  const city = getCityById(cityId);
  const pad = (h: number) => String(h).padStart(2, "0");
  return {
    cityId: city.id,
    cityName: city.name,
    timezone: "America/Toronto",
    cacheStatus: "fresh",
    daily: [],
    hourly: [
      {
        time: `${date}T${pad(startHour)}:00`,
        temperature: 20,
        precipitationProbability: 5,
        precipitation: 0,
        weatherCode: 1,
        windSpeed: 10,
      },
      {
        time: `${date}T${pad(startHour + 1)}:00`,
        temperature: 21,
        precipitationProbability: 5,
        precipitation: 0,
        weatherCode: 1,
        windSpeed: 10,
      },
    ],
    fetchedAt: "2026-06-10T12:00:00.000Z",
  };
}

function createInMemoryShowingsSupabase(options: {
  initialRows?: ShowingRow[];
  insertError?: { message: string } | null;
  selectError?: { message: string } | null;
} = {}) {
  const rows: ShowingRow[] = [...(options.initialRows ?? [])];

  const insertSpy = vi.fn((payload: Omit<ShowingRow, "id" | "created_at">) => ({
    select: () => ({
      single: async () => {
        if (options.insertError) {
          return { data: null, error: options.insertError };
        }
        const created: ShowingRow = {
          id: `uuid-${rows.length + 1}`,
          created_at: "2026-06-10T12:00:00.000Z",
          ...payload,
        };
        rows.push(created);
        return { data: created, error: null };
      },
    }),
  }));

  const selectSpy = vi.fn(() => ({
    gte: (_col: string, minDate: string) => ({
      order: () => ({
        order: async () => {
          if (options.selectError) {
            return { data: null, error: options.selectError };
          }
          return {
            data: rows.filter((r) => r.showing_date >= minDate),
            error: null,
          };
        },
      }),
    }),
  }));

  const client = {
    from: vi.fn(() => ({
      insert: insertSpy,
      select: selectSpy,
    })),
  } as unknown as SupabaseClient;

  return { client, rows, insertSpy };
}

// 2026-06-10 08:00 EDT in Toronto
const FIXED_TORONTO_MORNING = new Date("2026-06-10T12:00:00.000Z");

describe("showings booking & listing", () => {
  it("1. creates a booking with weather snapshot and suitability score", async () => {
    const { client, insertSpy } = createInMemoryShowingsSupabase();
    const getForecast = vi.fn(async () =>
      makeForecastForSlot("brampton", "2026-06-10", 14)
    );

    const created = await createShowing(
      {
        propertyAddress: " 123 Queen St W ",
        cityId: "brampton",
        showingDate: "2026-06-10",
        timeSlot: "slot-14-16",
        agentName: " Alex Patel ",
      },
      {
        getSupabaseClient: () => client,
        getForecast,
        now: () => FIXED_TORONTO_MORNING,
      }
    );

    expect(insertSpy).toHaveBeenCalledTimes(1);
    expect(created.property_address).toBe("123 Queen St W");
    expect(created.agent_name).toBe("Alex Patel");
    expect(created.city_id).toBe("brampton");
    expect(created.time_slot).toBe("slot-14-16");
    expect(created.booking_suitability_score).toBe(100);
    expect(created.booking_weather_snapshot).not.toBeNull();
  });

  it("2. rejects missing or whitespace-only fields with field-level errors", async () => {
    const result = validateCreateShowingInput(
      {
        propertyAddress: "   ",
        cityId: "toronto",
        showingDate: "2026-06-10",
        timeSlot: "slot-10-12",
        agentName: "",
      },
      FIXED_TORONTO_MORNING
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.propertyAddress).toBeDefined();
      expect(result.fieldErrors.agentName).toBeDefined();
    }

    const res = await POST(
      new Request("http://localhost/api/showings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyAddress: "   ",
          cityId: "toronto",
          showingDate: "2026-06-10",
          timeSlot: "slot-10-12",
          agentName: " ",
        }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("3. rejects invalid city and time-slot identifiers", async () => {
    const { client } = createInMemoryShowingsSupabase();

    await expect(
      createShowing(
        {
          propertyAddress: "100 King St",
          cityId: "ottawa",
          showingDate: "2026-06-10",
          timeSlot: "slot-08-10",
          agentName: "Sam Lee",
        },
        {
          getSupabaseClient: () => client,
          now: () => FIXED_TORONTO_MORNING,
        }
      )
    ).rejects.toBeInstanceOf(ShowingValidationError);
  });

  it("4. rejects past dates in America/Toronto while allowing bookings beyond 7 days", () => {
    const pastResult = validateCreateShowingInput(
      {
        propertyAddress: "100 King St",
        cityId: "toronto",
        showingDate: "2026-06-09",
        timeSlot: "slot-10-12",
        agentName: "Sam Lee",
      },
      FIXED_TORONTO_MORNING
    );
    expect(pastResult.ok).toBe(false);
    if (!pastResult.ok) {
      expect(pastResult.fieldErrors.showingDate).toContain("past");
    }

    const farFutureResult = validateCreateShowingInput(
      {
        propertyAddress: "100 King St",
        cityId: "toronto",
        showingDate: "2026-07-01",
        timeSlot: "slot-10-12",
        agentName: "Sam Lee",
      },
      FIXED_TORONTO_MORNING
    );
    expect(farFutureResult.ok).toBe(true);
  });

  it("5. saves booking with null baseline fields when forecast is unavailable", async () => {
    const { client } = createInMemoryShowingsSupabase();
    const getForecast = vi.fn(async () => {
      throw new Error("Open-Meteo unavailable");
    });

    const created = await createShowing(
      {
        propertyAddress: "50 Lakeshore Rd",
        cityId: "oakville",
        showingDate: "2026-06-25",
        timeSlot: "slot-12-14",
        agentName: "Jordan Kim",
      },
      {
        getSupabaseClient: () => client,
        getForecast,
        now: () => FIXED_TORONTO_MORNING,
      }
    );

    expect(created.city_id).toBe("oakville");
    expect(created.booking_weather_snapshot).toBeNull();
    expect(created.booking_suitability_score).toBeNull();
  });

  it("6. throws a safe error on database insertion failure without leaking internals", async () => {
    const { client } = createInMemoryShowingsSupabase({
      insertError: { message: "duplicate key value violates unique constraint" },
    });
    const getForecast = vi.fn(async () =>
      makeForecastForSlot("toronto", "2026-06-10", 10)
    );

    await expect(
      createShowing(
        {
          propertyAddress: "100 King St",
          cityId: "toronto",
          showingDate: "2026-06-10",
          timeSlot: "slot-10-12",
          agentName: "Sam Lee",
        },
        {
          getSupabaseClient: () => client,
          getForecast,
          now: () => FIXED_TORONTO_MORNING,
        }
      )
    ).rejects.toThrow("Unable to save showing right now. Please try again.");
  });

  it("7. sorts upcoming bookings chronologically by Toronto date and time slot", async () => {
    const { client } = createInMemoryShowingsSupabase({
      initialRows: [
        {
          id: "3",
          city_id: "milton",
          property_address: "300 Main St",
          showing_date: "2026-06-12",
          time_slot: "slot-10-12",
          agent_name: "A",
          booking_weather_snapshot: null,
          booking_suitability_score: null,
          created_at: "2026-06-10T10:00:00Z",
        },
        {
          id: "2",
          city_id: "vaughan",
          property_address: "200 Jane St",
          showing_date: "2026-06-10",
          time_slot: "slot-16-18",
          agent_name: "B",
          booking_weather_snapshot: null,
          booking_suitability_score: null,
          created_at: "2026-06-10T10:00:00Z",
        },
        {
          id: "1",
          city_id: "mississauga",
          property_address: "100 Hurontario St",
          showing_date: "2026-06-10",
          time_slot: "slot-10-12",
          agent_name: "C",
          booking_weather_snapshot: null,
          booking_suitability_score: null,
          created_at: "2026-06-10T10:00:00Z",
        },
      ],
    });

    const upcoming = await listUpcomingShowings({
      getSupabaseClient: () => client,
      now: () => FIXED_TORONTO_MORNING,
    });

    expect(upcoming.map((r) => r.id)).toEqual(["1", "2", "3"]);
  });

  it("8. persists newly created bookings across subsequent list queries (reload simulation)", async () => {
    const { client } = createInMemoryShowingsSupabase();
    const getForecast = vi.fn(async () =>
      makeForecastForSlot("toronto", "2026-06-11", 12)
    );

    await createShowing(
      {
        propertyAddress: "88 Yonge St",
        cityId: "toronto",
        showingDate: "2026-06-11",
        timeSlot: "slot-12-14",
        agentName: "Taylor Brooks",
      },
      {
        getSupabaseClient: () => client,
        getForecast,
        now: () => FIXED_TORONTO_MORNING,
      }
    );

    const reloaded = await listUpcomingShowings({
      getSupabaseClient: () => client,
      now: () => FIXED_TORONTO_MORNING,
    });

    expect(reloaded).toHaveLength(1);
    expect(reloaded[0].property_address).toBe("88 Yonge St");
    expect(reloaded[0].city_id).toBe("toronto");
  });

  it("9. rejects malformed JSON bodies in POST /api/showings with HTTP 400", async () => {
    const res = await POST(
      new Request("http://localhost/api/showings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{not-valid-json",
      })
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("Invalid JSON request body.");
  });
});
