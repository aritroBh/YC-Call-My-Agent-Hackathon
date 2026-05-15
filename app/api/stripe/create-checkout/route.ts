import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { env, getMode } from "@/lib/env";
import { createRetainerCheckoutSession } from "@/lib/stripe";
import { publishCaseEvent } from "@/lib/events";
import type { PaymentType, PaymentStatus, Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { caseId: string; attorneyEmail?: string };
    const { caseId, attorneyEmail } = body;

    if (!caseId) {
      return NextResponse.json({ ok: false, error: "Missing caseId" }, { status: 400 });
    }

    const caseItem = await db.case.findUnique({ where: { id: caseId } });
    if (!caseItem) {
      return NextResponse.json({ ok: false, error: "Case not found" }, { status: 404 });
    }

    const mode = getMode();
    if (mode === "demo") {
      const payment = await db.payment.create({
        data: {
          caseId,
          attorneyId: caseItem.attorneyId,
          type: "RETAINER" as PaymentType,
          amountCents: 50000,
          currency: "USD",
          status: "MOCK_PAID" as PaymentStatus,
          paymentLink: `${env.APP_BASE_URL}/demo/payments/retainer-${caseId}`,
          paymentProviderId: `demo-retainer-${caseId}`,
          rawPayload: { source: "demo", mock: true } as Prisma.InputJsonValue,
        },
      });

      await db.case.update({
        where: { id: caseId },
        data: {
          status: "RETAINER_SIGNED",
          retainerSentAt: new Date(),
          retainerSignedAt: new Date(),
          paymentConfirmedAt: new Date(),
          lastEventAt: new Date(),
        },
      });

      publishCaseEvent(caseId, {
        type: "retainer_signed",
        payload: { paymentId: payment.id, source: "demo" },
      });

      return NextResponse.json({
        ok: true,
        mode: "demo",
        paymentId: payment.id,
        url: payment.paymentLink,
      });
    }

    if (!env.STRIPE_SECRET_KEY) {
      return NextResponse.json(
        { ok: false, error: "Stripe not configured in live mode" },
        { status: 400 }
      );
    }

    const result = await createRetainerCheckoutSession(
      caseId,
      50000,
      attorneyEmail || caseItem.clientEmail || env.ATTORNEY_EMAIL
    );

    await db.payment.create({
      data: {
        caseId,
        attorneyId: caseItem.attorneyId,
        type: "RETAINER" as PaymentType,
        amountCents: 50000,
        currency: "USD",
        status: "SENT" as PaymentStatus,
        paymentLink: result.url,
        paymentProviderId: `stripe-${result.sessionId}`,
        stripeSessionId: result.sessionId,
        rawPayload: { source: "stripe", sessionId: result.sessionId } as Prisma.InputJsonValue,
      },
    });

    await db.case.update({
      where: { id: caseId },
      data: { status: "RETAINER_SENT", retainerSentAt: new Date(), lastEventAt: new Date() },
    });

    publishCaseEvent(caseId, {
      type: "retainer_sent",
      payload: { sessionId: result.sessionId, url: result.url, source: "stripe" },
    });

    return NextResponse.json({
      ok: true,
      mode: "live",
      sessionId: result.sessionId,
      url: result.url,
    });
  } catch (error) {
    console.error("[stripe-checkout]", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
