import {
  APP_TODAY,
  SERVICE_TARGETS,
  type OrderStage,
  type ServiceType,
} from "./config";

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface OrderDateInput {
  service: ServiceType;
  receivedOn: Date | string;
  stage: OrderStage;
  stageSince: Date | string;
}

export interface OrderStatus {
  dueDate: Date;
  daysUntilDue: number;
  isLate: boolean;
  isAtRisk: boolean;
  daysInStage: number;
}

/**
 * Parses a YYYY-MM-DD string strictly as a UTC midnight Date.
 * Throws if the format or calendar date is invalid.
 */
export function parseUTCDate(dateStr: string): Date {
  if (!DATE_ONLY_PATTERN.test(dateStr)) {
    throw new Error(
      `Invalid date string "${dateStr}". Expected YYYY-MM-DD format.`
    );
  }

  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || formatUTCDate(parsed) !== dateStr) {
    throw new Error(`Invalid calendar date "${dateStr}".`);
  }

  return parsed;
}

/**
 * Normalizes a Date or YYYY-MM-DD string to UTC midnight.
 */
export function toUTCDate(input: Date | string): Date {
  if (typeof input === "string") {
    return parseUTCDate(input);
  }

  if (Number.isNaN(input.getTime())) {
    throw new Error("Invalid Date instance.");
  }

  return new Date(
    Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate())
  );
}

/**
 * Formats a Date (using its UTC components) as YYYY-MM-DD.
 */
export function formatUTCDate(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns true for Monday through Friday (UTC day 1–5).
 * Public holidays are intentionally ignored.
 */
export function isWorkingDay(date: Date | string): boolean {
  const normalized = toUTCDate(date);
  const utcDay = normalized.getUTCDay();
  return utcDay >= 1 && utcDay <= 5;
}

/**
 * Adds a non-negative integer number of working days (Mon–Fri) in UTC.
 * Day 1 is strictly the first working day AFTER startDate.
 */
export function addWorkingDays(startDate: Date | string, days: number): Date {
  if (!Number.isInteger(days) || days < 0) {
    throw new Error(
      `Working days to add must be a non-negative integer, received ${days}.`
    );
  }

  const cursor = toUTCDate(startDate);
  let remaining = days;

  while (remaining > 0) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (isWorkingDay(cursor)) {
      remaining -= 1;
    }
  }

  return cursor;
}

/**
 * Returns the signed working-day delta from fromDate to toDate:
 * - positive if toDate is after fromDate
 * - 0 if they fall on the same UTC date (or have no working days between them)
 * - negative if toDate is before fromDate
 */
export function workingDaysBetween(
  fromDate: Date | string,
  toDate: Date | string
): number {
  const start = toUTCDate(fromDate);
  const end = toUTCDate(toDate);

  const startTime = start.getTime();
  const endTime = end.getTime();

  if (startTime === endTime) {
    return 0;
  }

  const sign = endTime > startTime ? 1 : -1;
  const cursor = new Date(sign === 1 ? startTime : endTime);
  const targetTime = sign === 1 ? endTime : startTime;

  let count = 0;
  while (cursor.getTime() < targetTime) {
    cursor.setTime(cursor.getTime() + MS_PER_DAY);
    if (isWorkingDay(cursor)) {
      count += 1;
    }
  }

  return count === 0 ? 0 : sign * count;
}

/**
 * Computes SLA due date and status metrics for an order relative to todayStr.
 */
export function computeOrderStatus(
  order: OrderDateInput,
  todayStr: string = APP_TODAY
): OrderStatus {
  const today = parseUTCDate(todayStr);
  const targetDays = SERVICE_TARGETS[order.service];
  const dueDate = addWorkingDays(order.receivedOn, targetDays);
  const daysUntilDue = workingDaysBetween(today, dueDate);

  const isDelivered = order.stage === "DELIVERED";
  const isLate = !isDelivered && dueDate.getTime() < today.getTime();
  const isAtRisk =
    !isDelivered && !isLate && daysUntilDue >= 0 && daysUntilDue <= 2;

  const daysInStage = Math.max(0, workingDaysBetween(order.stageSince, today));

  return {
    dueDate,
    daysUntilDue,
    isLate,
    isAtRisk,
    daysInStage,
  };
}
