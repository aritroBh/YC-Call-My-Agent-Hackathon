import { z } from "zod";

const booleanish = z
  .union([z.string(), z.boolean(), z.undefined()])
  .transform((value) => {
    if (typeof value === "boolean") {
      return value;
    }
    if (typeof value !== "string") {
      return false;
    }
    return ["1", "true", "yes", "on"].includes(value.toLowerCase());
  });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://postgres:postgres@127.0.0.1:5432/claimrunner?schema=public"),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  DEMO_MODE: booleanish.default(true),
  LIVE_DEMO_MODE: booleanish.default(false),
  PRODUCTION_MODE: booleanish.default(false),
  USE_MOCK_RETAINER: booleanish.default(false),
  USE_MOCK_CARRIERS: booleanish.default(false),
  AGENTPHONE_ALLOW_MOCK: booleanish.default(true),
  AGENTMAIL_ALLOW_MOCK: booleanish.default(true),
  DEFAULT_TENANT_ID: z.string().default("demo-tenant"),
  DEMO_ATTORNEY_ID: z.string().default("demo-attorney"),
  DEMO_ATTORNEY_EMAIL: z.string().email().default("demo@claimrunner.ai"),
  DEMO_ATTORNEY_NAME: z.string().default("Avery Quinn"),
  ATTORNEY_ID: z.string().default("hackathon-attorney"),
  ATTORNEY_EMAIL: z.string().email().default("ops@claimrunner.ai"),
  ATTORNEY_NAME: z.string().default("ClaimRunner Ops"),
  ATTORNEY_SECRET_KEY: z.string().optional(),
  NEXT_PUBLIC_ATTORNEY_SECRET_KEY: z.string().optional(),
  AGENTPHONE_SECRET: z.string().optional(),
  AGENTPHONE_WEBHOOK_SECRET: z.string().optional(),
  AGENTPHONE_INBOUND_NUMBER: z.string().optional(),
  AGENTPHONE_TEST_OUTBOUND_NUMBER: z.string().optional(),
  PAYMENT_WEBHOOK_SECRET: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
  AGENTPHONE_API_KEY: z.string().optional(),
  AGENTPHONE_BASE_URL: z.string().url().optional(),
  AGENTMAIL_API_KEY: z.string().optional(),
  AGENTMAIL_BASE_URL: z.string().url().optional(),
  AGENTMAIL_INBOX_ID: z.string().optional(),
  AGENTMAIL_WEBHOOK_SECRET: z.string().optional(),
  MOSS_API_KEY: z.string().optional(),
  MOSS_BASE_URL: z.string().url().optional(),
  SUPERMEMORY_API_KEY: z.string().optional(),
  SUPERMEMORY_BASE_URL: z.string().url().optional(),
  SPONGE_API_KEY: z.string().optional(),
  SPONGE_BASE_URL: z.string().url().optional(),
  VOICE_BRIDGE_URL: z.string().url().optional(),
  VOICE_BRIDGE_SECRET: z.string().optional(),
  CLAIMRUNNER_VOICE_BRIDGE_SECRET: z.string().optional(),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_PHONE_NUMBER: z.string().optional(),
  TWILIO_TEST_OUTBOUND_NUMBER: z.string().optional(),
  DEEPGRAM_API_KEY: z.string().optional(),
  BROWSER_USE_API_KEY: z.string().optional(),
  BROWSER_USE_BASE_URL: z.string().optional(),
  BROWSER_USE_PORTAL_URL: z.string().url().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_ID: z.string().optional()
});

