import { NextResponse } from "next/server";
import { APP_TODAY } from "@/lib/config";
import { computeOrderStatus, formatUTCDate } from "@/lib/dates";
import { prisma } from "@/lib/db";

export async function GET(
  _request: Request,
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

  try {
    const order = await prisma.order.findUnique({
      where: { reference },
      include: {
        history: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: `Order "${reference}" not found.` },
        { status: 404 }
      );
    }

    const status = computeOrderStatus(order, APP_TODAY);

    return NextResponse.json({
      today: APP_TODAY,
      id: order.id,
      reference: order.reference,
      customerName: order.customerName,
      email: order.email,
      service: order.service,
      receivedOn: formatUTCDate(order.receivedOn),
      stage: order.stage,
      stageSince: formatUTCDate(order.stageSince),
      neededBy: order.neededBy ? formatUTCDate(order.neededBy) : null,
      heldFrom: order.heldFrom,
      holdReason: order.holdReason,
      possibleDuplicate: order.possibleDuplicate,
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
      dueDate: formatUTCDate(status.dueDate),
      daysUntilDue: status.daysUntilDue,
      isLate: status.isLate,
      isAtRisk: status.isAtRisk,
      daysInStage: status.daysInStage,
      history: order.history.map((entry) => ({
        id: entry.id,
        orderId: entry.orderId,
        actor: entry.actor,
        action: entry.action,
        fromStage: entry.fromStage,
        toStage: entry.toStage,
        reason: entry.reason,
        createdAt: entry.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error(`GET /api/orders/${reference} failed:`, error);
    return NextResponse.json(
      { error: "Failed to load order." },
      { status: 500 }
    );
  }
}
