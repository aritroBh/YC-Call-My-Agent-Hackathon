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
      warnings.push("AgentPhone live verification not confirmed — check API key");
    }
  }

  if (!mossConfigured) warnings.push("Moss not configured — using DB fallback search");
  if (!supermemoryConfigured) warnings.push("Supermemory not configured — memory storage skipped");
  if (!paymentConfigured) warnings.push("Payment provider not configured — using mock retainer");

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
    await db.$executeRaw`
      INSERT INTO "OrphanWebhookEvent" (id, provider, event_type, payload, created_at)
      VALUES (gen_random_uuid(), ${provider}, ${eventType}, ${JSON.stringify(payload)}::jsonb, NOW())
    `;
  } catch {
    const { db: prisma } = await import("@/lib/db");
    await prisma.$executeRawUnsafe(
      `INSERT INTO "OrphanWebhookEvent" (id, provider, event_type, payload, created_at)
       VALUES (gen_random_uuid(), $1, $2, $3::jsonb, NOW())`,
      provider,
      eventType,
      JSON.stringify(payload)
    );
  }
}

export async function getRecentOrphanWebhooks(limit = 20) {
  try {
    const rows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT id, provider, event_type, payload, created_at
       FROM "OrphanWebhookEvent"
       ORDER BY created_at DESC
       LIMIT $1`,
      limit
    );
    return rows;
  } catch {
    return [];
  }
}
