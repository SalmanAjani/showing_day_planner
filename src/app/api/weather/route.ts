import { NextResponse } from "next/server";
import { findCityById } from "@/lib/cities";
import { fetchCityForecast } from "@/lib/weather";

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const cityParam = searchParams.get("city");

  if (!cityParam) {
    return NextResponse.json(
      { error: "Missing required 'city' query parameter." },
      { status: 400 }
    );
  }

  const city = findCityById(cityParam);
  if (!city) {
    return NextResponse.json(
      { error: `Unsupported city '${cityParam}'.` },
      { status: 400 }
    );
  }

  try {
    const forecast = await fetchCityForecast(city);
    return NextResponse.json(forecast, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load weather forecast.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
