import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAttorneyContext } from "@/lib/auth";
import { env, getMode } from "@/lib/env";
import { startInsuranceCarrierCall } from "@/lib/voice-bridge";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const attorney = await requireAttorneyContext(request);
    const body = (await request.json().catch(() => ({}))) as {
      phone?: string;
    };

    const mode = getMode();

    if (mode === "demo") {
      return NextResponse.json({
        ok: true,
        callSid: `mock-voice-bridge-${Date.now()}`,
        mock: true,
        message: "Mock call (DEMO_MODE). Configure LIVE_DEMO_MODE for real calls.",
      });
    }

    const phone = body.phone ?? env.TWILIO_TEST_OUTBOUND_NUMBER ?? env.AGENTPHONE_TEST_OUTBOUND_NUMBER;
    if (!phone) {
      return NextResponse.json(
        {
          ok: false,
          error: "No test outbound number configured. Set TWILIO_TEST_OUTBOUND_NUMBER.",
        },
        { status: 400 }
      );
    }

    let caseRecord = await db.case.findFirst({
      where: { tenantId: attorney.tenantId, attorneyId: attorney.attorneyId },
      orderBy: { createdAt: "desc" },
    });

    if (!caseRecord) {
      return NextResponse.json(
        { ok: false, error: "No case found. Create a case first." },
        { status: 400 }
      );
    }

    let task = await db.agentTask.findFirst({
      where: {
        caseId: caseRecord.id,
        type: "INSURANCE_CARRIER",
        status: "PENDING",
      },
    });

    if (!task) {
      task = await db.agentTask.create({
        data: {
          caseId: caseRecord.id,
          type: "INSURANCE_CARRIER",
          title: "Open insurance claim (voice bridge test)",
          status: "PENDING",
        },
      });
    }

    await db.agentTask.update({
      where: { id: task.id },
      data: { status: "RUNNING", startedAt: new Date() },
    });

    const result = await startInsuranceCarrierCall({
      caseId: caseRecord.id,
      taskId: task.id,
      agentType: "INSURANCE_CARRIER",
      to: phone,
      clientName: caseRecord.clientName,
      firmName: "ClaimRunner Law Firm",
      attorneyName: caseRecord.attorneyId,
      accidentDate: caseRecord.accidentDate
        ? new Date(caseRecord.accidentDate).toLocaleDateString("en-US", {
            year: "numeric",
            month: "long",
            day: "numeric",
          })
        : "Unknown",
      insuranceCarrier: caseRecord.insuranceCarrier ?? "Unknown",
      policyNumber: caseRecord.policyNumber ?? "Unknown",
      opposingParty: caseRecord.opposingParty ?? "Unknown",
    });

    await db.agentTask.update({
      where: { id: task.id },
      data: { callId: result.callSid },
    });

    return NextResponse.json({
      ok: true,
      callSid: result.callSid,
      caseId: caseRecord.id,
      taskId: task.id,
      mock: result.status === "mock",
      message:
        result.status === "mock"
          ? "Mock call (DEMO_MODE). No real call placed."
          : "Real outbound call initiated via Twilio + Deepgram voice bridge.",
    });
  } catch (error) {
    console.error("[voice-bridge-test-start]", error);
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
