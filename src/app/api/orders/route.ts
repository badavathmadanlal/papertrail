import { NextResponse } from "next/server";
import { z } from "zod";
import { APP_TODAY, ORDER_STAGES, type OrderStage } from "@/lib/config";
import { computeOrderStatus, formatUTCDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { rankOpenOrders, type RankedOrder } from "@/lib/triage";

const FlagSchema = z.enum(["all", "late", "at_risk"]);
const StageSchema = z.enum(ORDER_STAGES);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawStage = searchParams.get("stage")?.trim();
  const rawFlag = searchParams.get("flag")?.trim().toLowerCase() || "all";
  const rawSearch = searchParams.get("search")?.trim() || "";

  let stageFilter: OrderStage | null = null;
  if (rawStage && rawStage.toUpperCase() !== "ALL") {
    const parsedStage = StageSchema.safeParse(rawStage.toUpperCase());
    if (!parsedStage.success) {
      return NextResponse.json(
        {
          error: `Invalid stage filter "${rawStage}". Expected one of: ${ORDER_STAGES.join(", ")}.`,
        },
        { status: 400 }
      );
    }
    stageFilter = parsedStage.data;
  }

  const parsedFlag = FlagSchema.safeParse(rawFlag);
  if (!parsedFlag.success) {
    return NextResponse.json(
      {
        error: `Invalid flag filter "${rawFlag}". Expected one of: all, late, at_risk.`,
      },
      { status: 400 }
    );
  }
  const flagFilter = parsedFlag.data;

  try {
    const allOrders = await prisma.order.findMany({
      orderBy: [{ receivedOn: "asc" }, { reference: "asc" }],
    });

    const rankedOpen = rankOpenOrders(allOrders, APP_TODAY);
    const rankByReference = new Map<
      string,
      RankedOrder<(typeof allOrders)[number]>
    >(rankedOpen.map((item) => [item.order.reference, item]));

    const serializeOrder = (order: (typeof allOrders)[number]) => {
      const status = computeOrderStatus(order, APP_TODAY);
      const ranked = rankByReference.get(order.reference);

      return {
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
        triageScore: ranked?.score ?? null,
        triageReasons: ranked?.reasons ?? [],
        triageTopReason: ranked?.topReason ?? null,
        triageRank: ranked?.rank ?? null,
        needsEscalation: ranked?.needsEscalation ?? false,
      };
    };

    const queryLower = rawSearch.toLowerCase();

    const filteredOrders = allOrders
      .map(serializeOrder)
      .filter((order) => {
        if (stageFilter && order.stage !== stageFilter) {
          return false;
        }
        if (flagFilter === "late" && !order.isLate) {
          return false;
        }
        if (flagFilter === "at_risk" && !order.isAtRisk) {
          return false;
        }
        if (queryLower) {
          const matchesRef = order.reference.toLowerCase().includes(queryLower);
          const matchesName = order.customerName
            .toLowerCase()
            .includes(queryLower);
          const matchesEmail = order.email.toLowerCase().includes(queryLower);
          if (!matchesRef && !matchesName && !matchesEmail) {
            return false;
          }
        }
        return true;
      });

    const top10 = rankedOpen
      .slice(0, 10)
      .map((item) => serializeOrder(item.order));

    return NextResponse.json({
      today: APP_TODAY,
      orders: filteredOrders,
      top10,
    });
  } catch (error) {
    console.error("GET /api/orders failed:", error);
    return NextResponse.json(
      { error: "Failed to load orders." },
      { status: 500 }
    );
  }
}
