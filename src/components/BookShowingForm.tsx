"use client";

import { useState, type FormEvent } from "react";
import { CITIES, type CityId } from "@/lib/cities";
import { SHOWING_TIME_SLOTS, type ShowingSlotId } from "@/lib/recommendations";
import type { ShowingFieldErrors } from "@/lib/showings";

interface BookShowingFormProps {
  readonly selectedCityId: CityId;
  readonly onBookingCreated: () => Promise<void> | void;
}

function getTorontoTodayIso(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

export function BookShowingForm({
  selectedCityId,
  onBookingCreated,
}: BookShowingFormProps) {
  const [propertyAddress, setPropertyAddress] = useState("");
  const [cityOverride, setCityOverride] = useState<{
    readonly forSelectedCity: CityId;
    readonly value: CityId;
  } | null>(null);
  const cityId =
    cityOverride?.forSelectedCity === selectedCityId
      ? cityOverride.value
      : selectedCityId;
  const [showingDate, setShowingDate] = useState(() => getTorontoTodayIso());
  const [timeSlot, setTimeSlot] = useState<ShowingSlotId>(
    SHOWING_TIME_SLOTS[0].id
  );
  const [agentName, setAgentName] = useState("");

  const [fieldErrors, setFieldErrors] = useState<ShowingFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const minDate = getTorontoTodayIso();

  function validateLocally(): ShowingFieldErrors {
    const errors: ShowingFieldErrors = {};
    if (propertyAddress.trim().length === 0) {
      errors.propertyAddress = "Property address is required.";
    }
    if (!showingDate.trim()) {
      errors.showingDate = "Showing date is required.";
    } else if (showingDate < minDate) {
      errors.showingDate =
        "Showing date cannot be in the past (Toronto time).";
    }
    if (agentName.trim().length === 0) {
      errors.agentName = "Agent name is required.";
    }
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setFormError(null);
    setSuccessMessage(null);

    const localErrors = validateLocally();
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/showings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyAddress: propertyAddress.trim(),
          cityId,
          showingDate,
          timeSlot,
          agentName: agentName.trim(),
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        fieldErrors?: ShowingFieldErrors;
      } | null;

      if (!response.ok) {
        if (payload?.fieldErrors) {
          setFieldErrors(payload.fieldErrors);
        }
        setFormError(
          payload?.error ?? "Unable to save showing. Please try again."
        );
        return;
      }

      setPropertyAddress("");
      setFieldErrors({});
      setSuccessMessage("Showing scheduled and saved.");
      await onBookingCreated();
    } catch {
      setFormError(
        "Network error while saving showing. Your form entries were preserved."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputBaseClass =
    "w-full min-h-11 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-zinc-200";

  return (
    <section aria-labelledby="book-showing-heading" className="w-full space-y-4">
      <div className="space-y-1">
        <h2
          id="book-showing-heading"
          className="text-sm font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
        >
          Book a Showing
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Schedule an upcoming property showing (times in Toronto local time).
        </p>
      </div>

      <form
        noValidate
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/50 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="showing-address"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Property address
            </label>
            <input
              id="showing-address"
              name="propertyAddress"
              type="text"
              required
              value={propertyAddress}
              onChange={(e) => {
                setPropertyAddress(e.target.value);
                if (fieldErrors.propertyAddress) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    propertyAddress: undefined,
                  }));
                }
              }}
              placeholder="e.g., 123 Main St, Brampton"
              aria-invalid={Boolean(fieldErrors.propertyAddress)}
              aria-describedby={
                fieldErrors.propertyAddress
                  ? "showing-address-error"
                  : undefined
              }
              className={inputBaseClass}
            />
            {fieldErrors.propertyAddress && (
              <p
                id="showing-address-error"
                className="text-xs text-red-600 dark:text-red-400"
              >
                {fieldErrors.propertyAddress}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="showing-city"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              City
            </label>
            <select
              id="showing-city"
              name="cityId"
              value={cityId}
              onChange={(e) =>
                setCityOverride({
                  forSelectedCity: selectedCityId,
                  value: e.target.value as CityId,
                })
              }
              aria-invalid={Boolean(fieldErrors.cityId)}
              aria-describedby={
                fieldErrors.cityId ? "showing-city-error" : undefined
              }
              className={inputBaseClass}
            >
              {CITIES.map((city) => (
                <option key={city.id} value={city.id}>
                  {city.name}
                </option>
              ))}
            </select>
            {fieldErrors.cityId && (
              <p
                id="showing-city-error"
                className="text-xs text-red-600 dark:text-red-400"
              >
                {fieldErrors.cityId}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="showing-date"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Showing date
            </label>
            <input
              id="showing-date"
              name="showingDate"
              type="date"
              required
              min={minDate}
              value={showingDate}
              onChange={(e) => {
                setShowingDate(e.target.value);
                if (fieldErrors.showingDate) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    showingDate: undefined,
                  }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.showingDate)}
              aria-describedby={
                fieldErrors.showingDate ? "showing-date-error" : undefined
              }
              className={inputBaseClass}
            />
            {fieldErrors.showingDate && (
              <p
                id="showing-date-error"
                className="text-xs text-red-600 dark:text-red-400"
              >
                {fieldErrors.showingDate}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="showing-slot"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Time slot (Toronto time)
            </label>
            <select
              id="showing-slot"
              name="timeSlot"
              value={timeSlot}
              onChange={(e) => setTimeSlot(e.target.value as ShowingSlotId)}
              aria-invalid={Boolean(fieldErrors.timeSlot)}
              aria-describedby={
                fieldErrors.timeSlot ? "showing-slot-error" : undefined
              }
              className={inputBaseClass}
            >
              {SHOWING_TIME_SLOTS.map((slot) => (
                <option key={slot.id} value={slot.id}>
                  {slot.label}
                </option>
              ))}
            </select>
            {fieldErrors.timeSlot && (
              <p
                id="showing-slot-error"
                className="text-xs text-red-600 dark:text-red-400"
              >
                {fieldErrors.timeSlot}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="showing-agent"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Agent name
            </label>
            <input
              id="showing-agent"
              name="agentName"
              type="text"
              required
              value={agentName}
              onChange={(e) => {
                setAgentName(e.target.value);
                if (fieldErrors.agentName) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    agentName: undefined,
                  }));
                }
              }}
              placeholder="e.g., Alex Patel"
              aria-invalid={Boolean(fieldErrors.agentName)}
              aria-describedby={
                fieldErrors.agentName ? "showing-agent-error" : undefined
              }
              className={inputBaseClass}
            />
            {fieldErrors.agentName && (
              <p
                id="showing-agent-error"
                className="text-xs text-red-600 dark:text-red-400"
              >
                {fieldErrors.agentName}
              </p>
            )}
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
          >
            {formError}
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            {successMessage}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSubmitting}
            className="min-h-11 w-full rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 sm:w-auto"
          >
            {isSubmitting ? "Saving Showing..." : "Book Showing"}
          </button>
        </div>
      </form>
    </section>
  );
}
