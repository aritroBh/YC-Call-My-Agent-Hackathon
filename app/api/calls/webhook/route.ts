import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { requireAttorneyContext, verifySecret } from "@/lib/auth";
import { processInsuranceCallResult } from "@/lib/workflows";
import { db } from "@/lib/db";

export async function POST(request: Request) {
  if (!verifySecret(request, env.CALLS_WEBHOOK_SECRET)) {
    return NextResponse.json({ ok: false, error: "Webhook auth failed." }, { status: 401 });
  }

  const attorney = await requireAttorneyContext(request);
  const body = (await request.json()) as {
    caseId?: string;
    taskId?: string;
    transcript?: string;
    durationSeconds?: number;
    participant?: string;
    externalCallId?: string;
    agentType?: string;
  };

  if (!body.caseId || !body.taskId || !body.transcript) {
    return NextResponse.json(
      {
        ok: false,
        error: "caseId, taskId, and transcript required."
      },
      { status: 400 }
    );
  }

  if (body.agentType && body.agentType !== "INSURANCE_CARRIER") {
    await db.callTranscript.create({
      data: {
        caseId: body.caseId,
        taskId: body.taskId,
        externalCallId: body.externalCallId,
        direction: "OUTBOUND",
        participant: body.participant ?? "Unknown caller",
        durationSeconds: body.durationSeconds ?? 0,
        transcript: body.transcript,
        summary: "Transcript stored for manual review."
      }
    });

    return NextResponse.json({
      ok: true,
      stored: true
    });
  }

  await processInsuranceCallResult(
    body.caseId,
    body.taskId,
    {
      externalCallId: body.externalCallId ?? crypto.randomUUID(),
      transcript: body.transcript,
      durationSeconds: body.durationSeconds ?? 0,
      participant: body.participant ?? "Carrier call"
    },
    attorney
  );

  return NextResponse.json({
    ok: true
  });
}
