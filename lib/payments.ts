import { PaymentStatus, PaymentType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { publishCaseEvent } from "@/lib/events";

type RetainerPaymentInput = {
  amountCents?: number;
  currency?: string;
  demoMode?: boolean;
};

export async function createRetainerPayment(
  caseId: string,
  attorneyId: string,
  input: RetainerPaymentInput = {}
) {
  const existing = await db.payment.findFirst({
    where: {
      caseId,
      type: PaymentType.RETAINER
    },
    orderBy: {
      createdAt: "desc"
    }
  });

  if (existing) {
    return existing;
  }

  const paymentProviderId = `retainer-${caseId}`;
  const spongeId = `sponge-${caseId}`;
  const paymentLink = input.demoMode
    ? `${env.APP_BASE_URL}/demo/payments/${paymentProviderId}`
    : `${env.APP_BASE_URL}/payments/${paymentProviderId}`;

  const payment = await db.payment.create({
    data: {
      caseId,
      attorneyId,
      type: PaymentType.RETAINER,
      amountCents: input.amountCents ?? 50000,
      currency: input.currency ?? "USD",
      status: PaymentStatus.SENT,
      paymentLink,
      paymentProviderId,
      spongeId,
      rawPayload: {
        source: input.demoMode ? "demo" : "retainer-create"
      } satisfies Prisma.InputJsonValue
    }
  });

  publishCaseEvent(caseId, {
    type: "retainer_sent",
    payload: {
      paymentId: payment.id,
      paymentProviderId,
      paymentLink
    }
  });

  return payment;
}

export async function markPaymentPaidByProviderId(
  paymentProviderId: string,
  payload: Record<string, unknown>
) {
  const payment = await db.payment.findFirst({
    where: {
      OR: [{ paymentProviderId }, { spongeId: paymentProviderId }]
    }
  });

  if (!payment) {
    throw new Error("Payment not found for provider id.");
  }

  const nextStatus =
    payload.mock === true || payment.status === PaymentStatus.MOCK_PAID
      ? PaymentStatus.MOCK_PAID
      : PaymentStatus.PAID;

  const updated = await db.payment.update({
    where: { id: payment.id },
    data: {
      status: nextStatus,
      confirmedAt: new Date(),
      rawPayload: payload as Prisma.InputJsonValue
    }
  });

  await db.case.update({
    where: { id: payment.caseId },
    data: {
      status: "RETAINER_SIGNED",
      retainerSignedAt: new Date(),
      paymentConfirmedAt: new Date(),
      lastEventAt: new Date()
    }
  });

  publishCaseEvent(payment.caseId, {
    type: "retainer_signed",
    payload: {
      paymentId: updated.id,
      paymentProviderId: updated.paymentProviderId,
      status: updated.status
    }
  });

  return updated;
}

/**
 * Notify Sponge payment provider.
 *
 * NOTE: In the current hackathon build, Sponge is configured as a mock/stub.
 * When SPONGE_API_KEY and SPONGE_BASE_URL are set, this calls the real
 * Sponge /payments/confirm endpoint. Otherwise it returns mock.
 *
 * Do not claim "real Sponge integration" unless both env vars are set
 * and the endpoint returns HTTP 200.
 */
export async function notifySpongeIfConfigured(payload: Record<string, unknown>) {
  if (!env.SPONGE_API_KEY || !env.SPONGE_BASE_URL) {
    return { status: "mock" as const, source: "mock" as const };
  }

  const response = await fetch(`${env.SPONGE_BASE_URL}/payments/confirm`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.SPONGE_API_KEY}`
    },
    body: JSON.stringify(payload),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Sponge HTTP ${response.status}`);
  }

  return { status: "sent" as const, source: "live" as const };
}
