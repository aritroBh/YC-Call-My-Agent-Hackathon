import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { env, getMode } from "@/lib/env";
import { getLatestProviderEvent } from "@/lib/provider-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = getMode();
  const configured = Boolean(env.STRIPE_SECRET_KEY);
  const webhookProof = await getLatestProviderEvent("stripe", ["checkout.session.completed"], ["processed"]);

  let lastPayment = null;
  try {
    const payment = await db.payment.findFirst({
      where: { stripeSessionId: { not: null } },
      orderBy: { createdAt: "desc" }
    });
    if (payment) {
      lastPayment = {
        id: payment.id,
        status: payment.status,
        sessionId: payment.stripeSessionId,
        confirmedAt: payment.confirmedAt?.toISOString() ?? null
      };
    }
  } catch {
    // ignore
  }

  return NextResponse.json({
    ok: true,
    mode,
    configured,
    liveVerified: Boolean(webhookProof),
    status: webhookProof ? "LIVE" : configured ? "CONFIGURED" : "MISSING",
    detail: webhookProof ? "LIVE" : configured ? "CONFIGURED" : "MISSING",
    lastPayment,
    lastProof: webhookProof
      ? {
          eventType: webhookProof.eventType,
          createdAt: webhookProof.createdAt.toISOString(),
          caseId: webhookProof.caseId
        }
      : null,
    note: configured
      ? webhookProof
        ? "Stripe checkout + webhook payment proof recorded"
        : "Stripe configured - waiting for webhook-confirmed payment proof"
      : "Stripe not configured - set STRIPE_SECRET_KEY"
  });
}
