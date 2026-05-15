import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAttorneyContext, verifyAgentPhoneSecret } from "@/lib/auth";
import { normalizeCallWebhookBody } from "@/lib/normalizers";
import { handleCallWebhook } from "@/lib/workflows";
import { storeOrphanWebhookEvent } from "@/lib/provider-status";

export async function POST(request: Request) {
  if (!verifyAgentPhoneSecret(request)) {
    return NextResponse.json({ ok: false, error: "Webhook auth failed." }, { status: 401 });
  }

  const attorney = await requireAttorneyContext(request);
  let body: ReturnType<typeof normalizeCallWebhookBody>;
  try {
    body = normalizeCallWebhookBody(await request.json());
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.transcript) {
    return NextResponse.json(
      { ok: false, error: "transcript required." },
      { status: 400 }
    );
  }

  // Try to match task by taskId or callId
  const task = body.taskId
    ? await db.agentTask.findUnique({ where: { id: body.taskId } })
    : body.callId
      ? await db.agentTask.findFirst({ where: { callId: body.callId } })
      : null;

  if (!task) {
    await storeOrphanWebhookEvent("agentphone", "call.ended", {
      caseId: body.caseId,
      taskId: body.taskId,
      callId: body.callId,
      transcript: body.transcript?.slice(0, 200),
      direction: body.direction,
      participant: body.participant,
      durationSeconds: body.durationSeconds,
      agentType: body.agentType,
      metadata: body.metadata
    });

    return NextResponse.json({
      ok: false,
      error: "No matching agent task found. Event stored as orphan.",
      storedAsOrphan: true
    });
  }

  const result = await handleCallWebhook(attorney, body);
  return NextResponse.json(result);
}
