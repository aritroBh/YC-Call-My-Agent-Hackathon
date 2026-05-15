import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifySecret } from "@/lib/auth";
import { env } from "@/lib/env";
import { resolveVoiceBridgeTaskContext } from "@/lib/voice-bridge-context";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const expectedSecret = env.VOICE_BRIDGE_SECRET ?? env.CLAIMRUNNER_VOICE_BRIDGE_SECRET ?? "";
  if (!expectedSecret || !verifySecret(request, expectedSecret, ["x-voice-bridge-secret", "authorization"])) {
    return NextResponse.json({ ok: false, error: "Invalid voice bridge secret" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const taskId = searchParams.get("taskId");

  if (!taskId) {
    return NextResponse.json({ ok: false, error: "Missing taskId" }, { status: 400 });
  }

  const task = await db.agentTask.findUnique({
    where: { id: taskId },
    include: {
      case: {
        include: {
          attorney: {
            select: {
              name: true,
            },
          },
        },
      },
    },
  });

  if (!task) {
    return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
  }

  const context = resolveVoiceBridgeTaskContext(task);

  return NextResponse.json({
    ok: true,
    caseId: task.caseId,
    taskId: task.id,
    agentType: task.type,
    source: context.source,
    to: context.to,
    callContext: context.callContext,
  });
}
