import { beforeEach, describe, expect, it, vi } from "vitest";
import rawOrders from "../data/orders.json";
import {
  APP_TODAY,
  LEGACY_MISSING_HOLD_REASON,
  type OrderStage,
  type ServiceType,
} from "@/lib/config";
import { parseUTCDate } from "@/lib/dates";

interface InMemoryOrder {
  id: string;
  reference: string;
  customerName: string;
  email: string;
  service: ServiceType;
  receivedOn: Date;
  stage: OrderStage;
  stageSince: Date;
  neededBy: Date | null;
  heldFrom: OrderStage | null;
  holdReason: string | null;
  possibleDuplicate: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface InMemoryAuditLog {
  id: string;
  orderId: string;
  actor: string;
  action: string;
  fromStage: OrderStage | null;
  toStage: OrderStage | null;
  reason: string | null;
  createdAt: Date;
}

const state = vi.hoisted(() => ({
  orders: new Map<string, InMemoryOrder>(),
  auditLogs: [] as InMemoryAuditLog[],
  seq: 1,
  transactionCalls: 0,
}));

function resetStore() {
  state.orders.clear();
  state.auditLogs.length = 0;
  state.seq = 1;
  state.transactionCalls = 0;
}

function seedInMemoryFromJson() {
  const emailKeyCounts = new Map<string, number>();
  for (const r of rawOrders) {
    const key = `${r.email.trim().toLowerCase()}|${r.service}|${r.receivedOn}`;
    emailKeyCounts.set(key, (emailKeyCounts.get(key) ?? 0) + 1);
  }

  const baseTime = new Date("2026-01-01T08:00:00.000Z");
  for (const r of rawOrders) {
    const id = `ord_${state.seq++}`;
    const email = r.email.trim().toLowerCase();
    const key = `${email}|${r.service}|${r.receivedOn}`;
    const order: InMemoryOrder = {
      id,
      reference: r.reference,
      customerName: r.customerName,
      email,
      service: r.service as ServiceType,
      receivedOn: parseUTCDate(r.receivedOn),
      stage: r.stage as OrderStage,
      stageSince: parseUTCDate(r.stageSince),
      neededBy: r.neededBy ? parseUTCDate(r.neededBy) : null,
      heldFrom: (r.heldFrom as OrderStage | null) ?? null,
      holdReason:
        r.stage === "ON_HOLD" && !r.holdReason
          ? LEGACY_MISSING_HOLD_REASON
          : r.holdReason,
      possibleDuplicate: (emailKeyCounts.get(key) ?? 0) > 1,
      createdAt: baseTime,
      updatedAt: baseTime,
    };
    state.orders.set(r.reference, order);
    state.auditLogs.push({
      id: `log_${state.seq++}`,
      orderId: id,
      actor: "System Seed",
      action: "IMPORTED",
      fromStage: null,
      toStage: order.stage,
      reason: "Initial data import",
      createdAt: baseTime,
    });
  }
}

function buildOrderDelegate() {
  const findByIdOrRef = (where: { id?: string; reference?: string }) => {
    if (where.reference) {
      return state.orders.get(where.reference) ?? null;
    }
    if (where.id) {
      for (const ord of state.orders.values()) {
        if (ord.id === where.id) return ord;
      }
    }
    return null;
  };

  const attachHistory = (
    order: InMemoryOrder,
    include?: { history?: { orderBy?: { createdAt?: "asc" | "desc" } } }
  ) => {
    if (!include?.history) return { ...order };
    const logs = state.auditLogs
      .filter((l) => l.orderId === order.id)
      .sort((a, b) =>
        include.history?.orderBy?.createdAt === "desc"
          ? b.createdAt.getTime() - a.createdAt.getTime()
          : a.createdAt.getTime() - b.createdAt.getTime()
      );
    return { ...order, history: logs };
  };

  return {
    findMany: vi.fn(async () => Array.from(state.orders.values())),
    findUnique: vi.fn(
      async (args: {
        where: { id?: string; reference?: string };
        include?: { history?: { orderBy?: { createdAt?: "asc" | "desc" } } };
      }) => {
        const order = findByIdOrRef(args.where);
        return order ? attachHistory(order, args.include) : null;
      }
    ),
    findUniqueOrThrow: vi.fn(
      async (args: {
        where: { id?: string; reference?: string };
        include?: { history?: { orderBy?: { createdAt?: "asc" | "desc" } } };
      }) => {
        const order = findByIdOrRef(args.where);
        if (!order) throw new Error("Not found");
        return attachHistory(order, args.include);
      }
    ),
    findFirst: vi.fn(
      async (args: {
        where: {
          reference?: string;
          email?: { equals: string; mode?: string };
        };
      }) => {
        const targetRef = args.where.reference;
        const targetEmail = args.where.email?.equals.toLowerCase();
        for (const ord of state.orders.values()) {
          if (targetRef && ord.reference !== targetRef) continue;
          if (targetEmail && ord.email.toLowerCase() !== targetEmail) continue;
          return { ...ord };
        }
        return null;
      }
    ),
    upsert: vi.fn(
      async (args: {
        where: { reference: string };
        create: Omit<InMemoryOrder, "id" | "createdAt" | "updatedAt">;
        update: Partial<InMemoryOrder>;
      }) => {
        const existing = state.orders.get(args.where.reference);
        const now = new Date();
        if (existing) {
          const updated: InMemoryOrder = {
            ...existing,
            ...args.update,
            updatedAt: now,
          };
          state.orders.set(existing.reference, updated);
          return updated;
        }
        const created: InMemoryOrder = {
          id: `ord_${state.seq++}`,
          ...args.create,
          createdAt: now,
          updatedAt: now,
        };
        state.orders.set(created.reference, created);
        return created;
      }
    ),
    update: vi.fn(
      async (args: {
        where: { id?: string; reference?: string };
        data: Partial<InMemoryOrder>;
      }) => {
        const existing = findByIdOrRef(args.where);
        if (!existing) throw new Error("Order not found for update");
        const updated: InMemoryOrder = {
          ...existing,
          ...args.data,
          updatedAt: new Date(),
        };
        state.orders.set(updated.reference, updated);
        return updated;
      }
    ),
  };
}

function buildAuditDelegate() {
  return {
    count: vi.fn(async (args: { where: { orderId: string } }) => {
      return state.auditLogs.filter((l) => l.orderId === args.where.orderId)
        .length;
    }),
    create: vi.fn(
      async (args: {
        data: Omit<InMemoryAuditLog, "id" | "createdAt">;
      }) => {
        const entry: InMemoryAuditLog = {
          id: `log_${state.seq++}`,
          ...args.data,
          createdAt: new Date(Date.now() + state.seq),
        };
        state.auditLogs.push(entry);
        return entry;
      }
    ),
  };
}

const mockPrisma = vi.hoisted(() => ({
  order: null as unknown as ReturnType<typeof buildOrderDelegate>,
  auditLog: null as unknown as ReturnType<typeof buildAuditDelegate>,
  $transaction: vi.fn(
    async <T>(cb: (tx: typeof mockPrisma) => Promise<T>): Promise<T> => {
      state.transactionCalls += 1;
      return cb(mockPrisma);
    }
  ),
  $disconnect: vi.fn(async () => undefined),
}));

mockPrisma.order = buildOrderDelegate();
mockPrisma.auditLog = buildAuditDelegate();

vi.mock("@/lib/db", () => ({ prisma: mockPrisma }));
vi.mock("@prisma/client", () => ({
  PrismaClient: class {
    order = mockPrisma.order;
    auditLog = mockPrisma.auditLog;
    $transaction = mockPrisma.$transaction;
    $disconnect = mockPrisma.$disconnect;
  },
}));

import { GET as getOrders } from "@/app/api/orders/route";
import { GET as getOrderByRef } from "@/app/api/orders/[reference]/route";
import { POST as postTransition } from "@/app/api/orders/[reference]/transition/route";
import { POST as postStatus } from "@/app/api/status/route";

describe("Seed script & messy data rules (prisma/seed.ts)", () => {
  beforeEach(() => {
    resetStore();
    vi.resetModules();
  });

  it("imports all 12 orders cleanly, fixes messy records, and is idempotent on re-run", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    // Run seed twice to confirm idempotency
    await import("../prisma/seed");
    await vi.waitFor(() => expect(state.orders.size).toBe(12));
    await vi.waitFor(() => expect(state.auditLogs.length).toBe(12));

    const pt1003 = state.orders.get("PT-1003");
    expect(pt1003?.email).toBe("mei.tanaka@example.com");

    const pt1009 = state.orders.get("PT-1009");
    expect(pt1009?.stage).toBe("ON_HOLD");
    expect(pt1009?.holdReason).toBe(LEGACY_MISSING_HOLD_REASON);

    const pt1007 = state.orders.get("PT-1007");
    const pt1008 = state.orders.get("PT-1008");
    expect(pt1007?.possibleDuplicate).toBe(true);
    expect(pt1008?.possibleDuplicate).toBe(true);

    const nonDuplicates = Array.from(state.orders.values()).filter(
      (o) => o.reference !== "PT-1007" && o.reference !== "PT-1008"
    );
    expect(nonDuplicates.every((o) => o.possibleDuplicate === false)).toBe(true);

    // Confirm UTC midnight parsing
    expect(pt1003?.receivedOn.toISOString()).toBe("2027-01-07T00:00:00.000Z");

    // Re-run seed cleanly with fresh module cache
    vi.resetModules();
    await import("../prisma/seed");
    await vi.waitFor(() => expect(mockPrisma.order.upsert).toHaveBeenCalledTimes(24));

    expect(state.orders.size).toBe(12);
    expect(state.auditLogs.length).toBe(12);
    expect(
      state.auditLogs.every(
        (l) => l.action === "IMPORTED" && l.actor === "System Seed"
      )
    ).toBe(true);

    logSpy.mockRestore();
  });
});

