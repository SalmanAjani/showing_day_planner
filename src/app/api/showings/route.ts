import { NextResponse } from "next/server";
import { evaluateShowingsForecasts } from "@/lib/showing-deterioration";
import {
  ShowingValidationError,
  createShowing,
  listUpcomingShowings,
} from "@/lib/showings";

export async function GET(): Promise<NextResponse> {
  try {
    const rawShowings = await listUpcomingShowings();
    const showings = await evaluateShowingsForecasts(rawShowings);
    return NextResponse.json({ showings }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unable to load upcoming showings.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  try {
    const showing = await createShowing(body);
    return NextResponse.json({ showing }, { status: 201 });
  } catch (error) {
    if (error instanceof ShowingValidationError) {
      return NextResponse.json(
        { error: error.message, fieldErrors: error.fieldErrors },
        { status: 400 }
      );
    }
    const message =
      error instanceof Error
        ? error.message
        : "Unable to save showing right now.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
