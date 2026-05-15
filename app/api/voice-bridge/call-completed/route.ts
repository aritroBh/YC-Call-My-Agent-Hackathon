import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifySecret } from "@/lib/auth";
import { env, getMode } from "@/lib/env";
import { publishCaseEvent } from "@/lib/events";
import { recordProviderEvent } from "@/lib/provider-status";
import { storeCaseFactsMemory } from "@/lib/supermemory";
import { indexTranscriptInMoss } from "@/lib/moss";
import { updateCaseReviewReadiness } from "@/lib/workflows";
import type { AgentStatus, AgentType as AgentTypeEnum, CallDirection, Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

interface TranscriptTurn {
  role: "assistant" | "user";
  text: string;
}

interface CallResult {
  callSuccessful: boolean;
  summary: string;
  claimNumber: string | null;
  adjusterName: string | null;
  adjusterPhone: string | null;
  adjusterEmail: string | null;
  coverageConfirmed: boolean | null;
  failureReason: string | null;
}

interface VoiceBridgePayload {
  caseId: string;
  taskId: string;
  callSid: string;
  agentType: string;
  transcript: TranscriptTurn[];
  result: CallResult;
  durationSeconds: number;
  provider: string;
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

export async function POST(request: Request) {
  try {
    const secret = request.headers.get("x-voice-bridge-secret") ?? "";
    const expected = env.VOICE_BRIDGE_SECRET ?? env.CLAIMRUNNER_VOICE_BRIDGE_SECRET ?? "";

    if (!verifySecret(request, expected, ["x-voice-bridge-secret"])) {
      return NextResponse.json(
        { ok: false, error: "Invalid voice bridge secret" },
        { status: 401 }
      );
    }

    const payload = (await request.json()) as VoiceBridgePayload;

    if (!payload.caseId || !payload.taskId) {
      return NextResponse.json(
        { ok: false, error: "Missing caseId or taskId" },
        { status: 400 }
      );
    }

    const task = await db.agentTask.findUnique({
      where: { id: payload.taskId },
      include: { case: true },
    });

    if (!task) {
      return NextResponse.json(
        { ok: false, error: "Task not found" },
        { status: 404 }
      );
    }

    if (task.caseId !== payload.caseId) {
      return NextResponse.json(
        { ok: false, error: "Task caseId mismatch" },
        { status: 400 }
      );
    }

    const transcriptText = payload.transcript
      .map((t) => `${t.role === "assistant" ? "Agent" : "User"}: ${t.text}`)
      .join("\n");

    const transcriptRow = await db.callTranscript.create({
      data: {
        caseId: payload.caseId,
        taskId: payload.taskId,
        callId: payload.callSid,
        agentType: payload.agentType as AgentTypeEnum,
        direction: "OUTBOUND" as CallDirection,
        participant: "Insurance carrier (voice bridge)",
        durationSeconds: payload.durationSeconds,
        transcript: transcriptText,
        summary: payload.result.summary,
        extractedData: toJsonValue(payload.result),
      },
    });

    const claimNumber = payload.result.claimNumber;
    const callSuccessful = payload.result.callSuccessful;

    await db.insuranceClaim.upsert({
      where: { caseId: payload.caseId },
      update: {
        carrier: task.case.insuranceCarrier,
        policyNumber: task.case.policyNumber,
        claimNumber,
        adjusterName: payload.result.adjusterName,
        adjusterPhone: payload.result.adjusterPhone,
        adjusterEmail: payload.result.adjusterEmail,
        coverageConfirmed: payload.result.coverageConfirmed,
        claimOpened: callSuccessful || !!claimNumber,
        openedAt: callSuccessful || claimNumber ? new Date() : undefined,
        statusNote: payload.result.failureReason,
        metadata: toJsonValue({
          source: "twilio-deepgram",
          provider: payload.provider,
          callSid: payload.callSid,
        }),
      },
      create: {
        caseId: payload.caseId,
        carrier: task.case.insuranceCarrier,
        policyNumber: task.case.policyNumber,
        claimNumber,
        adjusterName: payload.result.adjusterName,
        adjusterPhone: payload.result.adjusterPhone,
        adjusterEmail: payload.result.adjusterEmail,
        coverageConfirmed: payload.result.coverageConfirmed,
        claimOpened: callSuccessful || !!claimNumber,
        openedAt: callSuccessful || claimNumber ? new Date() : undefined,
        statusNote: payload.result.failureReason,
        metadata: toJsonValue({
          source: "twilio-deepgram",
          provider: payload.provider,
          callSid: payload.callSid,
        }),
      },
    });

    const mode = getMode();
    let taskStatus: AgentStatus;
    if (claimNumber || callSuccessful) {
      taskStatus = "COMPLETED" as AgentStatus;
    } else if (mode === "live_demo" || mode === "production") {
      taskStatus = "MANUAL_NEEDED" as AgentStatus;
    } else {
      taskStatus = "FAILED" as AgentStatus;
    }

    await db.agentTask.update({
      where: { id: payload.taskId },
      data: {
        status: taskStatus,
        callId: payload.callSid,
        completedAt: taskStatus === "COMPLETED" ? new Date() : undefined,
        requiresReview: taskStatus !== "COMPLETED",
        lastError:
          taskStatus === "COMPLETED"
            ? null
            : payload.result.failureReason || "No claim number obtained",
        extractedFacts: toJsonValue(payload.result),
      },
    });

    publishCaseEvent(payload.caseId, {
      type: taskStatus === "COMPLETED" ? "agent_completed" : "agent_failed",
      payload: {
        agentType: "INSURANCE_CARRIER",
        claimNumber,
        callSuccessful,
        source: "voice-bridge",
        callSid: payload.callSid,
      },
    });

    await storeCaseFactsMemory(
      payload.caseId,
      {
        claimNumber,
        adjusterName: payload.result.adjusterName,
        coverageConfirmed: payload.result.coverageConfirmed,
        source: "voice-bridge",
      },
      task.case.demoMode
    );

    await indexTranscriptInMoss({
      caseId: payload.caseId,
      transcriptId: transcriptRow.id,
      transcript: transcriptText,
      metadata: {
        taskId: payload.taskId,
        agentType: payload.agentType,
        source: "voice-bridge",
        callSid: payload.callSid,
      },
    });

    if (taskStatus === "COMPLETED") {
      const { runCommsAgent } = await import("@/lib/workflows");
      await db.case.update({
        where: { id: payload.caseId },
        data: { lastEventAt: new Date() },
      });

      const attorneyRecord = await db.attorney.findUnique({
        where: { id: task.case.attorneyId }
      });
      const attorney = {
        attorneyId: task.case.attorneyId,
        tenantId: task.case.tenantId,
        attorneyEmail: attorneyRecord?.email ?? "unknown@claimrunner.ai",
        demoMode: task.case.demoMode,
      };
      await runCommsAgent(payload.caseId, attorney, "insurance_opened");
    }

    await updateCaseReviewReadiness(payload.caseId);

    await recordProviderEvent({
      provider: "voice_bridge",
      eventType: "call.completed",
      status: "processed",
      caseId: payload.caseId,
      taskId: payload.taskId,
      payload: {
        callSid: payload.callSid,
        provider: payload.provider,
        claimNumber,
        transcriptStored: true,
        taskStatus
      }
    });

    return NextResponse.json({
      ok: true,
      taskId: payload.taskId,
      callSid: payload.callSid,
      taskStatus,
      transcriptStored: true,
      claimUpdated: true,
    });
  } catch (error) {
    console.error("[voice-bridge-callback]", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
