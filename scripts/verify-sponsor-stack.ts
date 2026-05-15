import { env, getMode } from "../lib/env";
import { db } from "../lib/db";

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: CheckResult[] = [];
const STRICT_STATUS = "LIVE";

function check(name: string, passed: boolean, detail: string) {
  results.push({ name, passed, detail });
  const icon = passed ? "\u2705" : "\u274C";
  console.log(`  ${icon} ${name}: ${detail}`);
}

function requireLive(name: string, status: unknown) {
  const normalized = String(status ?? "").toUpperCase();
  check(name, normalized === STRICT_STATUS, normalized || "MISSING");
  return normalized === STRICT_STATUS;
}

async function main() {
  console.log("\nSponsor Stack Verification");
  console.log("==========================\n");
  console.log(`Mode: ${getMode()}\n`);

  if (getMode() === "demo") {
    console.log("ERROR: DEMO_MODE cannot prove sponsor stack. Set LIVE_DEMO_MODE=true for strict verification.\n");
    check("mode", false, "DEMO_MODE - sponsor proof impossible");
    process.exit(1);
  }

  let allOk = true;

  console.log("Phase 1: Required sponsor configuration\n");

  const required: [string, string | undefined | boolean][] = [
    ["GEMINI_API_KEY", env.GEMINI_API_KEY],
    ["STRIPE_SECRET_KEY", env.STRIPE_SECRET_KEY],
    ["STRIPE_WEBHOOK_SECRET", env.STRIPE_WEBHOOK_SECRET],
    ["VOICE_BRIDGE_URL", env.VOICE_BRIDGE_URL],
    ["VOICE_BRIDGE_SECRET", env.VOICE_BRIDGE_SECRET],
    ["TWILIO_ACCOUNT_SID", env.TWILIO_ACCOUNT_SID],
    ["TWILIO_AUTH_TOKEN", env.TWILIO_AUTH_TOKEN],
    ["TWILIO_PHONE_NUMBER", env.TWILIO_PHONE_NUMBER],
    ["TWILIO_TEST_OUTBOUND_NUMBER", env.TWILIO_TEST_OUTBOUND_NUMBER],
    ["DEEPGRAM_API_KEY", env.DEEPGRAM_API_KEY],
    ["CLAIMRUNNER_VOICE_BRIDGE_SECRET", env.CLAIMRUNNER_VOICE_BRIDGE_SECRET],
    ["AGENTMAIL_API_KEY", env.AGENTMAIL_API_KEY],
    ["AGENTMAIL_BASE_URL", env.AGENTMAIL_BASE_URL],
    ["AGENTMAIL_INBOX_ID", env.AGENTMAIL_INBOX_ID],
    ["AGENTMAIL_WEBHOOK_SECRET", env.AGENTMAIL_WEBHOOK_SECRET],
    ["MOSS_API_KEY", env.MOSS_API_KEY],
    ["MOSS_BASE_URL", env.MOSS_BASE_URL],
    ["SUPERMEMORY_API_KEY", env.SUPERMEMORY_API_KEY],
    ["SUPERMEMORY_BASE_URL", env.SUPERMEMORY_BASE_URL],
    ["BROWSER_USE_API_KEY", env.BROWSER_USE_API_KEY],
  ];

  for (const [name, value] of required) {
    const configured = typeof value === "string" && value.length > 0;
    check(name, configured, configured ? "CONFIGURED" : "MISSING");
    if (!configured) {
      allOk = false;
    }
  }

  if (!allOk) {
    console.log("\nFAIL: Missing sponsor configuration.\n");
    process.exit(1);
  }

  console.log("\nPhase 2: Readiness labels must all be LIVE\n");

  const appBaseUrl = env.APP_BASE_URL || "http://localhost:3000";
  const attorneyKey = env.ATTORNEY_SECRET_KEY || "";

  async function api(path: string, options?: RequestInit) {
    const url = `${appBaseUrl}${path}`;
    const response = await fetch(url, {
      ...options,
      headers: {
        "content-type": "application/json",
        ...(attorneyKey ? { "x-attorney-secret-key": attorneyKey } : {}),
        ...((options?.headers as Record<string, string> | undefined) ?? {}),
      },
      cache: "no-store",
    });

    return {
      ok: response.ok,
      status: response.status,
      body: await response.json().catch(() => ({} as Record<string, unknown>)),
    };
  }

  const readiness = await api("/api/readiness");
  check("readiness endpoint", readiness.ok, `status=${readiness.status}`);
  if (!readiness.ok) {
    process.exit(1);
  }

  const providers = readiness.body.providers as Record<string, Record<string, unknown>>;
  const claimedProviders = [
    "agentmail",
    "moss",
    "supermemory",
    "stripe",
    "browserUse",
    "voiceBridge",
  ];

  for (const key of claimedProviders) {
    const provider = providers[key] ?? {};
    const ok = requireLive(`readiness:${key}`, provider.status);
    if (!ok) {
      allOk = false;
    }
  }

  console.log("\nPhase 3: Stored proof artifacts\n");

  const stripeProof = await db.webhookEvent.findFirst({
    where: { provider: "stripe", eventType: "checkout.session.completed", status: "processed" },
    orderBy: { createdAt: "desc" },
  });
  check("stripe webhook proof", Boolean(stripeProof), stripeProof ? stripeProof.createdAt.toISOString() : "missing");
  if (!stripeProof?.caseId) {
    allOk = false;
  }

  let latestCase = null as Awaited<ReturnType<typeof db.case.findUnique>> | null;
  if (stripeProof?.caseId) {
    latestCase = await db.case.findUnique({
      where: { id: stripeProof.caseId },
      include: {
        payments: true,
        medicalRecords: true,
        documents: true,
        comms: true,
        tasks: true,
        insuranceClaim: true,
      },
    });
  }

  const latestStripePayment = latestCase?.payments.find((payment) => payment.status === "PAID" && payment.stripeSessionId);
  check("stripe payment paid", Boolean(latestStripePayment), latestStripePayment ? latestStripePayment.status : "missing");
  check("case retainer signed", latestCase?.status === "RETAINER_SIGNED" || latestCase?.status === "AGENTS_DISPATCHED" || latestCase?.status === "RECORDS_PENDING" || latestCase?.status === "REVIEW_READY", latestCase?.status ?? "missing");
  check(
    "dispatch after payment",
    Boolean(latestCase?.dispatchStartedAt && latestCase?.paymentConfirmedAt && latestCase.dispatchStartedAt >= latestCase.paymentConfirmedAt),
    latestCase?.dispatchStartedAt && latestCase?.paymentConfirmedAt
      ? `dispatch=${latestCase.dispatchStartedAt.toISOString()} payment=${latestCase.paymentConfirmedAt.toISOString()}`
      : "missing timestamps"
  );
  if (!latestStripePayment || !latestCase?.dispatchStartedAt || !latestCase?.paymentConfirmedAt || latestCase.dispatchStartedAt < latestCase.paymentConfirmedAt) {
    allOk = false;
  }

  const agentmailProof = await db.webhookEvent.findFirst({
    where: { provider: "agentmail", eventType: "message.received", status: "processed" },
    orderBy: { createdAt: "desc" },
  });
  check("agentmail inbound proof", Boolean(agentmailProof), agentmailProof ? agentmailProof.createdAt.toISOString() : "missing");
  const hasInboundComm = Boolean(latestCase?.comms.some((comm) => comm.direction === "INBOUND"));
  const hasEtaDays = Boolean(latestCase?.medicalRecords.some((record) => Number(record.etaDays ?? 0) > 0));
  check("agentmail inbound stored", hasInboundComm, hasInboundComm ? "INBOUND" : "missing");
  check("medical ETA extracted", hasEtaDays, hasEtaDays ? "etaDays present" : "missing");
  if (!agentmailProof || !hasInboundComm || !hasEtaDays) {
    allOk = false;
  }

  const browserUseProof = await db.webhookEvent.findFirst({
    where: { provider: "browser_use", eventType: "session.completed", status: "processed" },
    orderBy: { createdAt: "desc" },
  });
  const browserUsePayload = (browserUseProof?.payload ?? {}) as Record<string, unknown>;
  const browserUseDocument = latestCase?.documents.find((document) => {
    const metadata = (document.metadata ?? {}) as Record<string, unknown>;
    return metadata.source === "browser_use";
  });
  check("browser use proof", Boolean(browserUseProof), browserUseProof ? browserUseProof.createdAt.toISOString() : "missing");
  check(
    "browser use artifact stored",
    Boolean(browserUseDocument && browserUsePayload.sessionId),
    browserUseDocument && browserUsePayload.sessionId
      ? `sessionId=${String(browserUsePayload.sessionId)}`
      : "missing session artifact"
  );
  if (!browserUseProof || !browserUseDocument || !browserUsePayload.sessionId) {
    allOk = false;
  }

  const mossProof = await db.webhookEvent.findFirst({
    where: { provider: "moss", eventType: "transcript.searched", status: "processed" },
    orderBy: { createdAt: "desc" },
  });
  const mossSearch = latestCase
    ? await api(`/api/cases/${latestCase.id}/search?q=${encodeURIComponent("claim number")}`)
    : { ok: false, body: {} as Record<string, unknown> };
  const mossResults = Array.isArray(mossSearch.body.results)
    ? (mossSearch.body.results as Array<Record<string, unknown>>)
    : [];
  const mossHasClaimSnippet = mossResults.some((result) => JSON.stringify(result).toUpperCase().includes("CLM-48291"));
  check("moss live proof", Boolean(mossProof), mossProof ? mossProof.createdAt.toISOString() : "missing");
  check("moss claim snippet", mossSearch.ok && mossHasClaimSnippet, mossHasClaimSnippet ? "CLM-48291" : "missing");
  if (!mossProof || !mossHasClaimSnippet) {
    allOk = false;
  }

  const supermemoryProof = await db.webhookEvent.findFirst({
    where: { provider: "supermemory", eventType: "memory.read_back", status: "processed" },
    orderBy: { createdAt: "desc" },
  });
  const supermemoryPayload = (supermemoryProof?.payload ?? {}) as Record<string, unknown>;
  const forbidden = ["full transcript", "dob", "injury details", "medical details"];
  const payloadJson = JSON.stringify(supermemoryPayload).toLowerCase();
  const sanitized = forbidden.every((item) => !payloadJson.includes(item));
  check("supermemory read-back proof", Boolean(supermemoryProof), supermemoryProof ? supermemoryProof.createdAt.toISOString() : "missing");
  check("supermemory sanitized proof", sanitized, sanitized ? "sanitized" : "forbidden content present");
  if (!supermemoryProof || !sanitized) {
    allOk = false;
  }

  const voiceBridgeProof = await db.webhookEvent.findFirst({
    where: { provider: "voice_bridge", eventType: "call.completed", status: "processed" },
    orderBy: { createdAt: "desc" },
  });
  const hasClaimNumber = Boolean(latestCase?.insuranceClaim?.claimNumber);
  const completedInsuranceTask = Boolean(
    latestCase?.tasks.some((task) => task.type === "INSURANCE_CARRIER" && task.status === "COMPLETED")
  );
  check("voice bridge proof", Boolean(voiceBridgeProof), voiceBridgeProof ? voiceBridgeProof.createdAt.toISOString() : "missing");
  check("claim number extracted", hasClaimNumber, hasClaimNumber ? String(latestCase?.insuranceClaim?.claimNumber) : "missing");
  check("insurance task completed", completedInsuranceTask, completedInsuranceTask ? "COMPLETED" : "missing");
  if (!voiceBridgeProof || !hasClaimNumber || !completedInsuranceTask) {
    allOk = false;
  }

  console.log("");

  const allPassed = results.filter((result) => result.passed).length;
  const total = results.length;

  if (allOk) {
    console.log(`PASS: Sponsor stack verification complete (${allPassed}/${total} checks passed).\n`);
    process.exit(0);
  }

  const failures = results.filter((result) => !result.passed).map((result) => result.name);
  console.log(`FAIL: ${failures.join(", ")}\n`);
  process.exit(1);
}

main().catch((error) => {
  console.error("Sponsor stack verification failed:", error);
  process.exit(1);
});
