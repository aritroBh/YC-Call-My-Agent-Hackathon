import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { requireAttorneyContext, verifySecret } from "@/lib/auth";
import { autoSignRetainerAndDispatch, createCaseFromIntake } from "@/lib/workflows";

export async function POST(request: Request) {
  if (!verifySecret(request, env.WEBHOOK_SHARED_SECRET)) {
    return NextResponse.json({ ok: false, error: "Webhook auth failed." }, { status: 401 });
  }

  const attorney = await requireAttorneyContext(request);
  const body = (await request.json()) as {
    eventType?: string;
    transcript?: string;
    externalCallId?: string;
    phone?: string;
    email?: string;
    demoMode?: boolean;
    autoSign?: boolean;
  };

  if (body.eventType && body.eventType !== "call_ended") {
    return NextResponse.json({ ok: false, error: "Unsupported event type." }, { status: 400 });
  }

  if (!body.transcript) {
    return NextResponse.json({ ok: false, error: "transcript required." }, { status: 400 });
  }

  const created = await createCaseFromIntake(attorney, {
    transcript: body.transcript,
    externalCallId: body.externalCallId,
    phone: body.phone,
    email: body.email,
    demoMode: body.demoMode ?? attorney.demoMode
  });

  if ((body.autoSign ?? attorney.demoMode) && !created.needsReview) {
    await autoSignRetainerAndDispatch(created.caseRecord.id, attorney);
  }

  return NextResponse.json({
    ok: true,
    caseId: created.caseRecord.id,
    status: created.caseRecord.status
  });
}
