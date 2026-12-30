"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Flame,
  RefreshCw,
} from "lucide-react";
import {
  SERVICE_LABELS,
  STAGE_LABELS,
  formatDueDelta,
  getStageBadgeClass,
  getStatusFlagMeta,
  type OrderListItem,
  type OrdersApiResponse,
} from "@/lib/ui";

function TriageSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="h-32 rounded-xl border border-slate-200 bg-white p-5"
        />
      ))}
    </div>
  );
}

export default function TriageQueuePage() {
  const [top10, setTop10] = useState<OrderListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/orders", { cache: "no-store" });
      const data = (await response.json()) as
        | OrdersApiResponse
        | { error?: string };

      if (!response.ok || !("top10" in data)) {
        throw new Error(
          ("error" in data && data.error) ||
            "Unable to load the triage queue."
        );
      }

      setTop10(data.top10);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reach the database. Check PostgreSQL connection and try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white">
            <Flame className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            9 am Triage Queue
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            Which 10 of my open orders should I work on first?
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Open orders ranked by SLA urgency, customer deadline risk, stage
            aging, and hold escalation rules. Delivered orders are excluded.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadQueue()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw
            className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Refresh Queue
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
            aria-hidden="true"
          />
          <div className="flex-1">
            <p className="font-medium">Could not load Top 10 queue</p>
            <p className="mt-0.5 text-red-700">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadQueue()}
            className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-300 transition hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <TriageSkeleton />
      ) : top10.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center shadow-sm">
          <p className="text-sm font-medium text-slate-700">
            {error
              ? "Queue unavailable until the database connection is restored."
              : "No open orders in the queue."}
          </p>
        </div>
      ) : (
        <ol className="space-y-4">
          {top10.map((order, idx) => {
            const rank = order.triageRank ?? idx + 1;
            const statusMeta = getStatusFlagMeta(order);
            const cardBorder = order.needsEscalation
              ? "border-red-300 ring-1 ring-red-100"
              : order.isLate
                ? "border-red-200"
                : order.isAtRisk
                  ? "border-amber-200"
                  : "border-slate-200";

            return (
              <li
                key={order.id}
                className={`rounded-xl border bg-white p-5 shadow-sm transition hover:shadow-md ${cardBorder}`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-start gap-4">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
                        rank <= 3
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      #{rank}
                    </div>

                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/orders/${order.reference}`}
                          className="font-mono text-base font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                        >
                          {order.reference}
                        </Link>
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${getStageBadgeClass(
                            order.stage
                          )}`}
                        >
                          {STAGE_LABELS[order.stage]}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        {order.needsEscalation && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                            <AlertTriangle
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Unblock / Escalate
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                        <span className="font-medium text-slate-900">
                          {order.customerName}
                        </span>
                        <span>{SERVICE_LABELS[order.service]}</span>
                        <span>
                          Due:{" "}
                          <span className="font-mono font-medium text-slate-900">
                            {order.dueDate}
                          </span>{" "}
                          ({formatDueDelta(order.stage, order.daysUntilDue)})
                        </span>
                      </div>

                      {order.triageReasons.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {order.triageReasons.map((reason) => {
                            const isEscalationTag =
                              reason === "Unblock / Escalate";
                            return (
                              <span
                                key={reason}
                                className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                                  isEscalationTag
                                    ? "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {reason}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-3 lg:flex-col lg:items-end lg:border-t-0 lg:pt-0">
                    <div className="text-left lg:text-right">
                      <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                        Priority Score
                      </span>
                      <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-sm font-bold text-slate-900">
                        {order.triageScore ?? 0} pts
                      </span>
                    </div>

                    <Link
                      href={`/orders/${order.reference}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
                    >
                      Manage Order
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
