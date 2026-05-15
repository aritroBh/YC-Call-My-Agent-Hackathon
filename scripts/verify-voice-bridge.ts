import { env } from "../lib/env";

const REQUIRED_VARS = [
  "VOICE_BRIDGE_URL",
  "VOICE_BRIDGE_SECRET",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_PHONE_NUMBER",
  "DEEPGRAM_API_KEY",
];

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
  console.log("\nVoice Bridge Verification\n");
  console.log("Checking required environment variables...\n");

  let allConfigured = true;
  for (const varName of REQUIRED_VARS) {
    const val = (env as Record<string, unknown>)[varName];
    const configured = typeof val === "string" && val.length > 0;
    if (!configured) allConfigured = false;
    check(varName, configured, configured ? "configured" : "MISSING");
  }

  console.log("");

  if (!allConfigured) {
    console.log(
      "\nFAIL: Some required voice bridge environment variables are missing.\n"
    );
    process.exit(1);
  }

  if (env.VOICE_BRIDGE_URL) {
    try {
      const response = await fetch(
        `${env.VOICE_BRIDGE_URL.replace(/\/+$/, "")}/health`,
        { signal: AbortSignal.timeout(5000) }
      );
      const data = (await response.json()) as {
        status: string;
        providers: Array<{ name: string; status: string }>;
      };
      const healthy = data.status === "ok";
      check(
        "voice-bridge /health",
        healthy,
        healthy
          ? `status=ok, providers=${data.providers.length}`
          : `status=${data.status}`
      );

      for (const p of data.providers) {
        check(
          `  provider: ${p.name}`,
          p.status === "LIVE",
          `status=${p.status}`
        );
        if (p.status !== "LIVE") allConfigured = false;
      }
    } catch (err) {
      check(
        "voice-bridge /health",
        false,
        `unreachable: ${err instanceof Error ? err.message : "unknown"}`
      );
      allConfigured = false;
    }
  }

  console.log("");

  if (allConfigured) {
    console.log("PASS: Voice bridge is fully configured and reachable.\n");
    process.exit(0);
  } else {
    console.log(
      "FAIL: Voice bridge configuration incomplete or unreachable.\n"
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Verification script failed:", err);
  process.exit(1);
});