const parsed = envSchema.parse({
  NODE_ENV: process.env.NODE_ENV,
  DATABASE_URL: process.env.DATABASE_URL,
  APP_BASE_URL: process.env.APP_BASE_URL,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_BASE_URL,
  DEMO_MODE: process.env.DEMO_MODE ?? "true",
  LIVE_DEMO_MODE: process.env.LIVE_DEMO_MODE ?? "false",
  PRODUCTION_MODE: process.env.PRODUCTION_MODE ?? "false",
  USE_MOCK_RETAINER: process.env.USE_MOCK_RETAINER ?? "false",
  USE_MOCK_CARRIERS: process.env.USE_MOCK_CARRIERS ?? "false",
  AGENTPHONE_ALLOW_MOCK: process.env.AGENTPHONE_ALLOW_MOCK ?? String(!process.env.LIVE_DEMO_MODE),
  AGENTMAIL_ALLOW_MOCK: process.env.AGENTMAIL_ALLOW_MOCK ?? String(!process.env.LIVE_DEMO_MODE),
  DEFAULT_TENANT_ID: process.env.DEFAULT_TENANT_ID,
  DEMO_ATTORNEY_ID: process.env.DEMO_ATTORNEY_ID,
  DEMO_ATTORNEY_EMAIL: process.env.DEMO_ATTORNEY_EMAIL ?? process.env.DEFAULT_ATTORNEY_EMAIL,
  DEMO_ATTORNEY_NAME: process.env.DEMO_ATTORNEY_NAME,
  ATTORNEY_ID: process.env.ATTORNEY_ID,
  ATTORNEY_EMAIL: process.env.ATTORNEY_EMAIL,
  ATTORNEY_NAME: process.env.ATTORNEY_NAME,
  ATTORNEY_SECRET_KEY: process.env.ATTORNEY_SECRET_KEY ?? process.env.INTERNAL_API_SECRET ?? process.env.NEXT_PUBLIC_ATTORNEY_SECRET_KEY,
  NEXT_PUBLIC_ATTORNEY_SECRET_KEY: process.env.NEXT_PUBLIC_ATTORNEY_SECRET_KEY,
  AGENTPHONE_SECRET:
    process.env.AGENTPHONE_SECRET ??
    process.env.CALLS_WEBHOOK_SECRET ??
    process.env.WEBHOOK_SHARED_SECRET,
  AGENTPHONE_WEBHOOK_SECRET:
    process.env.AGENTPHONE_WEBHOOK_SECRET ?? process.env.AGENTPHONE_SECRET,
  AGENTPHONE_INBOUND_NUMBER: process.env.AGENTPHONE_INBOUND_NUMBER ??
    process.env.NEXT_PUBLIC_AGENTPHONE_INBOUND_NUMBER,
  AGENTPHONE_TEST_OUTBOUND_NUMBER: process.env.AGENTPHONE_TEST_OUTBOUND_NUMBER,
  PAYMENT_WEBHOOK_SECRET: process.env.PAYMENT_WEBHOOK_SECRET,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  AGENTPHONE_API_KEY: process.env.AGENTPHONE_API_KEY,
  AGENTPHONE_BASE_URL: process.env.AGENTPHONE_BASE_URL,
  AGENTMAIL_API_KEY: process.env.AGENTMAIL_API_KEY,
  AGENTMAIL_BASE_URL: process.env.AGENTMAIL_BASE_URL,
  AGENTMAIL_INBOX_ID: process.env.AGENTMAIL_INBOX_ID,
  AGENTMAIL_WEBHOOK_SECRET: process.env.AGENTMAIL_WEBHOOK_SECRET,
  MOSS_API_KEY: process.env.MOSS_API_KEY,
  MOSS_BASE_URL: process.env.MOSS_BASE_URL,
  SUPERMEMORY_API_KEY: process.env.SUPERMEMORY_API_KEY,
  SUPERMEMORY_BASE_URL: process.env.SUPERMEMORY_BASE_URL,
  SPONGE_API_KEY: process.env.SPONGE_API_KEY,
  SPONGE_BASE_URL: process.env.SPONGE_BASE_URL,
  VOICE_BRIDGE_URL: process.env.VOICE_BRIDGE_URL,
  VOICE_BRIDGE_SECRET: process.env.VOICE_BRIDGE_SECRET ?? process.env.CLAIMRUNNER_VOICE_BRIDGE_SECRET,
  CLAIMRUNNER_VOICE_BRIDGE_SECRET: process.env.CLAIMRUNNER_VOICE_BRIDGE_SECRET ?? process.env.VOICE_BRIDGE_SECRET,
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
  TWILIO_PHONE_NUMBER: process.env.TWILIO_PHONE_NUMBER,
  TWILIO_TEST_OUTBOUND_NUMBER: process.env.TWILIO_TEST_OUTBOUND_NUMBER,
  DEEPGRAM_API_KEY: process.env.DEEPGRAM_API_KEY,
  BROWSER_USE_API_KEY: process.env.BROWSER_USE_API_KEY,
  BROWSER_USE_BASE_URL: process.env.BROWSER_USE_BASE_URL,
  BROWSER_USE_PORTAL_URL: process.env.BROWSER_USE_PORTAL_URL,
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
  STRIPE_PRICE_ID: process.env.STRIPE_PRICE_ID
});

