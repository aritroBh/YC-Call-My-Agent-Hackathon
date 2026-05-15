import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { publishCaseEvent } from "@/lib/events";
import { recordProviderEvent } from "@/lib/provider-status";
import { storeCaseFactsMemory } from "@/lib/supermemory";
import type { PaymentStatus, Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const signature = request.headers.get("stripe-signature");
    if (!signature) {
      return NextResponse.json({ ok: false, error: "Missing stripe-signature" }, { status: 400 });
    }

    const body = await request.text();
    const { default: Stripe } = await import("stripe");
    const { env } = await import("@/lib/env");

    if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) {
      return NextResponse.json({ ok: false, error: "Stripe not configured" }, { status: 400 });
    }

    const stripe = new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: "2026-04-22.dahlia" });
    const event = stripe.webhooks.constructEvent(body, signature, env.STRIPE_WEBHOOK_SECRET);

    if (event.type !== "checkout.session.completed") {
      await recordProviderEvent({
        provider: "stripe",
        eventType: event.type,
        status: "ignored",
        payload: {
          stripeEventId: event.id
        }
      });
      return NextResponse.json({ ok: true, received: event.type });
    }

    const session = event.data.object as { id: string; metadata?: Record<string, string>; payment_intent?: string };
    const caseId = session.metadata?.caseId;
    if (!caseId) {
      return NextResponse.json({ ok: false, error: "No caseId in session metadata" }, { status: 400 });
    }

    const payment = await db.payment.findFirst({
      where: { stripeSessionId: session.id },
    });

    if (!payment) {
      return NextResponse.json({ ok: false, error: "Payment not found for session" }, { status: 404 });
    }

    await db.payment.update({
      where: { id: payment.id },
      data: {
        status: "PAID" as PaymentStatus,
        confirmedAt: new Date(),
        rawPayload: {
          stripeSessionId: session.id,
          paymentIntent: session.payment_intent,
          source: "stripe-webhook",
        } as Prisma.InputJsonValue,
      },
    });

    await db.case.update({
      where: { id: caseId },
      data: {
        status: "RETAINER_SIGNED",
        retainerSignedAt: new Date(),
        paymentConfirmedAt: new Date(),
        lastEventAt: new Date(),
      },
    });

    publishCaseEvent(caseId, {
      type: "retainer_signed",
      payload: {
        paymentId: payment.id,
        stripeSessionId: session.id,
        source: "stripe",
      },
    });

    await storeCaseFactsMemory(
      caseId,
      { paymentConfirmed: true, source: "stripe", stripeSessionId: session.id },
      false
    );

    const { dispatchAgents } = await import("@/lib/workflows");
    const caseItem = await db.case.findUnique({ where: { id: caseId }, include: { attorney: true } });
    if (caseItem) {
      await dispatchAgents(caseId, {
        attorneyId: caseItem.attorneyId,
        tenantId: caseItem.tenantId,
        attorneyEmail: caseItem.attorney.email,
        demoMode: caseItem.demoMode,
      });
    }

    await recordProviderEvent({
      provider: "stripe",
      eventType: "checkout.session.completed",
      status: "processed",
      caseId,
      payload: {
        stripeEventId: event.id,
        sessionId: session.id,
        paymentIntent: session.payment_intent ?? null,
        paymentId: payment.id
      }
    });

    return NextResponse.json({
      ok: true,
      received: true,
      caseId,
      paymentId: payment.id,
      agentsDispatched: true,
    });
  } catch (error) {
    console.error("[stripe-webhook]", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
