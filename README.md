# GTA Showing Planner

A Next.js, TypeScript, and Supabase web application that helps Greater Toronto Area (GTA) real estate agents plan property showings around local weather conditions, rank optimal two-hour showing windows, save upcoming bookings, and spot when weather deteriorates after booking.

**Live Production Deployment**: [https://showing-day-planner-dun.vercel.app](https://showing-day-planner-dun.vercel.app)  
Hosted on Vercel (configured to remain available for at least one week after submission).

## Project Overview

### Main Features
- **Six-City GTA Selector** (`/`): Switch between **Brampton**, **Mississauga**, **Toronto**, **Vaughan**, **Oakville**, and **Milton** using a centralized city configuration (`src/lib/cities.ts`).
- **Seven-Day Forecast & Recommendations** (`/`):
  1. **City picker**
  2. **7-day weather forecast** (condition description + icon, min/max °C, precipitation probability %, expected precipitation mm, max wind km/h)
  3. **Showing recommendations** (top 5 ranked two-hour Toronto-local slots by default, with a **View all recommendations** toggle to expand or collapse the full list)
- **Supabase Weather Caching**: Caches Open-Meteo responses per city for 1 hour in `public.weather_cache` with graceful fallback to stale cached data if Open-Meteo is unavailable.
- **Showing Management & Deterioration Warnings** (`/showings`):
  1. **Booking form** with client and server validation (including Toronto-local non-past date enforcement and support for bookings beyond the 7-day forecast horizon)
  2. **Upcoming saved showings list** sorted earliest-first by Toronto date and time slot, comparing current slot forecasts against each booking's original weather baseline.

### Technologies Used
- **Framework**: Next.js 16 (App Router) & React 19
- **Language**: TypeScript (strict mode)
- **Styling**: Tailwind CSS v4
- **Weather Data**: Open-Meteo Forecast API (`https://api.open-meteo.com/v1/forecast`)
- **Database**: Supabase (PostgreSQL with Row Level Security)
- **Testing**: Vitest

---

## Local Setup

### Prerequisites
- Node.js (v20+ recommended; verified with v24.16.0)
- npm
- A Supabase project (for live weather caching and saving showings)

### Installation & Development
```bash
npm install
```

Copy `.env.example` to `.env.local` and fill in your Supabase server credentials:
```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```
> Never prefix these variables with `NEXT_PUBLIC_`, and never commit `.env.local` to source control (`.env*` is ignored by `.gitignore`, while `.env.example` is tracked).

Start the local development server:
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for **Weather & Recommendations** and [http://localhost:3000/showings](http://localhost:3000/showings) for **Manage Showings**.

---

## Supabase Setup

1. Create a project in [Supabase](https://supabase.com).
2. Retrieve `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from **Project Settings → API** and add them to `.env.local`.
3. Apply the committed SQL migrations in order:
   - `supabase/migrations/20261203000000_init_showing_planner.sql`
   - `supabase/migrations/20261203010000_grant_service_role.sql`

   You can apply them with the Supabase CLI:
   ```bash
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```
   Or run both SQL files in the Supabase Dashboard **SQL Editor**.

### Database Tables
- **`public.weather_cache`**: Stores the latest cached Open-Meteo payload (`forecast_data` JSONB) per `city_id` (`brampton`, `mississauga`, `toronto`, `vaughan`, `oakville`, `milton`), along with `fetched_at` and `expires_at` (`expires_at > fetched_at`).
- **`public.showings`**: Stores planned property showings (`id`, `city_id`, `property_address`, `showing_date` as a `date`, `time_slot`, `agent_name`, nullable `booking_weather_snapshot` JSONB, nullable `booking_suitability_score` `0–100` with paired nullability, and `created_at`). Includes indexes on `(showing_date, time_slot)` and `(city_id, showing_date)`.

### Security & Access Model
- Row Level Security (RLS) is enabled on both `weather_cache` and `showings` with **no** public `anon` or `authenticated` policies.
- Direct browser access via the Supabase `anon` key is denied by default.
- All database reads and writes happen inside server-side Next.js Route Handlers (`/api/weather` and `/api/showings`) using `createSupabaseServerClient()` (`src/lib/supabase/server.ts`) and the server-only `SUPABASE_SERVICE_ROLE_KEY`.

---

## Weather & Recommendations

### Open-Meteo Integration & Caching
- `/api/weather?city=<id>` validates `city` against the six configured cities in `src/lib/cities.ts` (never accepting arbitrary client coordinates).
- Requests 7 days of `daily` (`weather_code`, `temperature_2m_max`, `temperature_2m_min`, `precipitation_probability_max`, `precipitation_sum`, `wind_speed_10m_max`) and `hourly` (`temperature_2m`, `precipitation_probability`, `precipitation`, `weather_code`, `wind_speed_10m`) data in Celsius, km/h, and `America/Toronto` timezone.
- **Cache lifetime**: Defaults to **1 hour** (`DEFAULT_WEATHER_CACHE_TTL_MS = 3_600_000` ms in `src/lib/weather-cache.ts`; optionally configurable via `WEATHER_CACHE_TTL_SECONDS`).
  - Valid cache (`expires_at > now`): returned immediately (`cacheStatus: "cached"`) without calling Open-Meteo.
  - Missing/expired cache or Supabase read error: fetches fresh data from Open-Meteo (`cacheStatus: "fresh"`) and upserts `weather_cache` (cache write errors do not fail the response).
  - Open-Meteo failure with prior cached row: returns the expired row as a stale fallback (`cacheStatus: "stale"`), and the UI displays an explicit freshness warning.

### Recommendation Scoring & Ranking (`src/lib/recommendations/`)
Evaluates four daily two-hour slots in `America/Toronto` local time:
- `slot-10-12`: `10:00 AM–12:00 PM`
- `slot-12-14`: `12:00 PM–2:00 PM`
- `slot-14-16`: `2:00 PM–4:00 PM`
- `slot-16-18`: `4:00 PM–6:00 PM`

These thresholds (`SCORING_THRESHOLDS` in `src/lib/recommendations/scoring.ts`) are product heuristics, not meteorological safety standards. Each complete slot starts at **100**, subtracts penalties, and clamps to **0–100**:
- **Max Rain Probability**: `>=80%`: `-30` | `>=60%`: `-22` | `>=40%`: `-14` | `>=20%`: `-6` | `<20%`: `0`
- **Total Expected Precipitation**: `>=10 mm`: `-30` | `>=4 mm`: `-20` | `>=1 mm`: `-12` | `>=0.1 mm`: `-5` | `<0.1 mm`: `0`
- **Max Wind Speed**: `>=50 km/h`: `-25` | `>=35 km/h`: `-16` | `>=25 km/h`: `-8` | `<25 km/h`: `0`
- **Average Temperature**:
  - `10°C to 24°C`: `0`
  - `4°C to <10°C` or `>24°C to 28°C`: `-6`
  - `-5°C to <4°C` or `>28°C to 32°C`: `-14`
  - `-15°C to <-5°C` or `>32°C to 36°C`: `-24`
  - `< -15°C` or `> 36°C`: `-35`
- **Severe Weather (worst WMO code in slot)**:
  - Thunderstorms (`95, 96, 99`): `-50`
  - Freezing drizzle/rain (`56, 57, 66, 67`): `-40`
  - Heavy snow (`75, 86`): `-35`
  - Heavy rain / violent showers (`65, 82`): `-25`
  - Snow / snow showers (`71, 73, 77, 85`): `-20`
  - Fog (`45, 48`): `-10`

**Ranking & Incomplete Data**:
- Sorted by highest `score` descending, then lower `totalPrecipitationMm`, lower `maxPrecipitationProbability`, earlier `date`, and earlier `startHour`.
- Historical dates and slots whose end time (`endHour:00` in `America/Toronto`) has already passed are excluded.
- Slots missing either of their two required hourly records (or containing non-finite values) are omitted rather than fabricated.

---

## Saved Showings & Weather Warnings

### Stored Fields & Baseline Preservation
Each booking in `public.showings` stores `property_address`, `city_id`, `showing_date` (Toronto calendar date), `time_slot`, `agent_name`, and—when a forecast for that date/slot is available at booking time—`booking_weather_snapshot` and `booking_suitability_score`. This original booking-time baseline is never overwritten during later comparisons. If no forecast is available at booking time (for example, a booking more than 7 days in the future), both baseline fields are stored as `null`.

### Forecast Deterioration Rules (`src/lib/showing-deterioration.ts`)
When loading upcoming showings on `/showings`, each distinct city's forecast is fetched once and compared against each showing's booking-time baseline:
- **Weather worsened**: Flagged if `booking_suitability_score - currentScore >= 20`, **or** if severe weather (thunderstorms, freezing drizzle/rain, heavy snow, or heavy/violent rain) is now forecast for the slot and was **not** present in `booking_weather_snapshot`. Severe weather that was already present at booking does not trigger a deterioration warning merely for remaining severe.
- **Conditions unchanged or improved**: Flagged when a valid baseline and current forecast exist and neither deterioration rule is met.
- **Baseline unavailable**: Shown when `booking_suitability_score` or `booking_weather_snapshot` is `null` (current slot weather is still shown if available).
- **Forecast unavailable**: Shown when no usable current forecast exists for the slot (upstream error, missing hourly records, or showing date beyond the 7-day forecast horizon).
- **Stale fallback**: If the weather service returns expired cached data (`cacheStatus: "stale"`), the UI marks forecast freshness as uncertain.
- **Low-suitability indicator**: In `UpcomingShowings`, slots with `currentScore < 65` also display a current suitability warning (`Poor weather conditions` for `< 45`, `Low suitability conditions` for `45–64`) along with the slot's plain-English weather explanation.

---

## Testing

### Commands
```bash
# Run all unit & integration tests (uses mocked Supabase and weather services)
npm test

# Run TypeScript type checking
npm run typecheck

# Run ESLint
npm run lint

# Run production build
npm run build
```

### Prerequisites & Limitations
- `npm test` runs deterministically in Vitest with mocked Supabase and Open-Meteo dependencies; no live database or internet access is required.
- **Known limitations**:
  - No user authentication or multi-user access control (all bookings are shared in a single workspace).
  - Editing or deleting saved showings is not implemented in the UI.
  - Automated browser E2E tests (e.g., Playwright/Cypress) are not configured in this project.