export const env = parsed;

export function getMode(): "demo" | "live_demo" | "production" {
  if (env.PRODUCTION_MODE) return "production";
  if (env.LIVE_DEMO_MODE) return "live_demo";
  return "demo";
}

export function getMissingRequiredEnv() {
  const missing: string[] = [];
  const mode = getMode();

  if (!env.DATABASE_URL) missing.push("DATABASE_URL");
  if (!env.APP_BASE_URL) missing.push("APP_BASE_URL");

  if (mode === "live_demo" || mode === "production") {
    if (!env.GEMINI_API_KEY) missing.push("GEMINI_API_KEY");
    if (!env.STRIPE_SECRET_KEY) missing.push("STRIPE_SECRET_KEY");
    if (!env.AGENTPHONE_API_KEY) missing.push("AGENTPHONE_API_KEY");
    if (!env.AGENTPHONE_WEBHOOK_SECRET) missing.push("AGENTPHONE_WEBHOOK_SECRET");
    if (!env.AGENTPHONE_INBOUND_NUMBER) missing.push("AGENTPHONE_INBOUND_NUMBER");
    if (!env.AGENTPHONE_TEST_OUTBOUND_NUMBER) missing.push("AGENTPHONE_TEST_OUTBOUND_NUMBER");
    if (!env.ATTORNEY_SECRET_KEY) missing.push("ATTORNEY_SECRET_KEY");
    if (!env.AGENTMAIL_API_KEY && !env.AGENTMAIL_ALLOW_MOCK) {
      missing.push("AGENTMAIL_API_KEY (or set AGENTMAIL_ALLOW_MOCK=true)");
    }
    if (env.AGENTMAIL_API_KEY && !env.AGENTMAIL_INBOX_ID) {
      missing.push("AGENTMAIL_INBOX_ID");
    }
    if (env.AGENTMAIL_API_KEY && !env.AGENTMAIL_WEBHOOK_SECRET) {
      missing.push("AGENTMAIL_WEBHOOK_SECRET");
    }
  }

  if (mode === "production") {
    if (!env.PAYMENT_WEBHOOK_SECRET) missing.push("PAYMENT_WEBHOOK_SECRET");
  }

  return Array.from(new Set(missing));
}

export function assertRequiredEnv(keys: Array<keyof typeof env>) {
  const missing = keys.filter((key) => {
    const value = env[key];
    return typeof value !== "string" || value.length === 0;
  });
  if (missing.length > 0) {
    throw new Error(`Missing required env vars: ${missing.join(", ")}`);
  }
}

export type ProviderStatus = {
  name: string;
  configured: boolean;
  mockFallback: boolean;
};

export type ProviderStatusValue =
  | "LIVE"
  | "CONFIGURED"
  | "STUB"
  | "MOCK"
  | "MISSING"
  | "ERROR"
  | "SKIPPED"
  | "DB_FALLBACK"
  | "PLANNED";

export type ReadinessProviderDetail = {
  configured: boolean;
  liveVerified: boolean;
  detail: string;
};

export type ReadinessProvider = {
  configured: boolean;
  liveVerified: boolean;
  status: ProviderStatusValue;
  detail?: string;
  inboundNumber?: string | null;
  webhookUrl?: string;
  fallback?: boolean;
};

