import { NextResponse } from "next/server";
import { CaseStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAttorneyContext, verifyAgentPhoneSecret } from "@/lib/auth";
import { normalizeIntakeWebhookBody } from "@/lib/normalizers";
import { createCaseFromIntake } from "@/lib/workflows";
import { publishCaseEvent } from "@/lib/events";
import { storeOrphanWebhookEvent } from "@/lib/provider-status";

export async function POST(request: Request) {
  if (!verifyAgentPhoneSecret(request)) {
    return NextResponse.json({ ok: false, error: "Webhook auth failed." }, { status: 401 });
  }

  const attorney = await requireAttorneyContext(request);
  let body: ReturnType<typeof normalizeIntakeWebhookBody>;
  try {
    body = normalizeIntakeWebhookBody(await request.json());
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.transcript) {
    // If transcript missing, store call and mark INTAKE_REVIEW_NEEDED
    const caseRecord = await db.case.create({
      data: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.attorneyId,
        demoMode: body.demoMode || attorney.demoMode,
        status: CaseStatus.INTAKE_REVIEW_NEEDED,
        clientName: `Intake from ${body.fromNumber ?? "unknown number"}`,
        clientPhone: body.fromNumber ?? null,
        clientEmail: body.email ?? null,
        lastEventAt: new Date()
      }
    });

    await db.callTranscript.create({
      data: {
        caseId: caseRecord.id,
        callId: body.callId ?? crypto.randomUUID(),
        direction: "INBOUND" as any,
        participant: body.fromNumber ?? "Unknown",
        durationSeconds: body.durationSeconds,
        transcript: "[No transcript received — manual review needed]",
        summary: "Intake webhook received without transcript"
      }
    });

    publishCaseEvent(caseRecord.id, {
      type: "case_created",
      payload: { status: CaseStatus.INTAKE_REVIEW_NEEDED, source: "webhook_no_transcript" }
    });

    return NextResponse.json({
      ok: true,
      caseId: caseRecord.id,
      status: CaseStatus.INTAKE_REVIEW_NEEDED,
      warning: "Transcript missing — case created in INTAKE_REVIEW_NEEDED"
    });
  }

  const created = await createCaseFromIntake(attorney, {
    transcript: body.transcript,
    callId: body.callId,
    durationSeconds: body.durationSeconds,
    fromNumber: body.fromNumber,
    email: body.email,
    demoMode: body.demoMode || attorney.demoMode
  });

  return NextResponse.json({
    ok: true,
    caseId: created.caseRecord.id,
    status: created.caseRecord.status
  });
}
