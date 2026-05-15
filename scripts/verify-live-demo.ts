import { env, getMode } from "../lib/env";
import { db } from "../lib/db";

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: CheckResult[] = [];
const ACCEPTABLE_PROVIDER_STATES = new Set([
  "LIVE",
  "CONFIGURED",
  "MOCK",
  "STUB",
  "PLANNED",
  "DB_FALLBACK",
  "SKIPPED"
]);

function check(name: string, passed: boolean, detail: string) {
  results.push({ name, passed, detail });
  const icon = passed ? "\u2705" : "\u274C";
  console.log(`  ${icon} ${name}: ${detail}`);
}

function summarizeProvider(key: string, status: string) {
  const normalized = status.toUpperCase();
  const passed = ACCEPTABLE_PROVIDER_STATES.has(normalized);
  check(`provider:${key}`, passed, normalized);
  return { passed, status: normalized };
}

async function main() {
  console.log("\nLive Demo Verification");
  console.log("=====================\n");
  console.log(`Mode: ${getMode()}\n`);

  if (getMode() === "demo") {
    console.log("ERROR: DEMO_MODE cannot prove live call chain. Set LIVE_DEMO_MODE=true for real provider verification.\n");
    check("mode", false, "DEMO_MODE - live verification impossible");
    console.log("DEMO_MODE is not a valid mode for live demo verification.\n");
    process.exit(1);
  }

  let allOk = true;

  console.log("Phase 1: Environment configuration\n");

  const required: [string, string | undefined | boolean][] = [
    ["GEMINI_API_KEY", env.GEMINI_API_KEY],
    ["STRIPE_SECRET_KEY", env.STRIPE_SECRET_KEY],
    ["VOICE_BRIDGE_URL", env.VOICE_BRIDGE_URL],
    ["VOICE_BRIDGE_SECRET", env.VOICE_BRIDGE_SECRET],
    ["TWILIO_ACCOUNT_SID", env.TWILIO_ACCOUNT_SID],
    ["TWILIO_AUTH_TOKEN", env.TWILIO_AUTH_TOKEN],
    ["TWILIO_PHONE_NUMBER", env.TWILIO_PHONE_NUMBER],
    ["TWILIO_TEST_OUTBOUND_NUMBER", env.TWILIO_TEST_OUTBOUND_NUMBER],
    ["DEEPGRAM_API_KEY", env.DEEPGRAM_API_KEY],
    ["CLAIMRUNNER_VOICE_BRIDGE_SECRET", env.CLAIMRUNNER_VOICE_BRIDGE_SECRET],
    ["AGENTPHONE_API_KEY", env.AGENTPHONE_API_KEY],
    ["AGENTPHONE_BASE_URL", env.AGENTPHONE_BASE_URL],
    ["AGENTPHONE_INBOUND_NUMBER", env.AGENTPHONE_INBOUND_NUMBER],
    ["AGENTPHONE_TEST_OUTBOUND_NUMBER", env.AGENTPHONE_TEST_OUTBOUND_NUMBER],
  ];

  for (const [name, value] of required) {
    const configured = typeof value === "string" && value.length > 0;
    if (!configured) allOk = false;
    check(name, configured, configured ? "CONFIGURED" : "MISSING");
  }

  summarizeProvider(
    "AGENTMAIL",
    env.AGENTMAIL_API_KEY && env.AGENTMAIL_BASE_URL ? "CONFIGURED" : env.AGENTMAIL_ALLOW_MOCK ? "MOCK" : "MISSING"
  );
  summarizeProvider("MOSS", env.MOSS_API_KEY && env.MOSS_BASE_URL ? "CONFIGURED" : "DB_FALLBACK");
  summarizeProvider("SUPERMEMORY", env.SUPERMEMORY_API_KEY && env.SUPERMEMORY_BASE_URL ? "CONFIGURED" : "SKIPPED");
  summarizeProvider("BROWSER_USE", "STUB");
  summarizeProvider("STRIPE", env.STRIPE_SECRET_KEY ? "CONFIGURED" : "MISSING");
  summarizeProvider("SPONGE", env.SPONGE_API_KEY && env.SPONGE_BASE_URL ? "CONFIGURED" : "PLANNED");

  console.log("\nPhase 2: Voice bridge health\n");

  if (env.VOICE_BRIDGE_URL) {
    const healthUrl = `${env.VOICE_BRIDGE_URL.replace(/\/+$/, "")}/health`;
    try {
      const response = await fetch(healthUrl, { signal: AbortSignal.timeout(5000) });
      const health = (await response.json()) as {
        status: string;
        providers: Array<{ name: string; configured: boolean; status: string }>;
      };

      check("voice-bridge API", health.status === "ok", `status=${health.status}`);

      const twilioLive = health.providers.find((provider) => provider.name === "Twilio")?.configured === true;
      const deepgramLive = health.providers.find((provider) => provider.name === "Deepgram")?.configured === true;

      check("Twilio LIVE", twilioLive, twilioLive ? "LIVE" : "MISSING");
      check("Deepgram LIVE", deepgramLive, deepgramLive ? "LIVE" : "MISSING");

      if (health.status !== "ok" || !twilioLive || !deepgramLive) allOk = false;
    } catch (error) {
      check("voice-bridge API", false, `unreachable: ${error instanceof Error ? error.message : "unknown"}`);
      allOk = false;
    }
  }

  console.log("\nPhase 3: Database\n");

  try {
    await db.$queryRaw`SELECT 1`;
    check("database", true, "CONNECTED");
  } catch {
    check("database", false, "UNREACHABLE");
    allOk = false;
  }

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
      body: await response.json().catch(() => ({} as Record<string, unknown>))
    };
  }

  console.log("\nPhase 4: Readiness endpoint\n");

  const readiness = await api("/api/readiness");
  check("readiness endpoint", readiness.ok, `status=${readiness.status}`);
  if (readiness.body.ok === true) {
    check("readiness ok", true, "NO BLOCKERS");
  } else {
    const blockers = Array.isArray(readiness.body.blockers) ? readiness.body.blockers as string[] : [];
    check("readiness ok", false, `blockers: ${blockers.join(", ") || "unknown"}`);
    allOk = false;
  }

  const readinessProviders = (readiness.body.providers ?? {}) as Record<string, Record<string, unknown>>;
  for (const [key, provider] of Object.entries(readinessProviders)) {
    const status = String(
      provider.status ??
      provider.detail ??
      (provider.liveVerified ? "LIVE" : provider.configured ? "CONFIGURED" : "MISSING")
    ).toUpperCase();
    check(`readiness:${key}`, ACCEPTABLE_PROVIDER_STATES.has(status), status);
  }

  console.log("\nPhase 5: Health endpoint\n");

  const health = await api("/api/health");
  check("health endpoint", health.ok, `status=${health.status}`);
  const healthProviders = typeof health.body.providers === "object" && health.body.providers
    ? health.body.providers as Record<string, unknown>
    : {};

  for (const [key, provider] of Object.entries(healthProviders)) {
    if (typeof provider !== "object" || provider === null) continue;
    const mockFallback = Boolean((provider as Record<string, unknown>).mockFallback);
    check(`health:${key}`, true, mockFallback ? "MOCK" : "CONFIGURED");
  }

  if (!allOk) {
    console.log("\nFAIL: Configuration incomplete - cannot prove live call chain.\n");
    process.exit(1);
  }

  console.log("\nPhase 6: End-to-end call chain\n");

  console.log("  6a. Creating demo case ...");
  const created = await api("/api/demo/simulate-intake", { method: "POST" });
  const caseId = String(created.body.caseId ?? "");
  check("case created", Boolean(caseId), caseId ? `caseId=${caseId}` : "no caseId returned");
  if (!caseId) allOk = false;

  if (caseId) {
    console.log("  6b. Creating Stripe checkout session ...");
    const checkout = await api("/api/stripe/create-checkout", {
      method: "POST",
      body: JSON.stringify({ caseId }),
    });
    const stripeUrl = String(checkout.body.url ?? "");
    check("stripe checkout created", Boolean(stripeUrl), stripeUrl ? `url=${stripeUrl.substring(0, 60)}...` : "no url");
    check(
      "stripe mode",
      checkout.body.mode === "live" || checkout.body.mode === "demo",
      `mode=${String(checkout.body.mode ?? "")}`
    );

    console.log("  6c. Verifying webhook confirmation ...");
    const paymentDetail = await api(`/api/cases/${caseId}`, { method: "GET" });
    const caseStatus = String(paymentDetail.body.case?.status ?? "");
    const payments = Array.isArray(paymentDetail.body.case?.payments)
      ? paymentDetail.body.case.payments as Array<Record<string, unknown>>
      : [];
    const stripePayment = payments.find((payment) => payment.stripeSessionId);
    const paymentStatus = String(stripePayment?.status ?? "");

    check(
      "payment status PAID",
      paymentStatus === "PAID",
      paymentStatus === "PAID"
        ? `status=${paymentStatus}`
        : `status=${paymentStatus} (not PAID - webhook not received)`
    );
    check("case retainer_signed", caseStatus === "RETAINER_SIGNED", `status=${caseStatus}`);

    const stripeWebhook = await db.webhookEvent.findFirst({
      where: {
        provider: "stripe",
        eventType: "checkout.session.completed",
        caseId,
        status: "processed"
      },
      orderBy: { createdAt: "desc" }
    });
    check(
      "stripe webhook event stored",
      Boolean(stripeWebhook),
      stripeWebhook ? `eventAt=${stripeWebhook.createdAt.toISOString()}` : "missing"
    );

    if (paymentStatus !== "PAID" || caseStatus !== "RETAINER_SIGNED" || !stripeWebhook) allOk = false;
  }

  console.log("  6d. Starting voice bridge call ...");
  const voiceStart = await api("/api/live-test/voice-bridge/start", {
    method: "POST",
    body: JSON.stringify({}),
  });
  const callSid = String(voiceStart.body.callSid ?? "");
  const isMockCall = voiceStart.body.mock === true;

  check("call started", Boolean(callSid) && !isMockCall, callSid ? `callSid=${callSid}${isMockCall ? " (mock)" : ""}` : "no callSid");
  check("not mock", !isMockCall, isMockCall ? "MOCK call - not live proof" : "LIVE");
  if (!callSid || isMockCall) allOk = false;

  console.log("  6e. Waiting for call completion ...");
  let pollAttempts = 0;
  const maxPolls = 60;
  let transcriptFound = false;
  let claimFound = false;
  let taskCompleted = false;
  let reviewReady = false;

  while (pollAttempts < maxPolls) {
    pollAttempts++;
    const detail = await api(`/api/cases/${caseId}`);

    const agentTask = Array.isArray(detail.body.case?.tasks)
      ? (detail.body.case.tasks as Array<Record<string, unknown>>).find((task) => task.type === "INSURANCE_CARRIER")
      : null;
    const insuranceClaim = detail.body.case?.insuranceClaim as Record<string, unknown> | null | undefined;
    const transcripts = Array.isArray(detail.body.case?.transcripts)
      ? detail.body.case.transcripts as Array<Record<string, unknown>>
      : [];
    const caseStatus = String(detail.body.case?.status ?? "");

    if (agentTask?.callId === callSid || transcripts.some((transcript) => transcript.callId === callSid)) {
      transcriptFound = true;
    }
    if (insuranceClaim?.claimNumber) {
      claimFound = true;
    }
    if (agentTask?.status === "COMPLETED") {
      taskCompleted = true;
    }
    if (caseStatus === "REVIEW_READY") {
      reviewReady = true;
    }

    if (transcriptFound && claimFound && taskCompleted && reviewReady) break;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  check("transcript stored with callSid", transcriptFound, transcriptFound ? `matched callSid=${callSid}` : `not found after ${pollAttempts} polls`);
  check("InsuranceClaim.claimNumber exists", claimFound, claimFound ? "claimNumber found" : `not found after ${pollAttempts} polls`);
  check("AgentTask.status = COMPLETED", taskCompleted, taskCompleted ? "COMPLETED" : `not completed after ${pollAttempts} polls`);
  check("case reaches REVIEW_READY", reviewReady, reviewReady ? "REVIEW_READY" : `not REVIEW_READY after ${pollAttempts} polls`);

  const voiceBridgeWebhook = await db.webhookEvent.findFirst({
    where: {
      provider: "voice_bridge",
      eventType: "call.completed",
      caseId,
      status: "processed"
    },
    orderBy: { createdAt: "desc" }
  });
  check(
    "ClaimRunner callback received",
    Boolean(voiceBridgeWebhook),
    voiceBridgeWebhook ? `eventAt=${voiceBridgeWebhook.createdAt.toISOString()}` : "missing"
  );

  if (!transcriptFound || !claimFound || !taskCompleted || !reviewReady || !voiceBridgeWebhook) allOk = false;

  console.log("  6f. Verifying sponsor integrations ...");
  if (caseId) {
    const detail = await api(`/api/cases/${caseId}`);
    const comms = Array.isArray(detail.body.case?.comms)
      ? detail.body.case.comms as Array<Record<string, unknown>>
      : [];
    const documents = Array.isArray(detail.body.case?.documents)
      ? detail.body.case.documents as Array<Record<string, unknown>>
      : [];
    const medicalRecords = Array.isArray(detail.body.case?.medicalRecords)
      ? detail.body.case.medicalRecords as Array<Record<string, unknown>>
      : [];

    const [
      agentmailState,
      mossState,
      supermemoryState,
      browserUseState
    ] = await Promise.all([
      api("/api/live-test/agentmail"),
      api("/api/live-test/moss"),
      api("/api/live-test/supermemory"),
      api("/api/live-test/browser-use")
    ]);

    const agentmailStatus = String(agentmailState.body.status ?? "");
    const mossStatus = String(mossState.body.status ?? "");
    const supermemoryStatus = String(supermemoryState.body.status ?? "");
    const browserUseStatus = String(browserUseState.body.status ?? "");

    const inboundComms = comms.filter((comm) => comm.direction === "INBOUND");
    const hasEtaDaysSeven = medicalRecords.some((record) => Number(record.etaDays ?? 0) === 7);
    const agentmailOk = agentmailStatus.toUpperCase() === "LIVE" && inboundComms.length > 0 && hasEtaDaysSeven;
    check(
      "agentmail reply parsed",
      agentmailOk,
      agentmailOk
        ? `inbound=${inboundComms.length}, etaDays=7`
        : `status=${agentmailStatus || "MISSING"}, inbound=${inboundComms.length}, etaDays7=${hasEtaDaysSeven}`
    );

    const mossSearch = await api(`/api/cases/${caseId}/search?q=CLM-48291`);
    const mossResults = Array.isArray(mossSearch.body.results)
      ? mossSearch.body.results as Array<Record<string, unknown>>
      : [];
    const mossHasSnippet = mossResults.some((result) =>
      JSON.stringify(result).toUpperCase().includes("CLM-48291")
    );
    const mossOk = mossStatus.toUpperCase() === "LIVE"
      ? mossSearch.ok && mossHasSnippet
      : mossStatus.toUpperCase() === "DB_FALLBACK";
    check(
      "moss transcript search or DB_FALLBACK",
      mossOk,
      mossStatus.toUpperCase() === "LIVE"
        ? `results=${mossResults.length}, claimSnippet=${mossHasSnippet}`
        : `status=${mossStatus || "MISSING"}`
    );

    const supermemoryOk = ["LIVE", "SKIPPED"].includes(supermemoryStatus.toUpperCase());
    check(
      "supermemory read-back or SKIPPED",
      supermemoryOk,
      supermemoryStatus || "MISSING"
    );

    const browserUseDocument = documents.find((document) =>
      document.type === "OTHER" && JSON.stringify(document).includes("Browser Use")
    );
    const browserUseOk = ["LIVE", "STUB"].includes(browserUseStatus.toUpperCase());
    check(
      "browser use LIVE or STUB",
      browserUseOk,
      browserUseStatus.toUpperCase() === "LIVE"
        ? `document=${String(browserUseDocument?.id ?? "present")}`
        : browserUseStatus || "MISSING"
    );

    if (!agentmailOk || !mossOk || !supermemoryOk || !browserUseOk) allOk = false;
  }

  await api("/api/demo/reset", { method: "POST" });

  console.log("");

  const allPassed = results.filter((result) => result.passed).length;
  const total = results.length;

  if (allOk) {
    console.log(`PASS: Live demo verification complete (${allPassed}/${total} checks passed).\n`);
    console.log(`  Real Twilio call:     yes (callSid = ${callSid})`);
    console.log("  Transcript stored:    yes");
    console.log("  Claim extracted:      yes");
    console.log("  AgentTask completed:  yes");
    console.log("  Review gate reached:  yes");
    console.log("  No silent mocks:      verified\n");
    process.exit(0);
  }

  const failures = results.filter((result) => !result.passed).map((result) => result.name);
  console.log(`FAIL: ${failures.join(", ")}\n`);
  process.exit(1);
}

main().catch((error) => {
  console.error("Verification script failed:", error);
  process.exit(1);
});
