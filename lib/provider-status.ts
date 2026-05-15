import { Prisma } from "@prisma/client";
import { verifyAgentPhoneConfig } from "@/lib/agentphone";
import { db } from "@/lib/db";
import {
  checkDatabaseHealth,
  env,
  getMode,
  type ProviderStatusValue,
  type ReadinessResponse
} from "@/lib/env";
import { checkVoiceBridgeHealth } from "@/lib/voice-bridge";

function readinessProvider<T extends object>(input: {
  configured: boolean;
  liveVerified: boolean;
  status: ProviderStatusValue;
  detail?: string;
} & T) {
  return input;
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

type ProviderEventInput = {
  provider: string;
  eventType: string;
  status?: string;
  payload?: Record<string, unknown> | null;
  caseId?: string | null;
  taskId?: string | null;
  error?: string | null;
};

export async function recordProviderEvent(input: ProviderEventInput) {
  try {
    return await db.webhookEvent.create({
      data: {
        provider: input.provider,
        eventType: input.eventType,
        status: input.status ?? "processed",
        caseId: input.caseId ?? null,
        taskId: input.taskId ?? null,
        error: input.error ?? null,
        payload: input.payload ? toJsonValue(input.payload) : Prisma.JsonNull
      }
    });
  } catch {
    console.error(`[provider-status] Failed to store webhook event for ${input.provider}/${input.eventType}`);
    return null;
  }
}

export async function getLatestProviderEvent(
  provider: string,
  eventTypes?: string[],
  statuses?: string[]
) {
  try {
    return await db.webhookEvent.findFirst({
      where: {
        provider,
        ...(eventTypes && eventTypes.length > 0 ? { eventType: { in: eventTypes } } : {}),
        ...(statuses && statuses.length > 0 ? { status: { in: statuses } } : {})
      },
      orderBy: { createdAt: "desc" }
    });
  } catch {
    return null;
  }
}

export async function getRecentProviderEvents(provider: string, limit = 10) {
  try {
    return await db.webhookEvent.findMany({
      where: { provider },
      orderBy: { createdAt: "desc" },
      take: limit
    });
  } catch {
    return [];
  }
}

export async function getReadinessStatus(): Promise<ReadinessResponse> {
  const mode = getMode();
  const blockers: string[] = [];
  const warnings: string[] = [];
  const appUrl = env.NEXT_PUBLIC_APP_URL || env.APP_BASE_URL;

  const databaseOk = await checkDatabaseHealth();
  if (!databaseOk) blockers.push("Database not reachable");

  const agentphoneConfigured = Boolean(env.AGENTPHONE_API_KEY && env.AGENTPHONE_BASE_URL);
  let agentphoneLiveVerified = false;
  let agentphoneDetail = "AgentPhone not configured";

  if (agentphoneConfigured) {
    try {
      const config = await verifyAgentPhoneConfig();
      agentphoneLiveVerified = config.ok;
      agentphoneDetail = config.detail;
    } catch {
      agentphoneLiveVerified = false;
      agentphoneDetail = "AgentPhone verification failed";
    }
  }

  const agentmailConfigured = Boolean(
    env.AGENTMAIL_API_KEY &&
    env.AGENTMAIL_BASE_URL &&
    env.AGENTMAIL_INBOX_ID &&
    env.AGENTMAIL_WEBHOOK_SECRET
  );
  const geminiConfigured = Boolean(env.GEMINI_API_KEY);
  const mossConfigured = Boolean(env.MOSS_API_KEY && env.MOSS_BASE_URL);
  const supermemoryConfigured = Boolean(env.SUPERMEMORY_API_KEY && env.SUPERMEMORY_BASE_URL);
  const stripeConfigured = Boolean(env.STRIPE_SECRET_KEY);
  const spongeConfigured = Boolean(env.SPONGE_API_KEY && env.SPONGE_BASE_URL);
  const browserUseConfigured = Boolean(env.BROWSER_USE_API_KEY);
  const voiceBridgeConfigured = Boolean(env.VOICE_BRIDGE_URL);

  let voiceBridgeHealthOk = false;
  let voiceBridgeDetail = voiceBridgeConfigured ? "Voice bridge configured" : "Voice bridge not configured";

  if (voiceBridgeConfigured) {
    try {
      const health = await checkVoiceBridgeHealth();
      voiceBridgeHealthOk = health.status === "ok";
      voiceBridgeDetail = voiceBridgeHealthOk
        ? "Voice bridge health check passed"
        : `Voice bridge health returned ${health.status}`;
    } catch (error) {
      voiceBridgeHealthOk = false;
      voiceBridgeDetail = error instanceof Error ? error.message : "Voice bridge health check failed";
    }
  }

  const [
    stripeProof,
    agentmailInboundProof,
    agentmailOutboundProof,
    mossSearchProof,
    mossIndexProof,
    supermemoryReadProof,
    supermemorySyncProof,
    browserUseProof,
    voiceBridgeProof
  ] = await Promise.all([
    getLatestProviderEvent("stripe", ["checkout.session.completed"], ["processed"]),
    getLatestProviderEvent("agentmail", ["message.received"], ["processed"]),
    getLatestProviderEvent("agentmail", ["message.sent"], ["processed"]),
    getLatestProviderEvent("moss", ["transcript.searched"], ["processed"]),
    getLatestProviderEvent("moss", ["transcript.indexed"], ["processed"]),
    getLatestProviderEvent("supermemory", ["memory.read_back"], ["processed"]),
    getLatestProviderEvent("supermemory", ["memory.synced"], ["processed"]),
    getLatestProviderEvent("browser_use", ["session.completed"], ["processed"]),
    getLatestProviderEvent("voice_bridge", ["call.completed"], ["processed"])
  ]);

  const stripeLiveVerified = Boolean(stripeProof);
  const agentmailLiveVerified = Boolean(agentmailInboundProof);
  const mossLiveVerified = Boolean(mossSearchProof);
  const supermemoryLiveVerified = Boolean(supermemoryReadProof);
  const browserUseLiveVerified = Boolean(browserUseProof);
  const voiceBridgeLiveVerified = Boolean(voiceBridgeProof);

  if (mode !== "demo") {
    if (!agentphoneConfigured) blockers.push("AgentPhone not configured");
    if (!geminiConfigured) blockers.push("Gemini not configured");
    if (!env.AGENTPHONE_INBOUND_NUMBER) blockers.push("AGENTPHONE_INBOUND_NUMBER not set");
    if (!env.AGENTPHONE_TEST_OUTBOUND_NUMBER) blockers.push("AGENTPHONE_TEST_OUTBOUND_NUMBER not set");
    if (!agentmailConfigured && !env.AGENTMAIL_ALLOW_MOCK) {
      blockers.push("AgentMail not configured and mock not allowed");
    }
    if (!agentphoneLiveVerified) {
      blockers.push("AgentPhone live verification failed");
    }
  }

  if (!mossConfigured) warnings.push("Moss not configured - using DB fallback search");
  if (!supermemoryConfigured) warnings.push("Supermemory not configured - memory storage skipped");
  if (!stripeConfigured && !spongeConfigured) {
    if (mode === "live_demo" || mode === "production") {
      blockers.push("No payment provider configured (Stripe or Sponge)");
    } else {
      warnings.push("No payment provider configured - using mock retainer");
    }
  }

  if (!browserUseConfigured) {
    warnings.push("Browser Use integration is a stub until Browser Use Cloud v3 is wired");
  } else if (!browserUseLiveVerified) {
    warnings.push("Browser Use configured, but no live mock-portal task proof recorded");
  }

  if (agentmailConfigured && !agentmailLiveVerified) {
    warnings.push("AgentMail outbound may work, but inbound reply webhook is not yet proven");
  }

  if (geminiConfigured) {
    warnings.push("Gemini is configured, but structured-output live call is not preflighted here");
  }

  if (stripeConfigured && !stripeLiveVerified) {
    warnings.push("Stripe is configured, but LIVE requires webhook-confirmed payment");
  }

  if (mossConfigured && !mossLiveVerified) {
    warnings.push("Moss indexed/search proof has not been recorded yet");
  }

  if (supermemoryConfigured && !supermemoryLiveVerified) {
    warnings.push("Supermemory write/read-back proof has not been recorded yet");
  }

  return {
    ok: blockers.length === 0 && databaseOk,
    mode,
    providers: {
      database: readinessProvider({
        configured: true,
        liveVerified: databaseOk,
        status: databaseOk ? "LIVE" : "ERROR",
        detail: databaseOk ? "Connected" : "Unreachable"
      }),
      agentphone: readinessProvider({
        configured: agentphoneConfigured,
        liveVerified: agentphoneLiveVerified,
        status: agentphoneLiveVerified ? "LIVE" : agentphoneConfigured ? "ERROR" : "MISSING",
        detail: agentphoneDetail,
        inboundNumber: env.AGENTPHONE_INBOUND_NUMBER ?? null,
        webhookUrl: `${appUrl}/api/intake/webhook`
      }),
      agentmail: readinessProvider({
        configured: agentmailConfigured,
        liveVerified: agentmailLiveVerified,
        status: agentmailLiveVerified ? "LIVE" : agentmailConfigured ? "CONFIGURED" : env.AGENTMAIL_ALLOW_MOCK ? "MOCK" : "MISSING",
        detail: agentmailLiveVerified
          ? "Inbound reply webhook processed"
          : agentmailConfigured
            ? agentmailOutboundProof
              ? "Outbound proof exists - awaiting inbound reply proof"
              : "Configured only - awaiting outbound and inbound proof"
            : env.AGENTMAIL_ALLOW_MOCK
              ? "MOCK"
              : "MISSING"
      }),
      gemini: readinessProvider({
        configured: geminiConfigured,
        liveVerified: false,
        status: geminiConfigured ? "CONFIGURED" : "MISSING",
        detail: geminiConfigured
          ? "Configured only - structured-output live call not preflighted"
          : "MISSING"
      }),
      moss: readinessProvider({
        configured: mossConfigured,
        liveVerified: mossLiveVerified,
        status: mossLiveVerified ? "LIVE" : mossConfigured ? "CONFIGURED" : "DB_FALLBACK",
        fallback: !mossConfigured,
        detail: mossLiveVerified
          ? "Live transcript search proof recorded"
          : mossConfigured
            ? mossIndexProof
              ? "Indexed proof exists - awaiting live search proof"
              : "Configured only - live add/search not verified"
            : "DB_FALLBACK"
      }),
      supermemory: readinessProvider({
        configured: supermemoryConfigured,
        liveVerified: supermemoryLiveVerified,
        status: supermemoryLiveVerified ? "LIVE" : supermemoryConfigured ? "CONFIGURED" : "SKIPPED",
        fallback: !supermemoryConfigured,
        detail: supermemoryLiveVerified
          ? "Live memory read-back proof recorded"
          : supermemoryConfigured
            ? supermemorySyncProof
              ? "Write proof exists - awaiting read-back proof"
              : "Configured only - live memory write not verified"
            : "SKIPPED"
      }),
      payment: readinessProvider({
        configured: stripeConfigured || spongeConfigured,
        liveVerified: stripeLiveVerified,
        status: stripeLiveVerified ? "LIVE" : stripeConfigured ? "CONFIGURED" : spongeConfigured || mode === "demo" ? "MOCK" : "MISSING",
        fallback: !stripeConfigured,
        detail: stripeLiveVerified
          ? "Stripe webhook-confirmed payment recorded"
          : stripeConfigured
            ? "Stripe configured - LIVE requires webhook-confirmed payment"
            : "MOCK"
      }),
      stripe: readinessProvider({
        configured: stripeConfigured,
        liveVerified: stripeLiveVerified,
        status: stripeLiveVerified ? "LIVE" : stripeConfigured ? "CONFIGURED" : "MISSING",
        detail: stripeLiveVerified
          ? "checkout.session.completed webhook processed"
          : stripeConfigured
            ? "Configured only - webhook confirmation required for LIVE"
            : "MISSING"
      }),
      browserUse: readinessProvider({
        configured: browserUseConfigured,
        liveVerified: browserUseLiveVerified,
        status: browserUseLiveVerified ? "LIVE" : browserUseConfigured ? "CONFIGURED" : "STUB",
        detail: browserUseLiveVerified
          ? "Browser Use Cloud v3 mock-portal task completed"
          : browserUseConfigured
            ? "Configured only - awaiting live mock-portal task proof"
            : "STUB"
      }),
      voiceBridge: readinessProvider({
        configured: voiceBridgeConfigured,
        liveVerified: voiceBridgeLiveVerified,
        status: voiceBridgeLiveVerified ? "LIVE" : voiceBridgeConfigured ? voiceBridgeHealthOk ? "CONFIGURED" : "ERROR" : "MISSING",
        detail: voiceBridgeLiveVerified
          ? "Live call callback processed"
          : voiceBridgeHealthOk
            ? "Voice bridge health check passed - awaiting live call proof"
            : voiceBridgeDetail
      })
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
  await recordProviderEvent({
    provider,
    eventType,
    payload,
    status: "orphan"
  });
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
