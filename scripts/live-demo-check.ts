/**
 * Live Demo Check Script — HTTP-based (no @/ aliases)
 *
 * Checks:
 * - /api/readiness returns ok
 * - Provider status
 * - Optionally places test call (LIVE_CALL_TEST=true)
 */

const BASE_URL = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

async function main() {
  console.log("=== ClaimRunner Live Demo Check ===\n");
  console.log(`Base URL: ${BASE_URL}\n`);

  const mode = process.env.LIVE_DEMO_MODE === "true" ? "live_demo" :
               process.env.PRODUCTION_MODE === "true" ? "production" : "demo";
  console.log(`Mode from env: ${mode}\n`);

  // Check readiness
  console.log("Checking /api/readiness...");
  try {
    const response = await fetch(`${BASE_URL}/api/readiness`, {
      headers: { "x-demo-mode": "true" },
      cache: "no-store"
    });
    const data = await response.json() as Record<string, unknown>;
    const providers = data.providers as Record<string, Record<string, unknown>>;

    if (data.ok === true) {
      console.log("Readiness: OK\n");
    } else {
      console.error("Readiness: FAIL");
      if (data.blockers) {
        for (const b of (data.blockers as string[])) console.error(`  BLOCKER: ${b}`);
      }
      if (data.warnings) {
        for (const w of (data.warnings as string[])) console.error(`  WARN: ${w}`);
      }
      if (mode !== "demo") process.exit(1);
    }

    console.log("Provider status:");
    for (const [name, status] of Object.entries(providers)) {
      const detail = typeof status.detail === "string" ? status.detail
        : status.liveVerified ? "Live"
        : status.configured ? "Configured" : "Missing";
      const label = status.liveVerified ? "LIVE" : status.configured ? "CFG" : "MISS";
      console.log(`  ${name}: [${label}] ${detail}`);
    }
  } catch (error) {
    console.error(`Readiness check failed: ${error instanceof Error ? error.message : "unknown"}`);
    if (mode !== "demo") process.exit(1);
  }

  // Check for silent mock in LIVE_DEMO_MODE
  if (mode === "live_demo") {
    console.log("\nVerifying LIVE_DEMO_MODE integrity...");
    if (process.env.AGENTPHONE_ALLOW_MOCK !== "false") {
      console.error("FAIL: LIVE_DEMO_MODE requires AGENTPHONE_ALLOW_MOCK=false");
      process.exit(1);
    }
    if (process.env.AGENTMAIL_ALLOW_MOCK !== "false") {
      console.error("FAIL: LIVE_DEMO_MODE requires AGENTMAIL_ALLOW_MOCK=false");
      process.exit(1);
    }
    console.log("OK: No silent mocks configured");
  }

  // Optional test call
  if (process.env.LIVE_CALL_TEST === "true") {
    console.log("\nPlacing test outbound call...");
    try {
      const response = await fetch(`${BASE_URL}/api/live-test/agentphone/outbound`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-demo-mode": "true" }
      });
      const result = await response.json() as { ok: boolean; callId?: string; mock?: boolean; error?: string };
      if (result.ok) {
        console.log(`Test call placed: callId=${result.callId}, mock=${result.mock}`);
      } else {
        console.error(`Test call failed: ${result.error}`);
      }
    } catch (error) {
      console.error(`Test call error: ${error instanceof Error ? error.message : "unknown"}`);
    }
  }

  console.log("\n=== Check complete ===");
}

main().catch((error) => {
  console.error("Fatal:", error);
  process.exit(1);
});
