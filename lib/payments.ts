import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { publishCaseEvent } from "@/lib/events";

export async function confirmCasePayment(
  caseId: string,
  attorneyId: string,
  payload: Record<string, unknown>,
  providerRef = "demo-payment"
) {
  const payment = await db.payment.create({
    data: {
      caseId,
      attorneyId,
      amountCents: Number(payload.amountCents ?? 50000),
      currency: String(payload.currency ?? "USD"),
      status: "CONFIRMED",
      confirmedAt: new Date(),
      providerRef,
      rawPayload: payload as Prisma.InputJsonValue
    }
  });

  await db.case.update({
    where: { id: caseId },
    data: {
      status: "RETAINER_SIGNED",
      retainerSignedAt: new Date(),
      paymentConfirmedAt: new Date(),
      lastEventAt: new Date()
    }
  });

  publishCaseEvent(caseId, "retainer_signed", {
    paymentId: payment.id,
    amountCents: payment.amountCents
  });

  return payment;
}

export async function notifySpongeIfConfigured(payload: Record<string, unknown>) {
  if (!env.SPONGE_API_KEY || !env.SPONGE_BASE_URL) {
    return { status: "mock" as const };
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

  return { status: "sent" as const };
}
