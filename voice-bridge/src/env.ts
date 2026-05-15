import { z } from "zod";

const envSchema = z.object({
  TWILIO_ACCOUNT_SID: z.string().min(1, "TWILIO_ACCOUNT_SID is required"),
  TWILIO_AUTH_TOKEN: z.string().min(1, "TWILIO_AUTH_TOKEN is required"),
  TWILIO_PHONE_NUMBER: z.string().min(1, "TWILIO_PHONE_NUMBER is required"),
  TWILIO_WEBHOOK_BASE: z.string().url("TWILIO_WEBHOOK_BASE must be a valid URL"),
  DEEPGRAM_API_KEY: z.string().min(1, "DEEPGRAM_API_KEY is required"),
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required"),
  CLAIMRUNNER_API_URL: z.string().url("CLAIMRUNNER_API_URL must be a valid URL"),
  CLAIMRUNNER_VOICE_BRIDGE_SECRET: z.string().min(1, "CLAIMRUNNER_VOICE_BRIDGE_SECRET is required"),
  LIVE_DEMO_MODE: z.string().optional().default("false"),
  ALLOW_REAL_THIRD_PARTY_CALLS: z.string().optional().default("false"),
  TWILIO_TEST_OUTBOUND_NUMBER: z.string().optional(),
  PORT: z.coerce.number().optional().default(8080),
});

export type Env = z.infer<typeof envSchema>;

let _env: Env | null = null;

export function getEnv(): Env {
  if (_env) return _env;
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const missing = result.error.issues.map(
      (i) => `  - ${i.path.join(".")}: ${i.message}`
    );
    throw new Error(
      `Voice bridge environment validation failed:\n${missing.join("\n")}`
    );
  }
  _env = result.data;
  return _env;
}

export function isLiveDemoMode(): boolean {
  return getEnv().LIVE_DEMO_MODE === "true";
}

export function allowRealThirdPartyCalls(): boolean {
  return getEnv().ALLOW_REAL_THIRD_PARTY_CALLS === "true";
}

export function getMissingRequiredEnv(): string[] {
  const missing: string[] = [];
  const required = [
    "TWILIO_ACCOUNT_SID",
    "TWILIO_AUTH_TOKEN",
    "TWILIO_PHONE_NUMBER",
    "TWILIO_WEBHOOK_BASE",
    "DEEPGRAM_API_KEY",
    "GEMINI_API_KEY",
    "CLAIMRUNNER_API_URL",
    "CLAIMRUNNER_VOICE_BRIDGE_SECRET",
  ];
  for (const key of required) {
    if (!process.env[key]) {
      missing.push(key);
    }
  }
  return missing;
}

export interface ProviderStatus {
  name: string;
  configured: boolean;
  status: "LIVE" | "MISSING";
}

export function getHealthStatus(): {
  status: "ok" | "degraded";
  providers: ProviderStatus[];
} {
  const providers: ProviderStatus[] = [
    {
      name: "Twilio",
      configured: !!process.env.TWILIO_ACCOUNT_SID && !!process.env.TWILIO_AUTH_TOKEN,
      status:
        !!process.env.TWILIO_ACCOUNT_SID && !!process.env.TWILIO_AUTH_TOKEN
          ? "LIVE"
          : "MISSING",
    },
    {
      name: "Deepgram",
      configured: !!process.env.DEEPGRAM_API_KEY,
      status: !!process.env.DEEPGRAM_API_KEY ? "LIVE" : "MISSING",
    },
    {
      name: "Gemini",
      configured: !!process.env.GEMINI_API_KEY,
      status: !!process.env.GEMINI_API_KEY ? "LIVE" : "MISSING",
    },
    {
      name: "ClaimRunner",
      configured: !!process.env.CLAIMRUNNER_API_URL,
      status: !!process.env.CLAIMRUNNER_API_URL ? "LIVE" : "MISSING",
    },
  ];

  const allConfigured = providers.every((p) => p.configured);
  return {
    status: allConfigured ? "ok" : "degraded",
    providers,
  };
}
