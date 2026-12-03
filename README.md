This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Forecast Deterioration Rules

When evaluating upcoming saved showings on `/showings`, the current slot forecast is compared against the booking-time baseline (`booking_suitability_score` and `booking_weather_snapshot` stored in `public.showings`) without modifying the original baseline:

- **Score drop threshold (`20` points)**: A showing is flagged as **Weather worsened** when the current suitability score for its date and time slot has decreased by **at least 20 points** compared to `booking_suitability_score`. This threshold avoids noisy alerts from minor forecast fluctuations while catching meaningful drops (for example, dry/mild conditions shifting to steady rain or strong wind).
- **Newly forecast severe weather**: A showing is also flagged as **Weather worsened** if severe weather (thunderstorms, freezing drizzle/rain, heavy snow, or heavy/violent rain) is now forecast for the slot and was **not** present in `booking_weather_snapshot`. If severe weather was already present when the showing was booked, it is not flagged solely for remaining severe.
- **Unavailable states**:
  - **Forecast unavailable**: Returned when no usable current forecast exists for the slot (e.g., upstream failure or showing date beyond the 7-day forecast horizon).
  - **Baseline unavailable**: Returned when `booking_suitability_score` or `booking_weather_snapshot` is `null`.
  - **Stale fallback**: If the weather service falls back to expired cached data, the UI explicitly marks forecast freshness as uncertain.
