import { NextResponse } from "next/server";
import { z } from "zod";
import { APP_TODAY } from "@/lib/config";
import {
  computeOrderStatus,
  formatUTCDate,
  parseUTCDate,
} from "@/lib/dates";
import { prisma } from "@/lib/db";
import { validateTransition } from "@/lib/transitions";

const TransitionBodySchema = z.object({
  action: z.enum(["ADVANCE", "HOLD", "RESUME"]),
  actor: z.string().trim().min(2, "Actor name must be at least 2 characters."),
  reason: z.string().optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ reference: string }> }
) {
  const { reference: rawReference } = await params;
  const reference = decodeURIComponent(rawReference).trim().toUpperCase();

  if (!reference) {
    return NextResponse.json(
      { error: "Order reference is required." },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = TransitionBodySchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: firstIssue
          ? `${firstIssue.path.join(".") || "body"}: ${firstIssue.message}`
          : "Invalid transition request body.",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  const { action, actor, reason } = parsed.data;

  try {
    const order = await prisma.order.findUnique({
      where: { reference },
    });

    if (!order) {
      return NextResponse.json(
        { error: `Order "${reference}" not found.` },
        { status: 404 }
      );
    }

    const result = validateTransition(
      {
        stage: order.stage,
        heldFrom: order.heldFrom,
        holdReason: order.holdReason,
      },
      { action, reason }
    );

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    const stageSince = parseUTCDate(APP_TODAY);

    const updatedOrder = await prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: order.id },
        data: {
          stage: result.toStage,
          stageSince,
          heldFrom: result.heldFrom,
          holdReason: result.holdReason,
        },
      });

      await tx.auditLog.create({
        data: {
          orderId: order.id,
          actor,
          action: result.action,
          fromStage: result.fromStage,
          toStage: result.toStage,
          reason: result.reason,
        },
      });

      return tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: {
          history: {
            orderBy: { createdAt: "desc" },
          },
        },
      });
    });

    const status = computeOrderStatus(updatedOrder, APP_TODAY);

    return NextResponse.json(
      {
        today: APP_TODAY,
        id: updatedOrder.id,
        reference: updatedOrder.reference,
        customerName: updatedOrder.customerName,
        email: updatedOrder.email,
        service: updatedOrder.service,
        receivedOn: formatUTCDate(updatedOrder.receivedOn),
        stage: updatedOrder.stage,
        stageSince: formatUTCDate(updatedOrder.stageSince),
        neededBy: updatedOrder.neededBy
          ? formatUTCDate(updatedOrder.neededBy)
          : null,
        heldFrom: updatedOrder.heldFrom,
        holdReason: updatedOrder.holdReason,
        possibleDuplicate: updatedOrder.possibleDuplicate,
        createdAt: updatedOrder.createdAt.toISOString(),
        updatedAt: updatedOrder.updatedAt.toISOString(),
        dueDate: formatUTCDate(status.dueDate),
        daysUntilDue: status.daysUntilDue,
        isLate: status.isLate,
        isAtRisk: status.isAtRisk,
        daysInStage: status.daysInStage,
        history: updatedOrder.history.map((entry) => ({
          id: entry.id,
          orderId: entry.orderId,
          actor: entry.actor,
          action: entry.action,
          fromStage: entry.fromStage,
          toStage: entry.toStage,
          reason: entry.reason,
          createdAt: entry.createdAt.toISOString(),
        })),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error(`POST /api/orders/${reference}/transition failed:`, error);
    return NextResponse.json(
      { error: "Failed to transition order." },
      { status: 500 }
    );
  }
}
