import { describe, expect, it } from "vitest";
import rawOrders from "../data/orders.json";
import {
  LEGACY_MISSING_HOLD_REASON,
  type OrderStage,
  type ServiceType,
} from "@/lib/config";
import {
  addWorkingDays,
  computeOrderStatus,
  formatUTCDate,
  isWorkingDay,
  parseUTCDate,
  workingDaysBetween,
} from "@/lib/dates";
import { validateTransition, type TransitionPayload } from "@/lib/transitions";
import { getTopTenQueue, rankOpenOrders } from "@/lib/triage";

const TODAY = "2027-01-11"; // Monday 11 January 2027

interface SeedOrderRecord {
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
}

const seedOrders = (rawOrders as SeedOrderRecord[]).map((order) => ({
  ...order,
  // Mirror seed.ts handling for legacy ON_HOLD record missing holdReason
  holdReason:
    order.stage === "ON_HOLD" && !order.holdReason
      ? LEGACY_MISSING_HOLD_REASON
      : order.holdReason,
}));

const getOrder = (reference: string) => {
  const found = seedOrders.find((o) => o.reference === reference);
  if (!found) {
    throw new Error(`Missing fixture order ${reference}`);
  }
  return found;
};

describe("Working-day date math", () => {
  it("treats Monday–Friday as working days and excludes weekends in UTC", () => {
    expect(isWorkingDay("2027-01-08")).toBe(true); // Friday
    expect(isWorkingDay("2027-01-09")).toBe(false); // Saturday
    expect(isWorkingDay("2027-01-10")).toBe(false); // Sunday
    expect(isWorkingDay("2027-01-11")).toBe(true); // Monday
  });

  it("skips weekends when adding working days (Fri 2027-01-08 + 3 wd = Wed 2027-01-13)", () => {
    const due = addWorkingDays("2027-01-08", 3);
    expect(formatUTCDate(due)).toBe("2027-01-13");
  });

  it("counts Day 1 strictly as the first working day after receivedOn", () => {
    // Thu 2027-01-07 + 1 working day = Fri 2027-01-08
    expect(formatUTCDate(addWorkingDays("2027-01-07", 1))).toBe("2027-01-08");
    // Sat 2027-01-02 (weekend) + 10 working days = Fri 2027-01-15
    expect(formatUTCDate(addWorkingDays("2027-01-02", 10))).toBe("2027-01-15");
  });

  it("computes signed working-day deltas accurately", () => {
    expect(workingDaysBetween("2027-01-11", "2027-01-11")).toBe(0);
    expect(workingDaysBetween("2027-01-08", "2027-01-11")).toBe(1);
    expect(workingDaysBetween("2027-01-11", "2027-01-08")).toBe(-1);
    expect(workingDaysBetween("2027-01-11", "2027-01-13")).toBe(2);
  });

  it("parses YYYY-MM-DD at UTC midnight and rejects invalid calendar dates", () => {
    expect(parseUTCDate("2027-01-11").toISOString()).toBe(
      "2027-01-11T00:00:00.000Z"
    );
    expect(() => parseUTCDate("2027-02-30")).toThrow();
    expect(() => parseUTCDate("11-01-2027")).toThrow();
  });
});

describe("Order SLA status flags against APP_TODAY = 2027-01-11", () => {
  it("flags overdue open orders as Late and not At Risk", () => {
    const status = computeOrderStatus(getOrder("PT-1001"), TODAY);
    expect(formatUTCDate(status.dueDate)).toBe("2027-01-07");
    expect(status.daysUntilDue).toBe(-2);
    expect(status.isLate).toBe(true);
    expect(status.isAtRisk).toBe(false);
  });

  it("flags orders due today or in 1–2 working days as At Risk and not Late", () => {
    const dueToday = computeOrderStatus(getOrder("PT-1002"), TODAY);
    expect(formatUTCDate(dueToday.dueDate)).toBe("2027-01-11");
    expect(dueToday.daysUntilDue).toBe(0);
    expect(dueToday.isLate).toBe(false);
    expect(dueToday.isAtRisk).toBe(true);

    const dueTomorrow = computeOrderStatus(getOrder("PT-1003"), TODAY);
    expect(formatUTCDate(dueTomorrow.dueDate)).toBe("2027-01-12");
    expect(dueTomorrow.daysUntilDue).toBe(1);
    expect(dueTomorrow.isLate).toBe(false);
    expect(dueTomorrow.isAtRisk).toBe(true);
  });

  it("leaves orders with more than 2 working days remaining neither Late nor At Risk", () => {
    const onTrack = computeOrderStatus(getOrder("PT-1006"), TODAY);
    expect(formatUTCDate(onTrack.dueDate)).toBe("2027-01-15");
    expect(onTrack.daysUntilDue).toBe(4);
    expect(onTrack.isLate).toBe(false);
    expect(onTrack.isAtRisk).toBe(false);
  });

  it("never flags DELIVERED orders like PT-1005 as Late or At Risk", () => {
    const delivered = computeOrderStatus(getOrder("PT-1005"), TODAY);
    expect(delivered.daysUntilDue).toBeLessThan(0);
    expect(delivered.isLate).toBe(false);
    expect(delivered.isAtRisk).toBe(false);
  });
});

