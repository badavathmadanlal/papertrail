import { NextResponse } from "next/server";
import { z } from "zod";
import { APP_TODAY, type OrderStage, type ServiceType } from "@/lib/config";
import { computeOrderStatus, formatUTCDate } from "@/lib/dates";
import { prisma } from "@/lib/db";

const StatusLookupSchema = z.object({
  reference: z.string().trim().min(1, "Order reference is required."),
  email: z.string().trim().email("Please enter a valid email address."),
});

const SERVICE_LABELS: Record<ServiceType, string> = {
  POLICE_CERT: "Police Clearance Certificate",
  APOSTILLE: "Apostille Legalisation",
  FINGERPRINT: "Fingerprinting Service",
};

const STAGE_PROGRESS_STEPS: Record<Exclude<OrderStage, "ON_HOLD">, number> = {
  RECEIVED: 1,
  DOCS_CHECKED: 2,
  SUBMITTED: 3,
  ISSUED: 4,
  DELIVERED: 5,
};

function getPlainStatusLabel(stage: OrderStage): string {
  switch (stage) {
    case "RECEIVED":
      return "Received";
    case "DOCS_CHECKED":
      return "Documents checked";
    case "SUBMITTED":
      return "Submitted for processing";
    case "ISSUED":
      return "Issued";
    case "DELIVERED":
      return "Delivered";
    case "ON_HOLD":
      return "Paused pending review";
  }
}

function getProgressStep(
  stage: OrderStage,
  heldFrom: OrderStage | null
): number {
  if (stage === "ON_HOLD") {
    if (heldFrom && heldFrom !== "ON_HOLD") {
      return STAGE_PROGRESS_STEPS[heldFrom];
    }
    return 1;
  }
  return STAGE_PROGRESS_STEPS[stage];
}

function getCustomerSafeMessage(stage: OrderStage, isLate: boolean): string {
  switch (stage) {
    case "ON_HOLD":
      return "Your request is currently paused while our team reviews a detail on your application. Please contact support if you have not already heard from us.";
    case "RECEIVED":
      return isLate
        ? "We have received your request and our team is prioritizing your document check."
        : "We have received your request and it is queued for document verification.";
    case "DOCS_CHECKED":
      return isLate
        ? "Your documents have been verified and our team is expediting submission."
        : "Your documents have been verified and your request is being prepared for submission.";
    case "SUBMITTED":
      return isLate
        ? "Your request is with the issuing authority and is taking slightly longer than estimated. We are monitoring it closely."
        : "Your request has been submitted and is currently being processed by the issuing authority.";
    case "ISSUED":
      return "Your document has been issued and is being prepared for final delivery.";
    case "DELIVERED":
      return "Your completed order has been delivered.";
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = StatusLookupSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: firstIssue
          ? firstIssue.message
          : "Please provide a valid reference and email.",
      },
      { status: 400 }
    );
  }

  const reference = parsed.data.reference.toUpperCase();
  const email = parsed.data.email.toLowerCase();

  try {
    const order = await prisma.order.findFirst({
      where: {
        reference,
        email: { equals: email, mode: "insensitive" },
      },
      select: {
        reference: true,
        service: true,
        receivedOn: true,
        stage: true,
        stageSince: true,
        heldFrom: true,
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Order not found. Please check your reference and email." },
        { status: 404 }
      );
    }

    const status = computeOrderStatus(order, APP_TODAY);
    const isOnHold = order.stage === "ON_HOLD";

    // Strictly return customer-safe fields only (no raw holdReason, AuditLog, actor names, or possibleDuplicate)
    return NextResponse.json({
      reference: order.reference,
      serviceLabel: SERVICE_LABELS[order.service],
      plainStatusLabel: getPlainStatusLabel(order.stage),
      progressStep: getProgressStep(order.stage, order.heldFrom),
      isOnHold,
      customerSafeMessage: getCustomerSafeMessage(order.stage, status.isLate),
      dueDateEstimate: formatUTCDate(status.dueDate),
    });
  } catch (error) {
    console.error("POST /api/status failed:", error);
    return NextResponse.json(
      { error: "Unable to look up order status right now." },
      { status: 500 }
    );
  }
}
