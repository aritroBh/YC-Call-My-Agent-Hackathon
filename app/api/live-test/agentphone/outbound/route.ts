import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAttorneyContext } from "@/lib/auth";
import { env, getMode } from "@/lib/env";
import { initiateOutboundCall } from "@/lib/agentphone";
import { buildDemoIntakeTranscript, demoClient } from "@/lib/demo-content";
import { createCaseFromIntake } from "@/lib/workflows";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const attorney = await requireAttorneyContext(request);
  const body = (await request.json().catch(() => ({}))) as {
    caseId?: string;
    phone?: string;
  };

  const mode = getMode();
  const phone = body.phone ?? env.AGENTPHONE_TEST_OUTBOUND_NUMBER;
  if (!phone) {
    return NextResponse.json(
      { ok: false, error: "No test outbound number configured. Set AGENTPHONE_TEST_OUTBOUND_NUMBER." },
      { status: 400 }
    );
  }

  // Find or create a demo case
  let caseRecord = body.caseId
    ? await db.case.findUnique({ where: { id: body.caseId } })
    : null;

  if (!caseRecord) {
    const created = await createCaseFromIntake(attorney, {
      transcript: buildDemoIntakeTranscript(),
      callId: "live-test-intake",
      durationSeconds: 244,
      fromNumber: demoClient.phone,
      email: demoClient.email,
      demoMode: mode === "demo"
    });
    caseRecord = created.caseRecord;
  }

  // Find or create insurance task
  let task = await db.agentTask.findFirst({
    where: {
      caseId: caseRecord.id,
      type: "INSURANCE_CARRIER",
      status: "PENDING"
    }
  });

  if (!task) {
    task = await db.agentTask.create({
      data: {
        caseId: caseRecord.id,
        type: "INSURANCE_CARRIER",
        title: "Open insurance claim (live test)"
      }
    });
  }

  const result = await initiateOutboundCall({
    to: phone,
    caseId: caseRecord.id,
    taskId: task.id,
    agentType: "INSURANCE_CARRIER",
    purpose: "insurance_claim"
  });

  // Store the callId on the task
  await db.agentTask.update({
    where: { id: task.id },
    data: { callId: result.callId, status: "RUNNING", startedAt: new Date() }
  });

  return NextResponse.json({
    ok: true,
    callId: result.callId,
    caseId: caseRecord.id,
    taskId: task.id,
    mock: result.mock,
    message: result.mock
      ? "Mock call placed (no real AgentPhone configured). Use /demo page to simulate completion."
      : "Real outbound call initiated. Wait for webhook callback."
  });
}