describe("API Route Contracts (mocked Prisma)", () => {
  beforeEach(() => {
    resetStore();
    seedInMemoryFromJson();
    vi.clearAllMocks();
  });

  it("GET /api/orders returns { today, orders, top10 } and supports stage, flag, and search filters", async () => {
    const allRes = await getOrders(new Request("http://localhost/api/orders"));
    expect(allRes.status).toBe(200);
    const allBody = await allRes.json();
    expect(allBody.today).toBe(APP_TODAY);
    expect(allBody.orders).toHaveLength(12);
    expect(allBody.top10).toHaveLength(10);

    const lateRes = await getOrders(
      new Request("http://localhost/api/orders?flag=late")
    );
    const lateBody = await lateRes.json();
    expect(lateBody.orders.every((o: { isLate: boolean }) => o.isLate)).toBe(true);
    expect(
      lateBody.orders.some((o: { reference: string }) => o.reference === "PT-1005")
    ).toBe(false);

    const atRiskRes = await getOrders(
      new Request("http://localhost/api/orders?flag=at_risk")
    );
    const atRiskBody = await atRiskRes.json();
    expect(
      atRiskBody.orders.every((o: { isAtRisk: boolean }) => o.isAtRisk)
    ).toBe(true);

    const holdSearchRes = await getOrders(
      new Request("http://localhost/api/orders?stage=ON_HOLD&search=clarke")
    );
    const holdSearchBody = await holdSearchRes.json();
    expect(holdSearchBody.orders).toHaveLength(1);
    expect(holdSearchBody.orders[0].reference).toBe("PT-1009");
  });

  it("GET /api/orders rejects invalid query filters with HTTP 400", async () => {
    const badStage = await getOrders(
      new Request("http://localhost/api/orders?stage=INVALID")
    );
    expect(badStage.status).toBe(400);

    const badFlag = await getOrders(
      new Request("http://localhost/api/orders?flag=bogus")
    );
    expect(badFlag.status).toBe(400);
  });

  it("GET /api/orders/[reference] normalizes reference and returns 404 when missing", async () => {
    const okRes = await getOrderByRef(
      new Request("http://localhost/api/orders/pt-1001"),
      { params: Promise.resolve({ reference: "  pt-1001  " }) }
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.reference).toBe("PT-1001");
    expect(okBody.history).toHaveLength(1);
    expect(okBody.isLate).toBe(true);

    const missingRes = await getOrderByRef(
      new Request("http://localhost/api/orders/PT-9999"),
      { params: Promise.resolve({ reference: "PT-9999" }) }
    );
    expect(missingRes.status).toBe(404);
  });

  it("POST /api/orders/[reference]/transition validates Zod schema, enforces rules, and writes AuditLog inside $transaction", async () => {
    // Reject short actor (< 2 chars)
    const badActor = await postTransition(
      new Request("http://localhost/api/orders/PT-1001/transition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ADVANCE", actor: "A" }),
      }),
      { params: Promise.resolve({ reference: "PT-1001" }) }
    );
    expect(badActor.status).toBe(400);

    // Reject advancing ON_HOLD order with HTTP 409
    const badHoldAdvance = await postTransition(
      new Request("http://localhost/api/orders/PT-1004/transition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ADVANCE", actor: "Asha Ops" }),
      }),
      { params: Promise.resolve({ reference: "PT-1004" }) }
    );
    expect(badHoldAdvance.status).toBe(409);

    // Reject empty/whitespace HOLD reason with HTTP 400
    const badHoldReason = await postTransition(
      new Request("http://localhost/api/orders/PT-1001/transition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "HOLD", actor: "Asha Ops", reason: "   " }),
      }),
      { params: Promise.resolve({ reference: "PT-1001" }) }
    );
    expect(badHoldReason.status).toBe(400);

    // Valid ADVANCE updates Order and writes AuditLog inside $transaction
    const okRes = await postTransition(
      new Request("http://localhost/api/orders/pt-1001/transition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ADVANCE", actor: "Asha Ops" }),
      }),
      { params: Promise.resolve({ reference: "pt-1001" }) }
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(okBody.stage).toBe("ISSUED");
    expect(okBody.stageSince).toBe(APP_TODAY);
    expect(okBody.history).toHaveLength(2);
    expect(okBody.history[0].action).toBe("ADVANCE");
    expect(okBody.history[0].actor).toBe("Asha Ops");
    expect(okBody.history[0].fromStage).toBe("SUBMITTED");
    expect(okBody.history[0].toStage).toBe("ISSUED");
  });

  it("POST /api/status normalizes reference + email, returns generic 404 on mismatch, and never leaks internal fields", async () => {
    // Mismatched email returns exact generic 404
    const missRes = await postStatus(
      new Request("http://localhost/api/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: "PT-1009",
          email: "wrong@example.com",
        }),
      })
    );
    expect(missRes.status).toBe(404);
    const missBody = await missRes.json();
    expect(missBody.error).toBe(
      "Order not found. Please check your reference and email."
    );

    // Matching ON_HOLD order with messy casing/whitespace
    const okRes = await postStatus(
      new Request("http://localhost/api/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: "  pt-1009 ",
          email: "  Owen.Clarke@Example.com ",
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();

    expect(Object.keys(okBody).sort()).toEqual([
      "customerSafeMessage",
      "dueDateEstimate",
      "isOnHold",
      "plainStatusLabel",
      "progressStep",
      "reference",
      "serviceLabel",
    ]);

    expect(okBody.reference).toBe("PT-1009");
    expect(okBody.isOnHold).toBe(true);
    expect(okBody.progressStep).toBe(2); // heldFrom: DOCS_CHECKED
    expect(okBody).not.toHaveProperty("holdReason");
    expect(okBody).not.toHaveProperty("history");
    expect(okBody).not.toHaveProperty("actor");
    expect(okBody).not.toHaveProperty("possibleDuplicate");
    expect(okBody).not.toHaveProperty("heldFrom");
  });
});