export type ReadinessResponse = {
  ok: boolean;
  mode: "demo" | "live_demo" | "production";
  providers: {
    database: ReadinessProvider;
    agentphone: ReadinessProvider & { inboundNumber: string | null; webhookUrl: string };
    agentmail: ReadinessProvider;
    gemini: ReadinessProvider;
    moss: ReadinessProvider & { fallback: boolean };
    supermemory: ReadinessProvider & { fallback: boolean };
    payment: ReadinessProvider & { fallback: boolean };
    stripe: ReadinessProvider;
    browserUse: ReadinessProvider;
    voiceBridge: ReadinessProvider;
  };
  blockers: string[];
  warnings: string[];
};

export type HealthStatus = {
  ok: boolean;
  buildSha: string;
  demoMode: boolean;
  providers: {
    database: boolean;
    agentphone: ProviderStatus;
    agentmail: ProviderStatus;
    gemini: ProviderStatus;
    moss: ProviderStatus;
    supermemory: ProviderStatus;
    payment: ProviderStatus;
    browserUse: ProviderStatus;
    voiceBridge: ProviderStatus;
  };
  warnings: string[];
};

function providerCheck(name: string, configured: boolean): ProviderStatus {
  return { name, configured, mockFallback: !configured };
}

export async function getBuildSha(): Promise<string> {
  try {
    const { execSync } = await import("node:child_process");
    return execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "dev";
  }
}

export async function checkDatabaseHealth(): Promise<boolean> {
  const { db } = await import("@/lib/db");
  try {
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export async function getHealthStatus(): Promise<HealthStatus> {
  const database = await checkDatabaseHealth();
  const buildSha = await getBuildSha();
  const warnings: string[] = [];

  const providers = {
    database,
    agentphone: providerCheck("agentphone", Boolean(env.AGENTPHONE_API_KEY && env.AGENTPHONE_BASE_URL)),
    agentmail: providerCheck("agentmail", Boolean(env.AGENTMAIL_API_KEY && env.AGENTMAIL_BASE_URL)),
    gemini: providerCheck("gemini", Boolean(env.GEMINI_API_KEY)),
    moss: providerCheck("moss", Boolean(env.MOSS_API_KEY && env.MOSS_BASE_URL)),
    supermemory: providerCheck("supermemory", Boolean(env.SUPERMEMORY_API_KEY && env.SUPERMEMORY_BASE_URL)),
    payment: providerCheck("payment", Boolean(env.SPONGE_API_KEY && env.SPONGE_BASE_URL)),
    browserUse: providerCheck("browserUse", Boolean(env.BROWSER_USE_API_KEY)),
    stripe: providerCheck("stripe", Boolean(env.STRIPE_SECRET_KEY)),
    voiceBridge: providerCheck("voiceBridge", Boolean(env.VOICE_BRIDGE_URL))
  };

  for (const [name, status] of Object.entries(providers)) {
    if (name === "database" || typeof status !== "object") continue;
    if (status.mockFallback) {
      warnings.push(`${name} unavailable — using mock fallback`);
    }
  }

  return {
    ok: database,
    buildSha,
    demoMode: getMode() === "demo",
    providers,
    warnings
  };
}

export function providerStatus() {
  const missingRequired = getMissingRequiredEnv();
  return {
    mode: getMode(),
    demoMode: getMode() === "demo",
    envValid: missingRequired.length === 0,
    missingRequired,
    providers: {
      gemini: Boolean(env.GEMINI_API_KEY),
      agentPhone: Boolean(env.AGENTPHONE_API_KEY && env.AGENTPHONE_BASE_URL),
      agentMail: Boolean(env.AGENTMAIL_API_KEY && env.AGENTMAIL_BASE_URL),
      moss: Boolean(env.MOSS_API_KEY && env.MOSS_BASE_URL),
      supermemory: Boolean(env.SUPERMEMORY_API_KEY && env.SUPERMEMORY_BASE_URL),
      sponge: Boolean(env.SPONGE_API_KEY && env.SPONGE_BASE_URL),
      stripe: Boolean(env.STRIPE_SECRET_KEY),
      browserUse: Boolean(env.BROWSER_USE_API_KEY),
      voiceBridge: Boolean(env.VOICE_BRIDGE_URL)
    }
  };
}
