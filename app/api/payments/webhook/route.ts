import { NextResponse } from "next/server";
import { requireAttorneyContext, verifyPaymentWebhookSecret } from "@/lib/auth";
import { normalizePaymentWebhookBody } from "@/lib/normalizers";
import { dispatchAgents } from "@/lib/workflows";
import { markPaymentPaidByProviderId, notifySpongeIfConfigured } from "@/lib/payments";

export async function POST(request: Request) {
  if (!verifyPaymentWebhookSecret(request)) {
    return NextResponse.json({ ok: false, error: "Webhook auth failed." }, { status: 401 });
  }

  const attorney = await requireAttorneyContext(request);
  const body = normalizePaymentWebhookBody(await request.json());

  if (!body.paymentProviderId) {
    return NextResponse.json(
      {
        ok: false,
        error: "paymentProviderId required."
      },
      { status: 400 }
    );
  }

  if (!["PAID", "SUCCEEDED", "CONFIRMED", "MOCK_PAID"].includes(body.status.toUpperCase())) {
    return NextResponse.json({
      ok: true,
      status: "ignored"
    });
  }

  await notifySpongeIfConfigured(body.metadata);
  const payment = await markPaymentPaidByProviderId(body.paymentProviderId, {
    ...body.metadata,
    amountCents: body.amountCents,
    currency: body.currency
  });

  await dispatchAgents(payment.caseId, attorney);

  return NextResponse.json({
    ok: true,
    paymentId: payment.id,
    caseId: payment.caseId
  });
}
