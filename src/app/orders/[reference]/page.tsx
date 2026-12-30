"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  History,
  PauseCircle,
  PlayCircle,
  User,
} from "lucide-react";
import { getNextStage } from "@/lib/transitions";
import {
  SERVICE_LABELS,
  STAGE_LABELS,
  formatAuditTimestamp,
  formatDueDelta,
  getStageBadgeClass,
  getStatusFlagMeta,
  type OrderDetailResponse,
} from "@/lib/ui";

function OrderDetailSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-5 w-36 rounded bg-slate-200" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="h-72 rounded-xl border border-slate-200 bg-white lg:col-span-2" />
        <div className="h-72 rounded-xl border border-slate-200 bg-white" />
      </div>
      <div className="h-64 rounded-xl border border-slate-200 bg-white" />
    </div>
  );
}

function OrderDetailContent() {
  const params = useParams<{ reference: string }>();
  const rawReference = Array.isArray(params.reference)
    ? params.reference[0]
    : params.reference;
  const reference = rawReference
    ? decodeURIComponent(rawReference).trim().toUpperCase()
    : "";

  const [order, setOrder] = useState<OrderDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [actor, setActor] = useState("");
  const [holdReason, setHoldReason] = useState("");
  const [submitting, setSubmitting] = useState<
    null | "ADVANCE" | "HOLD" | "RESUME"
  >(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const loadOrder = useCallback(async () => {
    if (!reference) return;
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(
        `/api/orders/${encodeURIComponent(reference)}`,
        { cache: "no-store" }
      );
      const data = (await response.json()) as
        | OrderDetailResponse
        | { error?: string };

      if (!response.ok || !("reference" in data)) {
        throw new Error(
          ("error" in data && data.error) || `Order "${reference}" not found.`
        );
      }

      setOrder(data);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Unable to load order details."
      );
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }, [reference]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const submitTransition = async (
    action: "ADVANCE" | "HOLD" | "RESUME",
    reason?: string
  ) => {
    if (!order) return;
    setActionError(null);
    setActionSuccess(null);

    const trimmedActor = actor.trim();
    if (trimmedActor.length < 2) {
      setActionError(
        "Please enter your name (at least 2 characters) before making a change."
      );
      return;
    }

    setSubmitting(action);
    try {
      const response = await fetch(
        `/api/orders/${encodeURIComponent(order.reference)}/transition`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            actor: trimmedActor,
            reason,
          }),
        }
      );

      const data = (await response.json()) as
        | OrderDetailResponse
        | { error?: string };

      if (!response.ok || !("reference" in data)) {
        setActionError(
          ("error" in data && data.error) ||
            `Transition rejected (HTTP ${response.status}).`
        );
        return;
      }

      setOrder(data);
      if (action === "HOLD") {
        setHoldReason("");
        setActionSuccess("Order placed on hold and logged in audit history.");
      } else if (action === "RESUME") {
        setActionSuccess(
          `Order resumed to ${STAGE_LABELS[data.stage]} and logged in audit history.`
        );
      } else {
        setActionSuccess(
          `Order advanced to ${STAGE_LABELS[data.stage]} and logged in audit history.`
        );
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Network error while submitting transition."
      );
    } finally {
      setSubmitting(null);
    }
  };

  if (loading) {
    return <OrderDetailSkeleton />;
  }

  if (loadError || !order) {
    return (
      <div className="space-y-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Operations
        </Link>

        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
        >
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Unable to load order</p>
            <p className="mt-1">{loadError ?? "Order not found."}</p>
          </div>
        </div>
      </div>
    );
  }

  const statusMeta = getStatusFlagMeta(order);
  const nextStage = getNextStage(order.stage);
  const isHold = order.stage === "ON_HOLD";
  const isDelivered = order.stage === "DELIVERED";
  const canAdvance = !isHold && !isDelivered && nextStage !== null;
  const canHold = !isHold && !isDelivered;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Operations
        </Link>
        <Link
          href="/triage"
          className="text-sm font-medium text-slate-600 transition hover:text-slate-900"
        >
          View Top 10 Queue →
        </Link>
      </div>

      {order.possibleDuplicate && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Possible duplicate order detected</p>
            <p className="mt-0.5 text-amber-800">
              Another record shares the same normalized email, service type, and
              received date. Verify before submitting to an external authority.
            </p>
          </div>
        </div>
      )}

      {isHold && (
        <div className="flex items-start gap-3 rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-sm text-purple-900">
          <PauseCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-purple-600"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">
              Order is currently ON HOLD
              {order.heldFrom
                ? ` (paused from ${STAGE_LABELS[order.heldFrom]})`
                : ""}
            </p>
            <p className="mt-0.5 text-purple-800">
              Reason: {order.holdReason || "No reason recorded"}
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-mono text-2xl font-bold tracking-tight text-slate-900">
                  {order.reference}
                </h1>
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
              </div>
              <p className="mt-2 text-base font-medium text-slate-800">
                {order.customerName}
              </p>
              <p className="text-sm text-slate-500">{order.email}</p>
            </div>

            <div className="rounded-lg bg-slate-50 px-3 py-2 text-right ring-1 ring-inset ring-slate-200">
              <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Service
              </span>
              <span className="text-sm font-semibold text-slate-900">
                {SERVICE_LABELS[order.service]}
              </span>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Due Date
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {order.dueDate}
              </dd>
              <dd className="text-xs text-slate-500">
                {formatDueDelta(order.stage, order.daysUntilDue)}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Days in Stage
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {order.daysInStage} working{" "}
                {order.daysInStage === 1 ? "day" : "days"}
              </dd>
              <dd className="text-xs text-slate-500">
                Since {order.stageSince}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Needed By
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {order.neededBy ?? "—"}
              </dd>
              <dd className="text-xs text-slate-500">
                {order.neededBy ? "Customer deadline" : "None specified"}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Received On
              </dt>
              <dd className="mt-1 font-mono text-sm text-slate-800">
                {order.receivedOn}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Current Stage
              </dt>
              <dd className="mt-1 text-sm font-medium text-slate-800">
                {STAGE_LABELS[order.stage]}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Held From
              </dt>
              <dd className="mt-1 text-sm text-slate-800">
                {order.heldFrom ? STAGE_LABELS[order.heldFrom] : "—"}
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Workflow Actions
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Every transition is validated server-side and recorded in the audit
            log.
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="actor-name"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Your Name (actor) <span className="text-red-500">*</span>
              </label>
              <input
                id="actor-name"
                type="text"
                value={actor}
                onChange={(e) => setActor(e.target.value)}
                placeholder="Asha Ops"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-200"
              />
            </div>

            {actionError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                  aria-hidden="true"
                />
                <span>{actionError}</span>
              </div>
            )}

            {actionSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <span>{actionSuccess}</span>
              </div>
            )}

            {isHold ? (
              <button
                type="button"
                disabled={submitting !== null || !order.heldFrom}
                onClick={() => void submitTransition("RESUME")}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-purple-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
                {submitting === "RESUME"
                  ? "Resuming..."
                  : `Resume to ${
                      order.heldFrom ? STAGE_LABELS[order.heldFrom] : "Previous"
                    }`}
              </button>
            ) : (
              <button
                type="button"
                disabled={!canAdvance || submitting !== null}
                onClick={() => void submitTransition("ADVANCE")}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
                {isDelivered
                  ? "Already Delivered"
                  : submitting === "ADVANCE"
                    ? "Advancing..."
                    : `Advance to ${
                        nextStage ? STAGE_LABELS[nextStage] : "Next Stage"
                      }`}
              </button>
            )}

            <div className="border-t border-slate-100 pt-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitTransition("HOLD", holdReason);
                }}
                className="space-y-2.5"
              >
                <label
                  htmlFor="hold-reason"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Put on Hold Reason
                </label>
                <textarea
                  id="hold-reason"
                  rows={2}
                  value={holdReason}
                  onChange={(e) => setHoldReason(e.target.value)}
                  disabled={!canHold || submitting !== null}
                  placeholder="e.g. Missing signed authorization page"
                  className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-200 disabled:cursor-not-allowed disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={!canHold || submitting !== null}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-purple-300 bg-purple-50 px-4 py-2 text-sm font-semibold text-purple-800 transition hover:bg-purple-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <PauseCircle className="h-4 w-4" aria-hidden="true" />
                  {submitting === "HOLD" ? "Placing on hold..." : "Put on Hold"}
                </button>
              </form>
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
          <History className="h-5 w-5 text-slate-500" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">
            Audit History
          </h2>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
            {order.history.length}
          </span>
        </div>

        {order.history.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            No audit events recorded yet.
          </p>
        ) : (
          <ol className="mt-5 space-y-5 border-l-2 border-slate-200 pl-5">
            {order.history.map((entry) => (
              <li key={entry.id} className="relative">
                <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-slate-900 ring-1 ring-slate-300" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-white">
                      {entry.action}
                    </span>
                    <span className="text-sm font-medium text-slate-800">
                      {entry.fromStage ? STAGE_LABELS[entry.fromStage] : "Start"}{" "}
                      → {entry.toStage ? STAGE_LABELS[entry.toStage] : "—"}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-slate-500">
                    {formatAuditTimestamp(entry.createdAt)}
                  </span>
                </div>

                {entry.reason && (
                  <p className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                    {entry.reason}
                  </p>
                )}

                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  {entry.actor}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export default function OrderDetailPage() {
  return (
    <Suspense fallback={<OrderDetailSkeleton />}>
      <OrderDetailContent />
    </Suspense>
  );
}
