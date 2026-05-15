import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { requireAttorneyContext, verifySecret } from "@/lib/auth";
import { confirmCasePayment, notifySpongeIfConfigured } from "@/lib/payments";

export async function POST(request: Request) {
  if (!verifySecret(request, env.PAYMENT_WEBHOOK_SECRET)) {
    return NextResponse.json({ ok: false, error: "Webhook auth failed." }, { status: 401 });
  }

  const attorney = await requireAttorneyContext(request);
  const body = (await request.json()) as {
    caseId?: string;
    amountCents?: number;
    currency?: string;
    providerRef?: string;
    status?: string;
  };

  if (!body.caseId) {
    return NextResponse.json({ ok: false, error: "caseId required." }, { status: 400 });
  }

  if (body.status && body.status !== "CONFIRMED" && body.status !== "SUCCEEDED") {
    return NextResponse.json({
      ok: true,
      status: "held",
      message: "Payment not confirmed. Case remains at RETAINER_SENT."
    });
  }

  await notifySpongeIfConfigured(body);
  const payment = await confirmCasePayment(
    body.caseId,
    attorney.attorneyId,
    {
      amountCents: body.amountCents ?? 50000,
      currency: body.currency ?? "USD",
      source: "webhook"
    },
    body.providerRef ?? "payment-webhook"
  );

  return NextResponse.json({
    ok: true,
    paymentId: payment.id
  });
}
