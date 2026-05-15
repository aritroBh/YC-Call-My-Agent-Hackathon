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

async function main() {
  console.log("\nLive Demo Verification");
  console.log("=====================\n");
  console.log(`Mode: ${getMode()}\n`);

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

  // ── Phase 1: Environment configuration ──
  console.log("Phase 1: Environment configuration\n");

  const required = [
    ["GEMINI_API_KEY", env.GEMINI_API_KEY],
    ["VOICE_BRIDGE_URL", env.VOICE_BRIDGE_URL],
    ["VOICE_BRIDGE_SECRET", env.VOICE_BRIDGE_SECRET],
    ["TWILIO_ACCOUNT_SID", env.TWILIO_ACCOUNT_SID],
    ["TWILIO_AUTH_TOKEN", env.TWILIO_AUTH_TOKEN],
    ["TWILIO_PHONE_NUMBER", env.TWILIO_PHONE_NUMBER],
    ["DEEPGRAM_API_KEY", env.DEEPGRAM_API_KEY],
    ["TWILIO_TEST_OUTBOUND_NUMBER", env.TWILIO_TEST_OUTBOUND_NUMBER],
    ["CLAIMRUNNER_VOICE_BRIDGE_SECRET", env.CLAIMRUNNER_VOICE_BRIDGE_SECRET],
  ];

  let allOk = true;
  for (const [name, val] of required) {
    const configured = typeof val === "string" && val.length > 0;
    if (!configured) allOk = false;
    check(name, configured, configured ? "configured" : "MISSING");
  }

  // ── Phase 2: Voice bridge health ──
  console.log("\nPhase 2: Voice bridge health\n");

  if (env.VOICE_BRIDGE_URL) {
    const healthUrl = `${env.VOICE_BRIDGE_URL.replace(/\/+$/, "")}/health`;
    try {
      const response = await fetch(healthUrl, { signal: AbortSignal.timeout(5000) });
      const health = (await response.json()) as {
        status: string;
        providers: Array<{ name: string; status: string }>;
      };

      check("voice-bridge API", health.status === "ok", `status=${health.status}`);

      const twilioLive = health.providers.find((p) => p.name === "Twilio")?.status === "LIVE";
      const deepgramLive = health.providers.find((p) => p.name === "Deepgram")?.status === "LIVE";
      const geminiLive = health.providers.find((p) => p.name === "Gemini")?.status === "LIVE";

      check("Twilio live", twilioLive, twilioLive ? "LIVE" : "MISSING");
      check("Deepgram live", deepgramLive, deepgramLive ? "LIVE" : "MISSING");
      check("Gemini live", geminiLive, geminiLive ? "LIVE" : "MISSING");

      if (health.status !== "ok" || !twilioLive || !deepgramLive || !geminiLive) allOk = false;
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

  // ── Phase 4: End-to-end call chain ──
  console.log("\nPhase 4: End-to-end call chain\n");

  if (!allOk) {
    console.log("\nFAIL: Configuration incomplete — cannot prove live call chain.\n");
    process.exit(1);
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

  // 4a. Create a case via simulate-intake
  console.log("  4a. Creating demo case ...");
  const created = await api("/api/demo/simulate-intake", { method: "POST" });
  check("case created", Boolean(created.body.caseId), created.body.caseId ? `caseId=${created.body.caseId}` : "no caseId returned");
  if (!created.body.caseId) { allOk = false; }

  // 4b. Start voice bridge call via live-test
  const caseId = created.body.caseId;
  console.log("  4b. Starting voice bridge call ...");
  const vbStart = await api("/api/live-test/voice-bridge/start", {
    method: "POST",
    body: JSON.stringify({}),
  });

  const callSid = vbStart.body.callSid || "";
  const isMockCall = vbStart.body.mock === true;

  check("call started", Boolean(callSid) && !isMockCall, callSid ? `callSid=${callSid}${isMockCall ? " (mock)" : ""}` : "no callSid");
  check("not mock", !isMockCall, isMockCall ? "MOCK call — not live proof" : "live call");

  if (!callSid || isMockCall) {
    allOk = false;
  }

  // 4c. Poll for call completion / transcript
  console.log("  4c. Waiting for call completion ...");
  let pollAttempts = 0;
  const maxPolls = 60;
  let transcriptFound = false;
  let claimFound = false;
  let taskCompleted = false;
  let reviewReady = false;

  while (pollAttempts < maxPolls) {
    pollAttempts++;
    const detail = await api(`/api/cases/${caseId}`);

    const agentTask = detail.body.case?.tasks?.find((t: Record<string, unknown>) => t.type === "INSURANCE_CARRIER");
    const insuranceClaim = detail.body.case?.insuranceClaim;
    const transcripts = detail.body.case?.transcripts ?? [];
    const caseStatus = detail.body.case?.status;

    if (agentTask?.callId === callSid || transcripts.some((t: Record<string, unknown>) => t.callId === callSid)) {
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

    if (claimFound) break;
    await new Promise((r) => setTimeout(r, 2000));
  }

  check("transcript stored with callSid", transcriptFound, transcriptFound ? `matched callSid=${callSid}` : `not found after ${pollAttempts}s`);
  check("InsuranceClaim.claimNumber exists", claimFound, claimFound ? `claimNumber found` : `not found after ${pollAttempts}s`);
  check("AgentTask.status = COMPLETED", taskCompleted, taskCompleted ? "COMPLETED" : `not completed after ${pollAttempts}s`);
  check("case reaches REVIEW_READY", reviewReady, reviewReady ? "REVIEW_READY" : `not REVIEW_READY after ${pollAttempts}s`);

  // 4d. Verify readiness shows live source (not mock)
  console.log("  4d. Readiness endpoint ...");
  const readiness = await api("/api/readiness");
  const agentphoneLive = readiness.body.providers?.agentphone?.liveVerified === true;
  const voiceBridgeLive = readiness.body.providers?.voiceBridge?.liveVerified === true;
  check("readiness reports live AgentPhone", agentphoneLive, agentphoneLive ? "live" : "not live");
  check("readiness reports live voice bridge", voiceBridgeLive, voiceBridgeLive ? "live" : "not live");

  // Cleanup
  await api("/api/demo/reset", { method: "POST" });

  console.log("");

  if (allOk && transcriptFound && claimFound && taskCompleted && reviewReady && agentphoneLive) {
    console.log("PASS: Live demo verification complete.\n");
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
      !agentphoneLive && "AgentPhone not live",
    ].filter(Boolean);
    console.log(`FAIL: ${failures.join(", ")}\n`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Verification script failed:", err);
  process.exit(1);
});
