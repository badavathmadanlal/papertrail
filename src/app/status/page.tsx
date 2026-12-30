"use client";

import { useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  Check,
  Info,
  Search,
} from "lucide-react";
import type { CustomerStatusResponse } from "@/lib/ui";

const PROGRESS_STEPS = [
  { step: 1, label: "Received" },
  { step: 2, label: "Documents Checked" },
  { step: 3, label: "Submitted" },
  { step: 4, label: "Issued" },
  { step: 5, label: "Delivered" },
] as const;

export default function CustomerStatusPage() {
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CustomerStatusResponse | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: reference.trim(),
          email: email.trim(),
        }),
      });

      const data = (await response.json()) as
        | CustomerStatusResponse
        | { error?: string };

      if (!response.ok || !("plainStatusLabel" in data)) {
        setError(
          ("error" in data && data.error) ||
            "Order not found. Please check your reference and email."
        );
        return;
      }

      setResult(data);
    } catch {
      setError("We could not check your order right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8 py-4">
      <div className="text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
          Track Your Document Request
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Enter your order reference and the email address used on your
          application to view your latest status.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="status-reference"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Order Reference
            </label>
            <input
              id="status-reference"
              type="text"
              required
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. PT-1002"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-200"
            />
          </div>

          <div>
            <label
              htmlFor="status-email"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Email Address
            </label>
            <input
              id="status-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-200"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          {loading ? "Checking status..." : "Check Status"}
        </button>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        )}
      </form>

      {result && (
        <section
          aria-live="polite"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wide text-slate-500">
                {result.reference}
              </p>
              <h2 className="mt-1 text-2xl font-semibold text-slate-900">
                {result.plainStatusLabel}
              </h2>
              <p className="mt-1 text-sm font-medium text-slate-600">
                {result.serviceLabel}
              </p>
            </div>

            <div className="inline-flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2 ring-1 ring-inset ring-slate-200">
              <CalendarClock
                className="h-4 w-4 text-slate-500"
                aria-hidden="true"
              />
              <div>
                <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                  Estimated Completion
                </span>
                <span className="font-mono text-sm font-semibold text-slate-900">
                  {result.dueDateEstimate}
                </span>
              </div>
            </div>
          </div>

          {result.isOnHold && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-900">
              <Info
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">A quick check is underway</p>
                <p className="mt-0.5 text-amber-800">
                  Your application is temporarily paused while our team reviews
                  a detail. Please watch your inbox for an update or reach out
                  to support with reference{" "}
                  <span className="font-mono font-semibold">
                    {result.reference}
                  </span>
                  .
                </p>
              </div>
            </div>
          )}

          <div>
            <ol className="grid grid-cols-1 gap-4 sm:grid-cols-5 sm:gap-2">
              {PROGRESS_STEPS.map(({ step, label }) => {
                const isCompleted = step < result.progressStep;
                const isCurrent = step === result.progressStep;

                return (
                  <li key={step} className="relative flex items-center gap-3 sm:flex-col sm:text-center">
                    {step < 5 && (
                      <span
                        aria-hidden="true"
                        className={`hidden sm:block absolute left-1/2 top-4 h-0.5 w-full ${
                          step < result.progressStep
                            ? "bg-emerald-500"
                            : "bg-slate-200"
                        }`}
                      />
                    )}
                    <span
                      className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-2 ${
                        isCompleted
                          ? "bg-emerald-600 text-white ring-emerald-600"
                          : isCurrent
                            ? result.isOnHold
                              ? "bg-amber-500 text-white ring-amber-500"
                              : "bg-slate-900 text-white ring-slate-900"
                            : "bg-white text-slate-400 ring-slate-200"
                      }`}
                    >
                      {isCompleted ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        step
                      )}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        isCurrent
                          ? "text-slate-900 font-semibold"
                          : isCompleted
                            ? "text-emerald-700"
                            : "text-slate-400"
                      }`}
                    >
                      {step}. {label}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>

          <p className="rounded-xl bg-slate-50 px-4 py-3.5 text-sm leading-relaxed text-slate-700">
            {result.customerSafeMessage}
          </p>
        </section>
      )}
    </div>
  );
}
