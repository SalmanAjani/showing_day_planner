import type { Metadata } from "next";
import { Suspense } from "react";
import { ShowingsManager } from "@/components/ShowingsManager";

export const metadata: Metadata = {
  title: "Manage Showings | GTA Showing Planner",
  description: "Schedule property showings and view upcoming bookings.",
};

export default function ShowingsPage() {
  return (
    <Suspense
      fallback={
        <div className="h-48 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900" />
      }
    >
      <ShowingsManager />
    </Suspense>
  );
}
