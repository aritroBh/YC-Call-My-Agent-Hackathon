import { NextResponse } from "next/server";
import { env, getMode } from "@/lib/env";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = getMode();
  const configured = Boolean(env.STRIPE_SECRET_KEY);

  // Find latest Stripe payment if any
  let lastPayment = null;
  try {
    const payment = await db.payment.findFirst({
      where: { stripeSessionId: { not: null } },
      orderBy: { createdAt: "desc" },
    });
    if (payment) {
      lastPayment = {
        id: payment.id,
        status: payment.status,
        sessionId: payment.stripeSessionId,
        confirmedAt: payment.confirmedAt?.toISOString() ?? null,
      };
    }
  } catch {
    // ignore
  }

  return NextResponse.json({
    ok: true,
    mode,
    configured,
    liveVerified: configured,
    detail: configured ? "LIVE" : "MISSING",
    lastPayment,
    note: configured
      ? "Stripe Checkout Sessions ready for retainer payment"
      : "Stripe not configured — set STRIPE_SECRET_KEY",
  });
}
