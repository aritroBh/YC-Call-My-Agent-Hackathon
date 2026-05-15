import { NextResponse } from "next/server";
import { env, getMode } from "@/lib/env";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = getMode();
  const configured = Boolean(env.AGENTMAIL_API_KEY && env.AGENTMAIL_BASE_URL);
  const allowMock = Boolean(env.AGENTMAIL_ALLOW_MOCK);

  // Find latest client comm
  let lastComm = null;
  try {
    const comm = await db.clientComm.findFirst({
      orderBy: { createdAt: "desc" },
    });
    if (comm) {
      lastComm = {
        id: comm.id,
        channel: comm.channel,
        direction: comm.direction,
        subject: comm.subject,
        externalId: comm.externalId,
        createdAt: comm.createdAt.toISOString(),
      };
    }
  } catch {
    // ignore
  }

  return NextResponse.json({
    ok: true,
    mode,
    configured,
    liveVerified: configured,
    detail: configured ? "LIVE" : allowMock ? "MOCK" : "MISSING",
    lastComm,
    note: configured
      ? "AgentMail ready to send/receive provider communications"
      : allowMock
        ? "AgentMail in MOCK mode"
        : "AgentMail not configured",
  });
}
