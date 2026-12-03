# GTA Showing Planner

A web application that helps Greater Toronto Area (GTA) real estate agents plan property showings around local weather conditions, rank optimal two-hour showing windows, save upcoming bookings, and spot when weather deteriorates after booking.

**Live Production Deployment**: [https://showing-day-planner-dun.vercel.app](https://showing-day-planner-dun.vercel.app)

## Project Overview

### Main Features

- **City picker**
- **7-day weather forecast**
- **Showing recommendations**
- **Supabase Weather Caching**
- **Showing Management & Deterioration Warnings**
- **Booking form**
- **Upcoming saved showings list**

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

---

## Key Design Decisions

### 1. What makes a time slot "good" or "bad" for a showing?

Implemented a weather-based scoring system from 0 to 100 to rank showing slots.
These factors were considered:

- Rain: Higher rain probability and precipitation reduce the score.
- Wind: Stronger winds reduce suitability.
- Temperature: Uncomfortably hot or cold temperatures reduce the score.
- Severe weather: Thunderstorms and other severe conditions receive substantial penalties.

The recommendation engine evaluates the hourly weather during each two-hour slot, calculates a score, and generates a plain-English explanation, such as "Dry, comfortable temperature, and light wind."

There are also planned automated tests for different weather conditions, missing data, and ranking ties. Slots with insufficient forecast data should not receive fabricated scores.

### 2. The times agents see must make sense for someone in Toronto.

For this, all six cities — Brampton, Mississauga, Toronto, Vaughan, Oakville, and Milton — have been configured to use the America/Toronto timezone.

Four showing slots have been defined:
- Morning -> 10 AM–12 PM
- Midday -> 12–2 PM
- Afternoon -> 2–4 PM
- Late afternoon -> 4–6 PM

The idea is to interpret forecast timestamps and showing dates in Toronto local time rather than relying on the server's timezone or assuming all timestamps are UTC.

### 3. What should the user see while data loads, if the weather API is slow or down, or if there is no data?

- When the data is loading - Simple, show a loading indicator.
- If the weather API is slow or down - First we check cached data if available and clearly mark it as potentially outdated. If no usable data exists, display a friendly error with a retry option.
- If there is no data - Show an unavailable state instead of fabricated weather data or recommendations.

### 4. How often does the app really need to call the weather API?
The app caches weather forecasts in Supabase for one hour per city. It calls Open-Meteo only when a city's cache is missing or expired, and reuses cached data for subsequent requests. If refreshing fails, it falls back to cached data when available, clearly marking it as potentially outdated.

---

### Recommendation Scoring & Ranking

Evaluates four daily two-hour slots in `America/Toronto` local time:

- `slot-10-12`: `10:00 AM–12:00 PM`
- `slot-12-14`: `12:00 PM–2:00 PM`
- `slot-14-16`: `2:00 PM–4:00 PM`
- `slot-16-18`: `4:00 PM–6:00 PM`

These thresholds are product heuristics, not meteorological safety standards. Each complete slot starts at **100**, subtracts penalties, and clamps to **0–100**:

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

### Forecast Deterioration Rule

When loading upcoming showings on `/showings`, each distinct city's forecast is fetched once and compared against each showing's booking-time baseline:

- **Weather worsened**: Flagged if `booking_suitability_score - currentScore >= 20`, **or** if severe weather (thunderstorms, freezing drizzle/rain, heavy snow, or heavy/violent rain) is now forecast for the slot and was **not** present in `booking_weather_snapshot`.
- **Forecast unavailable**: Shown when no usable current forecast exists for the slot (upstream error, missing hourly records, or showing date beyond the 7-day forecast horizon).
- **Stale fallback**: If the weather service returns expired cached data, the UI marks forecast freshness as uncertain.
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

---

## Known Limitations

- No user authentication or multi-user access control (all bookings are shared in a single workspace).
- Editing or deleting saved showings is not implemented in the UI.

##  AI Usage
I used Gemini 4 Hydrogen for code generation, debugging, and suggestions. I also used GPT for getting feedback on the design of the API. 

Things it got wrong:
- The UI was obviously not perfect in first go, required multiple corrections.
- Caching logic wasn't ideal, had to be rewritten.

## What I would do next
- Work on better implementation of caching logic
- Redo the upcoming showings flow, cause there seems to be some issues happening with it.
