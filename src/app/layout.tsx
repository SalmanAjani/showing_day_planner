import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "GTA Showing Planner",
  description: "Plan property showings across Greater Toronto Area cities.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-zinc-50 font-sans dark:bg-black">
        <div className="flex flex-1 flex-col items-center justify-start px-4 py-8 sm:px-6 sm:py-12">
          <div className="w-full max-w-3xl space-y-6 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs dark:border-zinc-800 dark:bg-zinc-950 sm:p-8">
            <header className="space-y-4 border-b border-zinc-200 pb-6 dark:border-zinc-800">
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
                  GTA Showing Planner
                </h1>
                <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                  Plan Greater Toronto Area property showings around local
                  weather conditions.
                </p>
              </div>
              <Suspense fallback={<div className="h-11" />}>
                <AppNav />
              </Suspense>
            </header>
            <main>{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
