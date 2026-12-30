export const APP_TODAY: string = process.env.APP_TODAY || "2027-01-11";

export const LEGACY_MISSING_HOLD_REASON =
  "Reason not recorded (legacy import)";

export const SERVICE_TYPES = [
  "POLICE_CERT",
  "APOSTILLE",
  "FINGERPRINT",
] as const;

export type ServiceType = (typeof SERVICE_TYPES)[number];

export const ORDER_STAGES = [
  "RECEIVED",
  "DOCS_CHECKED",
  "SUBMITTED",
  "ISSUED",
  "DELIVERED",
  "ON_HOLD",
] as const;

export type OrderStage = (typeof ORDER_STAGES)[number];

export const SERVICE_TARGETS = {
  POLICE_CERT: 10,
  APOSTILLE: 7,
  FINGERPRINT: 3,
} as const satisfies Record<ServiceType, number>;
