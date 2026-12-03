import { Suspense } from "react";
import { ShowingPlanner } from "@/components/ShowingPlanner";

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="h-48 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900" />
      }
    >
      <ShowingPlanner />
    </Suspense>
  );
}
