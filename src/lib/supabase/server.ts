import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CityId } from "@/lib/cities";
import type { ShowingSlotId } from "@/lib/recommendations";

export interface WeatherCacheRow {
  readonly city_id: CityId;
  readonly forecast_data: unknown;
  readonly fetched_at: string;
  readonly expires_at: string;
}

export interface ShowingRow {
  readonly id: string;
  readonly city_id: CityId;
  readonly property_address: string;
  readonly showing_date: string;
  readonly time_slot: ShowingSlotId;
  readonly agent_name: string;
  readonly booking_weather_snapshot: unknown | null;
  readonly booking_suitability_score: number | null;
  readonly created_at: string;
}

/**
 * Creates a server-only Supabase client using the service-role key.
 * Never import this module from Client Components or browser-executed code.
 */
export function createSupabaseServerClient(): SupabaseClient {
  if (typeof window !== "undefined") {
    throw new Error(
      "createSupabaseServerClient must only be called on the server."
    );
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl) {
    throw new Error("Missing required environment variable: SUPABASE_URL");
  }

  if (!serviceRoleKey) {
    throw new Error(
      "Missing required environment variable: SUPABASE_SERVICE_ROLE_KEY"
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
