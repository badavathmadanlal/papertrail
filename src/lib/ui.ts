import type { OrderStage, ServiceType } from "./config";

export interface OrderListItem {
  id: string;
  reference: string;
  customerName: string;
  email: string;
  service: ServiceType;
  receivedOn: string;
  stage: OrderStage;
  stageSince: string;
  neededBy: string | null;
  heldFrom: OrderStage | null;
  holdReason: string | null;
  possibleDuplicate: boolean;
  createdAt: string;
  updatedAt: string;
  dueDate: string;
  daysUntilDue: number;
  isLate: boolean;
  isAtRisk: boolean;
  daysInStage: number;
  triageScore: number | null;
  triageReasons: string[];
  triageTopReason: string | null;
  triageRank: number | null;
  needsEscalation: boolean;
}

export interface OrdersApiResponse {
  today: string;
  orders: OrderListItem[];
  top10: OrderListItem[];
}

export interface AuditLogEntry {
  id: string;
  orderId: string;
  actor: string;
  action: string;
  fromStage: OrderStage | null;
  toStage: OrderStage | null;
  reason: string | null;
  createdAt: string;
}

export interface OrderDetailResponse {
  today: string;
  id: string;
  reference: string;
  customerName: string;
  email: string;
  service: ServiceType;
  receivedOn: string;
  stage: OrderStage;
  stageSince: string;
  neededBy: string | null;
  heldFrom: OrderStage | null;
  holdReason: string | null;
  possibleDuplicate: boolean;
  createdAt: string;
  updatedAt: string;
  dueDate: string;
  daysUntilDue: number;
  isLate: boolean;
  isAtRisk: boolean;
  daysInStage: number;
  history: AuditLogEntry[];
}

export interface CustomerStatusResponse {
  reference: string;
  serviceLabel: string;
  plainStatusLabel: string;
  progressStep: number;
  isOnHold: boolean;
  customerSafeMessage: string;
  dueDateEstimate: string;
}

export const SERVICE_LABELS: Record<ServiceType, string> = {
  POLICE_CERT: "Police Certificate",
  APOSTILLE: "Apostille",
  FINGERPRINT: "Fingerprint",
};

export const STAGE_LABELS: Record<OrderStage, string> = {
  RECEIVED: "Received",
  DOCS_CHECKED: "Docs Checked",
  SUBMITTED: "Submitted",
  ISSUED: "Issued",
  DELIVERED: "Delivered",
  ON_HOLD: "On Hold",
};

export function getStageBadgeClass(stage: OrderStage): string {
  switch (stage) {
    case "RECEIVED":
      return "bg-slate-100 text-slate-700 ring-slate-300";
    case "DOCS_CHECKED":
      return "bg-blue-50 text-blue-700 ring-blue-200";
    case "SUBMITTED":
      return "bg-indigo-50 text-indigo-700 ring-indigo-200";
    case "ISSUED":
      return "bg-sky-50 text-sky-700 ring-sky-200";
    case "DELIVERED":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    case "ON_HOLD":
      return "bg-purple-50 text-purple-700 ring-purple-200";
  }
}

export type StatusFlagKey = "LATE" | "AT_RISK" | "DELIVERED" | "ON_TRACK";

export interface StatusFlagMeta {
  key: StatusFlagKey;
  label: string;
  badgeClass: string;
}

export function getStatusFlagMeta(order: {
  stage: OrderStage;
  isLate: boolean;
  isAtRisk: boolean;
}): StatusFlagMeta {
  if (order.stage === "DELIVERED") {
    return {
      key: "DELIVERED",
      label: "Delivered",
      badgeClass: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    };
  }
  if (order.isLate) {
    return {
      key: "LATE",
      label: "Late",
      badgeClass: "bg-red-50 text-red-700 ring-red-200",
    };
  }
  if (order.isAtRisk) {
    return {
      key: "AT_RISK",
      label: "At Risk",
      badgeClass: "bg-amber-50 text-amber-800 ring-amber-200",
    };
  }
  return {
    key: "ON_TRACK",
    label: "On Track",
    badgeClass: "bg-blue-50 text-blue-700 ring-blue-200",
  };
}

export function formatShortDateHeader(dateStr: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!parts) return dateStr;
  const dt = new Date(
    Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]))
  );
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function formatAuditTimestamp(isoString: string): string {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return isoString;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(dt) + " UTC";
}

export function formatDueDelta(
  stage: OrderStage,
  daysUntilDue: number
): string {
  if (stage === "DELIVERED") return "Completed";
  if (daysUntilDue < 0) {
    const abs = Math.abs(daysUntilDue);
    return `${abs} wd overdue`;
  }
  if (daysUntilDue === 0) return "Due today";
  return `${daysUntilDue} wd left`;
}
