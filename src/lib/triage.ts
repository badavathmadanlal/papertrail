import {
  APP_TODAY,
  LEGACY_MISSING_HOLD_REASON,
  type OrderStage,
  type ServiceType,
} from "./config";
import {
  computeOrderStatus,
  parseUTCDate,
  workingDaysBetween,
  type OrderStatus,
} from "./dates";

export interface TriageOrderInput {
  reference: string;
  customerName: string;
  service: ServiceType;
  receivedOn: Date | string;
  stage: OrderStage;
  stageSince: Date | string;
  neededBy: Date | string | null;
  heldFrom: OrderStage | null;
  holdReason: string | null;
  possibleDuplicate?: boolean;
}

export interface ScoreBreakdown {
  baseUrgency: number;
  customerDeadline: number;
  stageAging: number;
  holdAdjustment: number;
}

export interface RankedOrder<T extends TriageOrderInput = TriageOrderInput> {
  order: T;
  status: OrderStatus;
  score: number;
  rank: number;
  topReason: string;
  reasons: string[];
  needsEscalation: boolean;
  daysUntilNeededBy: number | null;
  breakdown: ScoreBreakdown;
}

function isMissingHoldReason(reason: string | null): boolean {
  if (!reason) {
    return true;
  }
  const trimmed = reason.trim();
  return trimmed.length === 0 || trimmed === LEGACY_MISSING_HOLD_REASON;
}

/**
 * Ranks all non-DELIVERED orders for the 9 am Top 10 operational queue
 * using transparent, deterministic priority scoring.
 */
export function rankOpenOrders<T extends TriageOrderInput>(
  orders: readonly T[],
  todayStr: string = APP_TODAY
): RankedOrder<T>[] {
  const today = parseUTCDate(todayStr);

  const scored: Omit<RankedOrder<T>, "rank">[] = [];

  for (const order of orders) {
    if (order.stage === "DELIVERED") {
      continue;
    }

    const status = computeOrderStatus(order, todayStr);
    const reasons: string[] = [];

    let baseUrgency = 0;
    let customerDeadline = 0;
    let stageAging = 0;
    let holdAdjustment = 0;
    let needsEscalation = false;

    const overdueDays = status.isLate ? Math.abs(status.daysUntilDue) : 0;

    // Base urgency scoring
    if (status.isLate) {
      baseUrgency = 100 + 15 * overdueDays;
      reasons.push(
        overdueDays === 1
          ? "Overdue by 1 working day"
          : `Overdue by ${overdueDays} working days`
      );
    } else if (status.daysUntilDue === 0) {
      baseUrgency = 80;
      reasons.push("Due today");
    } else if (status.isAtRisk) {
      baseUrgency = 50;
      reasons.push(
        status.daysUntilDue === 1
          ? "At risk: due in 1 working day"
          : `At risk: due in ${status.daysUntilDue} working days`
      );
    }

    // Customer deadline risk
    let daysUntilNeededBy: number | null = null;
    if (order.neededBy !== null) {
      daysUntilNeededBy = workingDaysBetween(today, order.neededBy);
      if (daysUntilNeededBy <= 3) {
        customerDeadline = 40;
        if (daysUntilNeededBy < 0) {
          reasons.push(
            `Customer deadline passed (${Math.abs(daysUntilNeededBy)} wd ago)`
          );
        } else if (daysUntilNeededBy === 0) {
          reasons.push("Customer deadline is today");
        } else {
          reasons.push(
            daysUntilNeededBy === 1
              ? "Customer deadline in 1 working day"
              : `Customer deadline in ${daysUntilNeededBy} working days`
          );
        }
      }
    }

    // Stage aging penalty
    if (status.daysInStage >= 3) {
      stageAging = 20;
      reasons.push(`Aging: ${status.daysInStage} working days in stage`);
    }

    // Hold penalty / escalation rule
    if (order.stage === "ON_HOLD") {
      const missingReason = isMissingHoldReason(order.holdReason);
      const severelyOverdue = overdueDays > 3;

      if (missingReason || severelyOverdue) {
        needsEscalation = true;
        reasons.unshift("Unblock / Escalate");
      } else {
        holdAdjustment = -25;
        reasons.push(`On hold: ${order.holdReason?.trim()}`);
      }
    }

    if (order.possibleDuplicate) {
      reasons.push("Possible duplicate");
    }

    if (reasons.length === 0) {
      reasons.push("On track");
    }

    const score =
      baseUrgency + customerDeadline + stageAging + holdAdjustment;

    scored.push({
      order,
      status,
      score,
      topReason: reasons[0],
      reasons,
      needsEscalation,
      daysUntilNeededBy,
      breakdown: {
        baseUrgency,
        customerDeadline,
        stageAging,
        holdAdjustment,
      },
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    if (a.status.daysUntilDue !== b.status.daysUntilDue) {
      return a.status.daysUntilDue - b.status.daysUntilDue;
    }
    if (b.status.daysInStage !== a.status.daysInStage) {
      return b.status.daysInStage - a.status.daysInStage;
    }
    return a.order.reference.localeCompare(b.order.reference);
  });

  return scored.map((item, index) => ({
    ...item,
    rank: index + 1,
  }));
}

/**
 * Convenience helper returning the top 10 prioritized open orders.
 */
export function getTopTenQueue<T extends TriageOrderInput>(
  orders: readonly T[],
  todayStr: string = APP_TODAY
): RankedOrder<T>[] {
  return rankOpenOrders(orders, todayStr).slice(0, 10);
}
