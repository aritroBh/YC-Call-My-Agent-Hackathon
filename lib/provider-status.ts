import { Prisma } from "@prisma/client";
import { env, getMode, type ReadinessResponse } from "@/lib/env";
import { checkDatabaseHealth } from "@/lib/env";
import { verifyAgentPhoneConfig } from "@/lib/agentphone";
import { db } from "@/lib/db";

export async function getReadinessStatus(): Promise<ReadinessResponse> {
  const mode = getMode();
  const blockers: string[] = [];
  const warnings: string[] = [];
  const appUrl = env.NEXT_PUBLIC_APP_URL || env.APP_BASE_URL;

  const databaseOk = await checkDatabaseHealth();
  if (!databaseOk) {
    blockers.push("Database not reachable");
  }

  const agentphoneConfigured = Boolean(env.AGENTPHONE_API_KEY && env.AGENTPHONE_BASE_URL);
  let agentphoneLiveVerified = false;
  if (agentphoneConfigured) {
    try {
      const config = await verifyAgentPhoneConfig();
      agentphoneLiveVerified = config.ok;
    } catch {
      agentphoneLiveVerified = false;
    }
  }

  const agentmailConfigured = Boolean(env.AGENTMAIL_API_KEY && env.AGENTMAIL_BASE_URL);
  const geminiConfigured = Boolean(env.GEMINI_API_KEY);
  const mossConfigured = Boolean(env.MOSS_API_KEY && env.MOSS_BASE_URL);
  const supermemoryConfigured = Boolean(env.SUPERMEMORY_API_KEY && env.SUPERMEMORY_BASE_URL);
  const paymentConfigured = Boolean(env.SPONGE_API_KEY && env.SPONGE_BASE_URL);

  if (mode !== "demo") {
    if (!agentphoneConfigured) blockers.push("AgentPhone not configured");
    if (!geminiConfigured) blockers.push("Gemini not configured");
    if (!env.AGENTPHONE_INBOUND_NUMBER) blockers.push("AGENTPHONE_INBOUND_NUMBER not set");
    if (!env.AGENTPHONE_TEST_OUTBOUND_NUMBER) blockers.push("AGENTPHONE_TEST_OUTBOUND_NUMBER not set");
    if (!agentmailConfigured && !env.AGENTMAIL_ALLOW_MOCK) {
      blockers.push("AgentMail not configured and mock not allowed");
    }
    if (!agentphoneLiveVerified) {
      if (mode === "live_demo" || mode === "production") {
        blockers.push("AgentPhone live verification failed — check API key");
      } else {
        warnings.push("AgentPhone live verification not confirmed — check API key");
      }
    }
  }

  if (!mossConfigured) warnings.push("Moss not configured — using DB fallback search");
  if (!supermemoryConfigured) warnings.push("Supermemory not configured — memory storage skipped");
  if (!paymentConfigured) warnings.push("Payment provider not configured — using mock retainer");

  const voiceBridgeUrl = env.VOICE_BRIDGE_URL;
  const voiceBridgeConfigured = Boolean(voiceBridgeUrl);
  const voiceBridgeLiveVerified = voiceBridgeConfigured;

  return {
    ok: blockers.length === 0 && databaseOk,
    mode,
    providers: {
      database: {
        configured: true,
        liveVerified: databaseOk,
        detail: databaseOk ? "Connected" : "Unreachable"
      },
      agentphone: {
        configured: agentphoneConfigured,
        liveVerified: agentphoneLiveVerified,
        inboundNumber: env.AGENTPHONE_INBOUND_NUMBER ?? null,
        webhookUrl: `${appUrl}/api/intake/webhook`
      },
      agentmail: {
        configured: agentmailConfigured,
        liveVerified: agentmailConfigured
      },
      gemini: {
        configured: geminiConfigured,
        liveVerified: geminiConfigured
      },
      moss: {
        configured: mossConfigured,
        liveVerified: mossConfigured,
        fallback: !mossConfigured
      },
      supermemory: {
        configured: supermemoryConfigured,
        liveVerified: supermemoryConfigured,
        fallback: !supermemoryConfigured
      },
      payment: {
        configured: paymentConfigured,
        liveVerified: paymentConfigured,
        fallback: !paymentConfigured
      },
      voiceBridge: {
        configured: voiceBridgeConfigured,
        liveVerified: voiceBridgeConfigured,
        detail: voiceBridgeConfigured ? "Configured" : "Not configured"
      }
    },
    blockers,
    warnings
  };
}

export async function storeOrphanWebhookEvent(
  provider: string,
  eventType: string,
  payload: Record<string, unknown>
) {
  try {
    await db.webhookEvent.create({
      data: {
        provider,
        eventType,
        payload: JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue,
        status: "orphan"
      }
    });
  } catch {
    console.error(`[provider-status] Failed to store webhook event for ${provider}/${eventType}`);
  }
}

export async function getRecentOrphanWebhooks(limit = 20) {
  try {
    return await db.webhookEvent.findMany({
      where: { status: "orphan" },
      orderBy: { createdAt: "desc" },
      take: limit
    });
  } catch {
    return [];
  }
}
