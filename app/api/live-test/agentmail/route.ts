import { NextResponse } from "next/server";
import { env, getMode } from "@/lib/env";
import { db } from "@/lib/db";
import { getLatestProviderEvent } from "@/lib/provider-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = getMode();
  const configured = Boolean(
    env.AGENTMAIL_API_KEY &&
    env.AGENTMAIL_BASE_URL &&
    env.AGENTMAIL_INBOX_ID &&
    env.AGENTMAIL_WEBHOOK_SECRET
  );
  const allowMock = Boolean(env.AGENTMAIL_ALLOW_MOCK);
  const inboundProof = await getLatestProviderEvent("agentmail", ["message.received"], ["processed"]);
  const outboundProof = await getLatestProviderEvent("agentmail", ["message.sent"], ["processed"]);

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
    liveVerified: Boolean(inboundProof),
    status: inboundProof ? "LIVE" : configured ? "CONFIGURED" : allowMock ? "MOCK" : "MISSING",
    detail: inboundProof
      ? "LIVE"
      : configured
        ? outboundProof
          ? "CONFIGURED"
          : "CONFIGURED"
        : allowMock
          ? "MOCK"
          : "MISSING",
    lastComm,
    lastProof: inboundProof
      ? {
          eventType: inboundProof.eventType,
          createdAt: inboundProof.createdAt.toISOString(),
          caseId: inboundProof.caseId
        }
      : null,
    note: configured
      ? inboundProof
        ? "AgentMail send + inbound reply webhook proved"
        : "AgentMail configured - waiting for inbound reply webhook proof"
      : allowMock
        ? "AgentMail in MOCK mode"
        : "AgentMail not configured",
  });
}
