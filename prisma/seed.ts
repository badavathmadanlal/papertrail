import fs from "node:fs";
import path from "node:path";
import { PrismaClient, type OrderStage, type ServiceType } from "@prisma/client";
import { LEGACY_MISSING_HOLD_REASON } from "../src/lib/config";
import { parseUTCDate } from "../src/lib/dates";

interface RawOrderRecord {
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

const prisma = new PrismaClient();

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function buildDuplicateKey(record: {
  email: string;
  service: ServiceType;
  receivedOn: string;
}): string {
  return `${normalizeEmail(record.email)}|${record.service}|${record.receivedOn}`;
}

async function main(): Promise<void> {
  const dataPath = path.resolve(process.cwd(), "data", "orders.json");
  const rawContents = fs.readFileSync(dataPath, "utf-8");
  const records = JSON.parse(rawContents) as RawOrderRecord[];

  // Count occurrences of normalized (email, service, receivedOn) to detect duplicates
  const keyCounts = new Map<string, number>();
  for (const record of records) {
    const key = buildDuplicateKey(record);
    keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
  }

  let seededCount = 0;
  let duplicateCount = 0;
  let legacyReasonCount = 0;

  for (const record of records) {
    const normalizedEmail = normalizeEmail(record.email);
    const receivedOn = parseUTCDate(record.receivedOn);
    const stageSince = parseUTCDate(record.stageSince);
    const neededBy = record.neededBy ? parseUTCDate(record.neededBy) : null;

    const trimmedReason = record.holdReason?.trim() || null;
    const isMissingLegacyHoldReason =
      record.stage === "ON_HOLD" && trimmedReason === null;
    const holdReason = isMissingLegacyHoldReason
      ? LEGACY_MISSING_HOLD_REASON
      : trimmedReason;

    if (isMissingLegacyHoldReason) {
      legacyReasonCount += 1;
    }

    const possibleDuplicate =
      (keyCounts.get(buildDuplicateKey(record)) ?? 0) > 1;
    if (possibleDuplicate) {
      duplicateCount += 1;
    }

    const order = await prisma.order.upsert({
      where: { reference: record.reference },
      update: {
        customerName: record.customerName.trim(),
        email: normalizedEmail,
        service: record.service,
        receivedOn,
        stage: record.stage,
        stageSince,
        neededBy,
        heldFrom: record.heldFrom,
        holdReason,
        possibleDuplicate,
      },
      create: {
        reference: record.reference,
        customerName: record.customerName.trim(),
        email: normalizedEmail,
        service: record.service,
        receivedOn,
        stage: record.stage,
        stageSince,
        neededBy,
        heldFrom: record.heldFrom,
        holdReason,
        possibleDuplicate,
      },
    });

    const existingHistoryCount = await prisma.auditLog.count({
      where: { orderId: order.id },
    });

    if (existingHistoryCount === 0) {
      const notes: string[] = [];
      if (isMissingLegacyHoldReason) {
        notes.push("Missing hold reason populated during legacy import");
      }
      if (possibleDuplicate) {
        notes.push(
          "Flagged as possible duplicate (same email, service, receivedOn)"
        );
      }

      await prisma.auditLog.create({
        data: {
          orderId: order.id,
          actor: "System Seed",
          action: "IMPORTED",
          fromStage: null,
          toStage: order.stage,
          reason: notes.length > 0 ? notes.join("; ") : "Initial data import",
        },
      });
    }

    seededCount += 1;
  }

  console.log(
    `Seeded ${seededCount} orders (${duplicateCount} flagged as possible duplicates, ${legacyReasonCount} legacy hold reasons filled).`
  );
}

main()
  .catch((error: unknown) => {
    console.error("Failed to seed database:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
