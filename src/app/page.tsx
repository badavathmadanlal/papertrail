"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderOpen,
  PauseCircle,
  RefreshCw,
  Search,
} from "lucide-react";
import { ORDER_STAGES, type OrderStage } from "@/lib/config";
import {
  SERVICE_LABELS,
  STAGE_LABELS,
  formatDueDelta,
  getStageBadgeClass,
  getStatusFlagMeta,
  type OrderListItem,
  type OrdersApiResponse,
} from "@/lib/ui";

type FlagFilter = "all" | "late" | "at_risk";

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="h-24 rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="h-3 w-20 rounded bg-slate-200" />
            <div className="mt-4 h-7 w-12 rounded bg-slate-200" />
          </div>
        ))}
      </div>
      <div className="h-16 rounded-xl border border-slate-200 bg-white" />
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-11 rounded bg-slate-100" />
        ))}
      </div>
    </div>
  );
}

export default function OperationsDashboardPage() {
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [stageFilter, setStageFilter] = useState<"ALL" | OrderStage>("ALL");
  const [flagFilter, setFlagFilter] = useState<FlagFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/orders", { cache: "no-store" });
      const data = (await response.json()) as
        | OrdersApiResponse
        | { error?: string };

      if (!response.ok || !("orders" in data)) {
        throw new Error(
          ("error" in data && data.error) ||
            "Unable to load orders from the server."
        );
      }

      setOrders(data.orders);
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
    void loadOrders();
  }, [loadOrders]);

  const kpis = useMemo(() => {
    let totalOpen = 0;
    let late = 0;
    let atRisk = 0;
    let onHold = 0;
    let delivered = 0;

    for (const order of orders) {
      if (order.stage === "DELIVERED") {
        delivered += 1;
      } else {
        totalOpen += 1;
      }
      if (order.isLate) late += 1;
      if (order.isAtRisk) atRisk += 1;
      if (order.stage === "ON_HOLD") onHold += 1;
    }

    return { totalOpen, late, atRisk, onHold, delivered };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return orders.filter((order) => {
      if (stageFilter !== "ALL" && order.stage !== stageFilter) {
        return false;
      }
      if (flagFilter === "late" && !order.isLate) {
        return false;
      }
      if (flagFilter === "at_risk" && !order.isAtRisk) {
        return false;
      }
      if (query) {
        const matchesRef = order.reference.toLowerCase().includes(query);
        const matchesName = order.customerName.toLowerCase().includes(query);
        const matchesEmail = order.email.toLowerCase().includes(query);
        if (!matchesRef && !matchesName && !matchesEmail) {
          return false;
        }
      }
      return true;
    });
  }, [orders, stageFilter, flagFilter, searchQuery]);

  const hasActiveFilters =
    stageFilter !== "ALL" || flagFilter !== "all" || searchQuery.trim() !== "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Operations Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track document turnaround SLAs, spot holds or duplicates, and manage
            workflow transitions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>
          <Link
            href="/triage"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800"
          >
            Top 10 Queue
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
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
            <p className="font-medium">Could not load orders</p>
            <p className="mt-0.5 text-red-700">
              {error} Ensure PostgreSQL is running and configured via{" "}
              <code className="rounded bg-red-100 px-1 py-0.5 font-mono text-xs">
                DATABASE_URL
              </code>
              .
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-300 transition hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <DashboardSkeleton />
      ) : (
        <>
          <section
            aria-label="Order summary metrics"
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5"
          >
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Total Open
                </span>
                <FolderOpen
                  className="h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-2xl font-semibold text-slate-900">
                {kpis.totalOpen}
              </p>
            </div>

            <div className="rounded-xl border border-red-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-red-700">
                  Late
                </span>
                <AlertCircle
                  className="h-4 w-4 text-red-500"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-2xl font-semibold text-red-700">
                {kpis.late}
              </p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-amber-800">
                  At Risk
                </span>
                <Clock
                  className="h-4 w-4 text-amber-500"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-2xl font-semibold text-amber-800">
                {kpis.atRisk}
              </p>
            </div>

            <div className="rounded-xl border border-purple-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-purple-700">
                  On Hold
                </span>
                <PauseCircle
                  className="h-4 w-4 text-purple-500"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-2xl font-semibold text-purple-700">
                {kpis.onHold}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-emerald-700">
                  Delivered
                </span>
                <CheckCircle2
                  className="h-4 w-4 text-emerald-500"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-2xl font-semibold text-emerald-700">
                {kpis.delivered}
              </p>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="stage-filter"
                    className="text-xs font-medium uppercase tracking-wide text-slate-500"
                  >
                    Stage
                  </label>
                  <select
                    id="stage-filter"
                    value={stageFilter}
                    onChange={(e) =>
                      setStageFilter(e.target.value as "ALL" | OrderStage)
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-800 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
                  >
                    <option value="ALL">All Stages</option>
                    {ORDER_STAGES.map((stage) => (
                      <option key={stage} value={stage}>
                        {STAGE_LABELS[stage]}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  role="group"
                  aria-label="Filter by status flag"
                  className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                >
                  {(
                    [
                      { key: "all", label: "All" },
                      { key: "late", label: "Late" },
                      { key: "at_risk", label: "At Risk" },
                    ] as const
                  ).map(({ key, label }) => {
                    const active = flagFilter === key;
                    let activeClass = "bg-white text-slate-900 shadow-sm";
                    if (active && key === "late") {
                      activeClass = "bg-red-600 text-white shadow-sm";
                    } else if (active && key === "at_risk") {
                      activeClass = "bg-amber-500 text-white shadow-sm";
                    }

                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFlagFilter(key)}
                        className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                          active
                            ? activeClass
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2 lg:w-80">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search reference, name, or email..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-200"
                  />
                </div>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setStageFilter("ALL");
                      setFlagFilter("all");
                      setSearchQuery("");
                    }}
                    className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <p className="text-sm font-medium text-slate-700">
                Showing{" "}
                <span className="font-semibold text-slate-900">
                  {filteredOrders.length}
                </span>{" "}
                of {orders.length} orders
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Reference
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Customer
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Service
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Stage
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Due Date
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-12 text-center text-sm text-slate-500"
                      >
                        {error
                          ? "Fix the database connection above to view orders."
                          : "No orders match the current filters."}
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((order) => {
                      const statusMeta = getStatusFlagMeta(order);
                      return (
                        <tr
                          key={order.id}
                          className="transition hover:bg-slate-50"
                        >
                          <td className="whitespace-nowrap px-4 py-3.5">
                            <div className="flex items-center gap-2">
                              <Link
                                href={`/orders/${order.reference}`}
                                className="font-mono font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                              >
                                {order.reference}
                              </Link>
                              {order.possibleDuplicate && (
                                <span
                                  title="Matches another order's email, service, and received date"
                                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200"
                                >
                                  <AlertTriangle
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Duplicate?
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="font-medium text-slate-900">
                              {order.customerName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {order.email}
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-slate-700">
                            {SERVICE_LABELS[order.service]}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${getStageBadgeClass(
                                order.stage
                              )}`}
                            >
                              {STAGE_LABELS[order.stage]}
                            </span>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5">
                            <div className="font-mono text-xs font-medium text-slate-900">
                              {order.dueDate}
                            </div>
                            <div className="text-xs text-slate-500">
                              {formatDueDelta(order.stage, order.daysUntilDue)}
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-right">
                            <Link
                              href={`/orders/${order.reference}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                            >
                              Manage
                              <ArrowRight
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </Link>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
