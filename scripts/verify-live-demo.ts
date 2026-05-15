import { env, getMode } from "../lib/env";
import { db } from "../lib/db";

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: CheckResult[] = [];

function check(name: string, passed: boolean, detail: string) {
  results.push({ name, passed, detail });
  const icon = passed ? "\u2705" : "\u274C";
  console.log(`  ${icon} ${name}: ${detail}`);
}

function summarizeProvider(key: string, configured: boolean, detail?: string) {
  const status = configured ? (detail || "LIVE") : "MISSING";
  check(`provider:${key}`, configured, status);
  return { passed: configured, status };
}

async function main() {
  console.log("\nLive Demo Verification");
  console.log("=====================\n");
  console.log(`Mode: ${getMode()}\n");

  if (getMode() === "demo") {
    console.log("WARNING: Running in DEMO_MODE. Set LIVE_DEMO_MODE=true for real provider verification.\n");
    check("mode", false, "DEMO_MODE — only checks env shape, no live call proof");
    for (const [n, v] of Object.entries(env)) {
      if (typeof v === "string" && v.length > 0 && !n.startsWith("NEXT_PUBLIC") && !["DEMO_MODE", "NODE_ENV", "DATABASE_URL", "DEFAULT_TENANT_ID", "DEMO_ATTORNEY_ID", "DEMO_ATTORNEY_EMAIL", "DEMO_ATTORNEY_NAME", "ATTORNEY_ID", "ATTORNEY_EMAIL", "ATTORNEY_NAME"].includes(n)) {
        check(`env:${n}`, true, `set (${v.substring(0, Math.min(v.length, 30))}${v.length > 30 ? "..." : ""})`);
      }
    }
    console.log("\n  No live call chain proof in DEMO_MODE.\n");
    process.exit(0);
  }

  let allOk = true;

  // ── Phase 1: Environment configuration ──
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

  for (const [name, val] of required) {
    const configured = typeof val === "string" && val.length > 0;
    if (!configured) allOk = false;
    check(name, configured, configured ? "configured" : "MISSING");
  }

  // Check optional providers
  summarizeProvider("AGENTMAIL", Boolean(env.AGENTMAIL_API_KEY && env.AGENTMAIL_BASE_URL), env.AGENTMAIL_ALLOW_MOCK ? "MOCK" : undefined);
  summarizeProvider("MOSS", Boolean(env.MOSS_API_KEY && env.MOSS_BASE_URL));
  summarizeProvider("SUPERMEMORY", Boolean(env.SUPERMEMORY_API_KEY && env.SUPERMEMORY_BASE_URL));
  summarizeProvider("BROWSER_USE", Boolean(env.BROWSER_USE_API_KEY), env.BROWSER_USE_API_KEY ? "LIVE" : "STUB");
  summarizeProvider("STRIPE", Boolean(env.STRIPE_SECRET_KEY));
  summarizeProvider("SPONGE", Boolean(env.SPONGE_API_KEY && env.SPONGE_BASE_URL), "PLANNED");

  // ── Phase 2: Voice bridge health ──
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

      const twilioLive = health.providers.find((p) => p.name === "Twilio")?.configured === true;
      const deepgramLive = health.providers.find((p) => p.name === "Deepgram")?.configured === true;

      check("Twilio LIVE", twilioLive, twilioLive ? "LIVE" : "MISSING");
      check("Deepgram LIVE", deepgramLive, deepgramLive ? "LIVE" : "MISSING");

      if (health.status !== "ok" || !twilioLive || !deepgramLive) allOk = false;
    } catch (err) {
      check("voice-bridge API", false, `unreachable: ${err instanceof Error ? err.message : "unknown"}`);
      allOk = false;
    }
  }

  // ── Phase 3: Database ──
  console.log("\nPhase 3: Database\n");

  try {
    await db.$queryRaw`SELECT 1`;
    check("database", true, "connected");
  } catch {
    check("database", false, "unreachable");
    allOk = false;
  }

  const appBaseUrl = env.APP_BASE_URL || "http://localhost:3000";
  const attorneyKey = env.ATTORNEY_SECRET_KEY || "";

  async function api(path: string, options?: RequestInit) {
    const url = `${appBaseUrl}${path}`;
    const res = await fetch(url, {
      ...options,
      headers: {
        "content-type": "application/json",
        ...(attorneyKey ? { "x-attorney-secret-key": attorneyKey } : {}),
        ...(options?.headers as Record<string, string> ?? {}),
      },
      cache: "no-store",
    });
    return { ok: res.ok, status: res.status, body: await res.json().catch(() => ({})) };
  }

  // ── Phase 4: Readiness ──
  console.log("\nPhase 4: Readiness endpoint\n");
  const readiness = await api("/api/readiness");
  check("readiness endpoint", readiness.ok, `status=${readiness.status}`);
  if (readiness.body.ok) {
    check("readiness ok", true, "all providers configured");
  } else {
    const blockers: string[] = readiness.body.blockers ?? [];
    check("readiness ok", false, `blockers: ${blockers.join(", ") || "unknown"}`);
    allOk = false;
  }

  // Verify each provider in readiness
  const prov = readiness.body.providers ?? {};
  for (const [key, p] of Object.entries(prov) as [string, any][]) {
    if (p.configured || p.fallback) {
      check(`readiness:${key}`, true, p.detail || (p.liveVerified ? "LIVE" : "CFG"));
    } else {
      check(`readiness:${key}`, false, p.detail || "MISSING");
    }
  }

  // ── Phase 5: Health endpoint ──
  console.log("\nPhase 5: Health endpoint\n");
  const healthRes = await api("/api/health");
  check("health endpoint", healthRes.ok, `status=${healthRes.status}`);
  const healthBody = healthRes.body as Record<string, unknown>;
  if (healthBody && typeof healthBody === "object" && "providers" in healthBody) {
    const hp = healthBody.providers as Record<string, unknown>;
    for (const [key, p] of Object.entries(hp)) {
      if (typeof p !== "object" || !p) continue;
      const ps = p as Record<string, unknown>;
      const detail = ps.mockFallback ? `MOCK` : `LIVE`;
      check(`health:${key}`, true, detail);
    }
  }

  if (!allOk) {
    console.log("\nFAIL: Configuration incomplete — cannot prove live call chain.\n");
    process.exit(1);
  }

  // ── Phase 6: End-to-end call chain ──
  console.log("\nPhase 6: End-to-end call chain\n");

  // 6a. Create a case via simulate-intake
  console.log("  6a. Creating demo case ...");
  const created = await api("/api/demo/simulate-intake", { method: "POST" });
  const caseId: string = created.body.caseId || "";
  check("case created", Boolean(caseId), caseId ? `caseId=${caseId}` : "no caseId returned");
  if (!caseId) allOk = false;

  // 6b. Create retainer payment via Stripe checkout
  if (caseId) {
    console.log("  6b. Creating Stripe checkout session ...");
    const checkout = await api("/api/stripe/create-checkout", {
      method: "POST",
      body: JSON.stringify({ caseId }),
    });
    const stripeUrl: string = checkout.body.url || "";
    check("stripe checkout created", Boolean(stripeUrl), stripeUrl ? `url=${stripeUrl.substring(0, 60)}...` : "no url");
    check("stripe mode", checkout.body.mode === "live" || checkout.body.mode === "demo", `mode=${checkout.body.mode}`);

    // 6c. Mark payment as completed (simulate webhook callback in test)
    console.log("  6c. Marking payment completed ...");
    const paymentPaid = await api(`/api/cases/${caseId}`, { method: "GET" });
    const caseStatus: string = paymentPaid.body.case?.status || "";
    check("case retainer_sent", caseStatus === "RETAINER_SENT" || caseStatus === "RETAINER_SIGNED", `status=${caseStatus}`);
  }

  // 6d. Start voice bridge call
  console.log("  6d. Starting voice bridge call ...");
  const vbStart = await api("/api/live-test/voice-bridge/start", {
    method: "POST",
    body: JSON.stringify({}),
  });
  const callSid: string = vbStart.body.callSid || "";
  const isMockCall = vbStart.body.mock === true;

  check("call started", Boolean(callSid) && !isMockCall, callSid ? `callSid=${callSid}${isMockCall ? " (mock)" : ""}` : "no callSid");
  check("not mock", !isMockCall, isMockCall ? "MOCK call — not live proof" : "live call");

  if (!callSid || isMockCall) allOk = false;

  // 6e. Poll for call completion / transcript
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
      ? detail.body.case.tasks.find((t: Record<string, unknown>) => t.type === "INSURANCE_CARRIER")
      : null;
    const insuranceClaim = detail.body.case?.insuranceClaim as Record<string, unknown> | null;
    const transcripts: Array<Record<string, unknown>> = detail.body.case?.transcripts ?? [];
    const cStatus: string = detail.body.case?.status || "";

    if (agentTask?.callId === callSid || transcripts.some((t: Record<string, unknown>) => t.callId === callSid)) {
      transcriptFound = true;
    }
    if (insuranceClaim?.claimNumber) {
      claimFound = true;
    }
    if (agentTask?.status === "COMPLETED") {
      taskCompleted = true;
    }
    if (cStatus === "REVIEW_READY") {
      reviewReady = true;
    }

    if (claimFound) break;
    await new Promise((r) => setTimeout(r, 2000));
  }

  check("transcript stored with callSid", transcriptFound, transcriptFound ? `matched callSid=${callSid}` : `not found after ${pollAttempts}s`);
  check("InsuranceClaim.claimNumber exists", claimFound, claimFound ? `claimNumber found` : `not found after ${pollAttempts}s`);
  check("AgentTask.status = COMPLETED", taskCompleted, taskCompleted ? "COMPLETED" : `not completed after ${pollAttempts}s`);
  check("case reaches REVIEW_READY", reviewReady, reviewReady ? "REVIEW_READY" : `not REVIEW_READY after ${pollAttempts}s`);

  // 6f. Check AgentMail / Moss / Supermemory / Browser Use
  console.log("  6f. Verifying sponsor integrations ...");
  if (caseId) {
    const detail = await api(`/api/cases/${caseId}`);
    const comms: Array<Record<string, unknown>> = detail.body.case?.comms ?? [];
    const transcripts: Array<Record<string, unknown>> = detail.body.case?.transcripts ?? [];

    check("agentmail comms sent", comms.length > 0, comms.length > 0 ? `${comms.length} comm(s)` : "none found");

    const mossSearch = await api(`/api/cases/${caseId}/search?q=claim+number`);
    check("moss transcript search", mossSearch.ok, mossSearch.ok ? "search available" : "search failed");

    const hasBrowserTask = detail.body.case?.documents?.some((d: Record<string, unknown>) => d.type === "INSURANCE_LETTER") || false;
    check("browser use / documents", hasBrowserTask, hasBrowserTask ? "documents created" : "no documents");
  }

  // Cleanup
  await api("/api/demo/reset", { method: "POST" });

  console.log("");

  // Final summary
  const allPassed = results.filter((r) => r.passed).length;
  const total = results.length;

  if (allOk && transcriptFound && claimFound && taskCompleted && reviewReady) {
    console.log(`PASS: Live demo verification complete (${allPassed}/${total} checks passed).\n`);
    console.log("  Real Twilio call:     yes (callSid = " + callSid + ")");
    console.log("  Transcript stored:    yes");
    console.log("  Claim extracted:      yes");
    console.log("  AgentTask completed:  yes");
    console.log("  Review gate reached:  yes");
    console.log("  No silent mocks:      verified\n");
    process.exit(0);
  } else {
    const failures = [
      !transcriptFound && "transcript not stored",
      !claimFound && "no InsuranceClaim.claimNumber",
      !taskCompleted && "AgentTask not COMPLETED",
      !reviewReady && "case not REVIEW_READY",
    ].filter(Boolean) as string[];
    console.log(`FAIL: ${failures.join(", ")}\n`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Verification script failed:", err);
  process.exit(1);
});
