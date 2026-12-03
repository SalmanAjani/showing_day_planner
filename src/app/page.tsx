import { Suspense } from "react";
import { ShowingPlanner } from "@/components/ShowingPlanner";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center justify-start bg-zinc-50 px-4 py-8 font-sans dark:bg-black sm:px-6 sm:py-12">
      <main className="w-full max-w-3xl space-y-8 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs dark:border-zinc-800 dark:bg-zinc-950 sm:p-8">
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
            GTA Showing Planner
          </h1>
          <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
            Choose a Greater Toronto Area municipality to view its 7-day
            forecast.
          </p>
        </header>

        <Suspense
          fallback={
            <div className="h-48 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900" />
          }
        >
          <ShowingPlanner />
        </Suspense>
      </main>
    </div>
  );
}
