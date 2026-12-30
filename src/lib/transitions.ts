import type { OrderStage } from "./config";

export const STAGE_ORDER = [
  "RECEIVED",
  "DOCS_CHECKED",
  "SUBMITTED",
  "ISSUED",
  "DELIVERED",
] as const satisfies readonly OrderStage[];

export type LinearOrderStage = (typeof STAGE_ORDER)[number];

export const TRANSITION_ACTIONS = ["ADVANCE", "HOLD", "RESUME"] as const;

export type TransitionAction = (typeof TRANSITION_ACTIONS)[number];

export interface TransitionOrderState {
  stage: OrderStage;
  heldFrom: OrderStage | null;
  holdReason: string | null;
}

export type TransitionPayload =
  | {
      action: "ADVANCE";
      reason?: string | null;
    }
  | {
      action: "HOLD";
      reason?: string | null;
    }
  | {
      action: "RESUME";
      reason?: string | null;
    };

export interface TransitionSuccess {
  ok: true;
  action: TransitionAction;
  fromStage: OrderStage;
  toStage: OrderStage;
  heldFrom: OrderStage | null;
  holdReason: string | null;
  reason: string | null;
}

export interface TransitionFailure {
  ok: false;
  status: 400 | 409;
  error: string;
}

export type TransitionResult = TransitionSuccess | TransitionFailure;

/**
 * Returns the next sequential stage in STAGE_ORDER, or null if the stage
 * is DELIVERED or not part of the linear workflow (e.g. ON_HOLD).
 */
export function getNextStage(stage: OrderStage): LinearOrderStage | null {
  const index = STAGE_ORDER.indexOf(stage as LinearOrderStage);
  if (index === -1 || index >= STAGE_ORDER.length - 1) {
    return null;
  }
  return STAGE_ORDER[index + 1];
}

/**
 * Validates a workflow transition purely against current order state and payload.
 * Returns updated stage/hold fields on success, or an error with HTTP 400/409 on failure.
 */
export function validateTransition(
  order: TransitionOrderState,
  payload: TransitionPayload
): TransitionResult {
  if (!payload || typeof payload !== "object") {
    return {
      ok: false,
      status: 400,
      error: "Transition payload is required.",
    };
  }

  const trimmedReason =
    typeof payload.reason === "string" ? payload.reason.trim() : "";

  switch (payload.action) {
    case "ADVANCE": {
      if (order.stage === "ON_HOLD") {
        return {
          ok: false,
          status: 409,
          error:
            "Cannot advance an order that is ON_HOLD. Resume it before advancing.",
        };
      }

      if (order.stage === "DELIVERED") {
        return {
          ok: false,
          status: 409,
          error: "Cannot advance an order that is already DELIVERED.",
        };
      }

      const nextStage = getNextStage(order.stage);
      if (!nextStage) {
        return {
          ok: false,
          status: 409,
          error: `Cannot determine the next stage after ${order.stage}.`,
        };
      }

      return {
        ok: true,
        action: "ADVANCE",
        fromStage: order.stage,
        toStage: nextStage,
        heldFrom: null,
        holdReason: null,
        reason: trimmedReason || null,
      };
    }

    case "HOLD": {
      if (order.stage === "DELIVERED") {
        return {
          ok: false,
          status: 409,
          error: "Cannot place a DELIVERED order on hold.",
        };
      }

      if (order.stage === "ON_HOLD") {
        return {
          ok: false,
          status: 409,
          error: "Order is already ON_HOLD.",
        };
      }

      if (!trimmedReason) {
        return {
          ok: false,
          status: 400,
          error: "A non-empty hold reason is required to place an order on hold.",
        };
      }

      return {
        ok: true,
        action: "HOLD",
        fromStage: order.stage,
        toStage: "ON_HOLD",
        heldFrom: order.stage,
        holdReason: trimmedReason,
        reason: trimmedReason,
      };
    }

    case "RESUME": {
      if (order.stage !== "ON_HOLD") {
        return {
          ok: false,
          status: 409,
          error: "Only orders currently ON_HOLD can be resumed.",
        };
      }

      if (!order.heldFrom) {
        return {
          ok: false,
          status: 409,
          error:
            "Cannot resume order because its previous stage (heldFrom) is missing.",
        };
      }

      if (order.heldFrom === "ON_HOLD" || order.heldFrom === "DELIVERED") {
        return {
          ok: false,
          status: 409,
          error: `Cannot resume order into invalid previous stage ${order.heldFrom}.`,
        };
      }

      return {
        ok: true,
        action: "RESUME",
        fromStage: "ON_HOLD",
        toStage: order.heldFrom,
        heldFrom: null,
        holdReason: null,
        reason: trimmedReason || null,
      };
    }

    default: {
      const unknownAction = (payload as { action?: unknown }).action;
      return {
        ok: false,
        status: 400,
        error: `Invalid transition action "${String(unknownAction)}". Expected ADVANCE, HOLD, or RESUME.`,
      };
    }
  }
}