describe("Workflow stage transitions and hold rules", () => {
  it("advances one linear step forward at a time", () => {
    const result = validateTransition(
      { stage: "RECEIVED", heldFrom: null, holdReason: null },
      { action: "ADVANCE" }
    );
    expect(result).toEqual({
      ok: true,
      action: "ADVANCE",
      fromStage: "RECEIVED",
      toStage: "DOCS_CHECKED",
      heldFrom: null,
      holdReason: null,
      reason: null,
    });
  });

  it("rejects advancing a DELIVERED order with HTTP 409", () => {
    const result = validateTransition(
      { stage: "DELIVERED", heldFrom: null, holdReason: null },
      { action: "ADVANCE" }
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.error).toMatch(/DELIVERED/i);
    }
  });

  it("rejects advancing while ON_HOLD with HTTP 409", () => {
    const result = validateTransition(
      { stage: "ON_HOLD", heldFrom: "RECEIVED", holdReason: "Passport blurry" },
      { action: "ADVANCE" }
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.error).toMatch(/ON_HOLD/i);
    }
  });

  it("rejects unknown transition actions with HTTP 400", () => {
    const invalidPayload = {
      action: "SKIP_TO_END",
    } as unknown as TransitionPayload;
    const result = validateTransition(
      { stage: "RECEIVED", heldFrom: null, holdReason: null },
      invalidPayload
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
    }
  });

  it("rejects putting a DELIVERED order on hold with HTTP 409", () => {
    const result = validateTransition(
      { stage: "DELIVERED", heldFrom: null, holdReason: null },
      { action: "HOLD", reason: "Customer called" }
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
    }
  });

  it("rejects empty or whitespace-only hold reasons with HTTP 400", () => {
    for (const reason of [undefined, "", "   \t\n  "]) {
      const result = validateTransition(
        { stage: "DOCS_CHECKED", heldFrom: null, holdReason: null },
        { action: "HOLD", reason }
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.status).toBe(400);
        expect(result.error).toMatch(/reason/i);
      }
    }
  });

  it("saves heldFrom on HOLD and restores it cleanly on RESUME", () => {
    const held = validateTransition(
      { stage: "DOCS_CHECKED", heldFrom: null, holdReason: null },
      { action: "HOLD", reason: "  Missing wet-ink signature  " }
    );
    expect(held).toEqual({
      ok: true,
      action: "HOLD",
      fromStage: "DOCS_CHECKED",
      toStage: "ON_HOLD",
      heldFrom: "DOCS_CHECKED",
      holdReason: "Missing wet-ink signature",
      reason: "Missing wet-ink signature",
    });

    const resumed = validateTransition(
      {
        stage: "ON_HOLD",
        heldFrom: "DOCS_CHECKED",
        holdReason: "Missing wet-ink signature",
      },
      { action: "RESUME" }
    );
    expect(resumed).toEqual({
      ok: true,
      action: "RESUME",
      fromStage: "ON_HOLD",
      toStage: "DOCS_CHECKED",
      heldFrom: null,
      holdReason: null,
      reason: null,
    });
  });

  it("rejects RESUME when an order is not ON_HOLD or lacks heldFrom", () => {
    const notHeld = validateTransition(
      { stage: "SUBMITTED", heldFrom: null, holdReason: null },
      { action: "RESUME" }
    );
    expect(notHeld.ok).toBe(false);
    if (!notHeld.ok) {
      expect(notHeld.status).toBe(409);
    }

    const missingOrigin = validateTransition(
      { stage: "ON_HOLD", heldFrom: null, holdReason: "Legacy hold" },
      { action: "RESUME" }
    );
    expect(missingOrigin.ok).toBe(false);
    if (!missingOrigin.ok) {
      expect(missingOrigin.status).toBe(409);
    }
  });
});

describe("Triage ranking (9 am Top 10 Queue)", () => {
  it("excludes DELIVERED orders and caps getTopTenQueue at 10 items", () => {
    const ranked = rankOpenOrders(seedOrders, TODAY);
    expect(ranked.some((r) => r.order.reference === "PT-1005")).toBe(false);
    expect(ranked).toHaveLength(11);

    const top10 = getTopTenQueue(seedOrders, TODAY);
    expect(top10).toHaveLength(10);
    expect(top10[0].rank).toBe(1);
    expect(top10[9].rank).toBe(10);
  });

  it("flags PT-1009 (legacy missing hold reason) as Unblock / Escalate without the hold penalty", () => {
    const ranked = rankOpenOrders(seedOrders, TODAY);
    const pt1009 = ranked.find((r) => r.order.reference === "PT-1009");
    expect(pt1009).toBeDefined();
    expect(pt1009?.needsEscalation).toBe(true);
    expect(pt1009?.topReason).toBe("Unblock / Escalate");
    expect(pt1009?.breakdown.holdAdjustment).toBe(0);
  });

  it("applies the -25 hold penalty to documented non-escalated holds and ranks late actionable orders ahead of on-track orders", () => {
    const ranked = rankOpenOrders(seedOrders, TODAY);
    const findRank = (ref: string) =>
      ranked.find((r) => r.order.reference === ref);

    const pt1001 = findRank("PT-1001"); // Late actionable
    const pt1012 = findRank("PT-1012"); // Late actionable
    const pt1010 = findRank("PT-1010"); // Late actionable
    const pt1006 = findRank("PT-1006"); // On track
    const pt1004 = findRank("PT-1004"); // Documented ON_HOLD, not overdue

    expect(pt1004?.breakdown.holdAdjustment).toBe(-25);
    expect(pt1004?.needsEscalation).toBe(false);

    expect(pt1001!.rank).toBeLessThan(pt1006!.rank);
    expect(pt1012!.rank).toBeLessThan(pt1006!.rank);
    expect(pt1010!.rank).toBeLessThan(pt1006!.rank);
    expect(pt1006!.rank).toBeLessThan(pt1004!.rank);
  });
});
