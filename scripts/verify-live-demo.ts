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
  console.log("\nLive Demo Verification\n");
  console.log(`Mode: ${getMode()}\n`);

  check("DEMO_MODE", !env.DEMO_MODE, env.DEMO_MODE ? "true (demo mode)" : "not set");
  check("LIVE_DEMO_MODE", env.LIVE_DEMO_MODE === true, env.LIVE_DEMO_MODE === true ? "enabled" : "disabled");
  check("PRODUCTION_MODE", env.PRODUCTION_MODE === false, env.PRODUCTION_MODE === true ? "enabled" : "disabled");

  if (getMode() === "demo") {
    console.log("\nWARNING: Running in DEMO_MODE. Voice bridge calls will be mocked.\n");
    console.log("Set LIVE_DEMO_MODE=true for real provider verification.\n");
    process.exit(0);
  }

  const required = [
    ["GEMINI_API_KEY", env.GEMINI_API_KEY],
    ["VOICE_BRIDGE_URL", env.VOICE_BRIDGE_URL],
    ["VOICE_BRIDGE_SECRET", env.VOICE_BRIDGE_SECRET],
  ];

  let allConfigured = true;
  for (const [name, val] of required) {
    const configured = typeof val === "string" && val.length > 0;
    if (!configured) allConfigured = false;
    check(name, configured, configured ? "configured" : "MISSING");
  }

  if (env.VOICE_BRIDGE_URL) {
    try {
      const response = await fetch(
        `${env.VOICE_BRIDGE_URL.replace(/\/+$/, "")}/health`,
        { signal: AbortSignal.timeout(5000) }
      );
      const data = (await response.json()) as { status: string };
      check("voice-bridge reachable", data.status === "ok", `status=${data.status}`);
      if (data.status !== "ok") allConfigured = false;
    } catch (err) {
      check("voice-bridge reachable", false, `unreachable: ${err instanceof Error ? err.message : "unknown"}`);
      allConfigured = false;
    }
  }

  if (!env.TWILIO_TEST_OUTBOUND_NUMBER && !env.AGENTPHONE_TEST_OUTBOUND_NUMBER) {
    check("test outbound number", false, "MISSING: TWILIO_TEST_OUTBOUND_NUMBER or AGENTPHONE_TEST_OUTBOUND_NUMBER must be set");
    allConfigured = false;
  } else {
    check("test outbound number", true, `${env.TWILIO_TEST_OUTBOUND_NUMBER || env.AGENTPHONE_TEST_OUTBOUND_NUMBER}`);
  }

  if (env.VOICE_BRIDGE_URL) {
    const healthUrl = `${env.VOICE_BRIDGE_URL.replace(/\/+$/, "")}/health`;
    try {
      const response = await fetch(healthUrl, { signal: AbortSignal.timeout(5000) });
      const health = (await response.json()) as {
        providers: Array<{ name: string; status: string }>;
      };
      const twilioLive = health.providers.find((p) => p.name === "Twilio")?.status === "LIVE";
      const deepgramLive = health.providers.find((p) => p.name === "Deepgram")?.status === "LIVE";
      const geminiLive = health.providers.find((p) => p.name === "Gemini")?.status === "LIVE";

      check("Twilio live", twilioLive, twilioLive ? "LIVE" : "MISSING");
      check("Deepgram live", deepgramLive, deepgramLive ? "LIVE" : "MISSING");
      check("Gemini live", geminiLive, geminiLive ? "LIVE" : "MISSING");

      if (!twilioLive || !deepgramLive || !geminiLive) allConfigured = false;
    } catch {
      check("Twilio live", false, "voice bridge unreachable");
      check("Deepgram live", false, "voice bridge unreachable");
      check("Gemini live", false, "voice bridge unreachable");
      allConfigured = false;
    }
  }

  try {
    await db.$queryRaw`SELECT 1`;
    check("database", true, "connected");
  } catch {
    check("database", false, "unreachable");
    allConfigured = false;
  }

  console.log("");

  if (allConfigured) {
    console.log("PASS: Live demo verification complete. All providers live.\n");
    process.exit(0);
  } else {
    console.log("FAIL: Live demo configuration incomplete.\n");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Verification script failed:", err);
  process.exit(1);
});
