-- GTA Showing Planner: Initial Supabase schema for weather caching and planned showings.
--
-- Security / Access Model:
-- Both tables enable Row Level Security (RLS) with NO public `anon` policies.
-- Direct browser access via the Supabase anon key is intentionally denied by default.
-- Trusted Next.js server-side Route Handlers will access these tables using the
-- server-only SUPABASE_SERVICE_ROLE_KEY, which bypasses RLS.

create table if not exists public.weather_cache (
  city_id text primary key,
  forecast_data jsonb not null,
  fetched_at timestamptz not null,
  expires_at timestamptz not null,
  constraint weather_cache_city_id_check check (
    city_id in ('brampton', 'mississauga', 'toronto', 'vaughan', 'oakville', 'milton')
  ),
  constraint weather_cache_expires_after_fetched check (expires_at > fetched_at)
);

create table if not exists public.showings (
  id uuid primary key default gen_random_uuid(),
  city_id text not null,
  property_address text not null,
  showing_date date not null,
  time_slot text not null,
  agent_name text not null,
  booking_weather_snapshot jsonb,
  booking_suitability_score integer,
  created_at timestamptz not null default now(),
  constraint showings_city_id_check check (
    city_id in ('brampton', 'mississauga', 'toronto', 'vaughan', 'oakville', 'milton')
  ),
  constraint showings_property_address_non_empty check (
    char_length(btrim(property_address)) > 0
  ),
  constraint showings_time_slot_check check (
    time_slot in ('slot-10-12', 'slot-12-14', 'slot-14-16', 'slot-16-18')
  ),
  constraint showings_agent_name_non_empty check (
    char_length(btrim(agent_name)) > 0
  ),
  constraint showings_booking_suitability_score_range check (
    booking_suitability_score is null
    or (booking_suitability_score >= 0 and booking_suitability_score <= 100)
  ),
  constraint showings_booking_weather_pair check (
    (booking_weather_snapshot is null) = (booking_suitability_score is null)
  )
);

-- Indexes for retrieving upcoming showings by Toronto calendar date and filtering by city.
create index if not exists showings_showing_date_time_slot_idx
  on public.showings (showing_date, time_slot);

create index if not exists showings_city_id_showing_date_idx
  on public.showings (city_id, showing_date);

-- Enable Row Level Security and leave direct client access denied by default.
alter table public.weather_cache enable row level security;
alter table public.showings enable row level security;
