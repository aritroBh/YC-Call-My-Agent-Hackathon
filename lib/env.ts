import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://postgres:postgres@127.0.0.1:5432/claimrunner?schema=public"),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  DEMO_MODE: z
    .string()
    .transform((value) => value !== "false")
    .default("true"),
  DEFAULT_TENANT_ID: z.string().default("demo-tenant"),
  DEFAULT_ATTORNEY_EMAIL: z.string().email().default("demo@claimrunner.ai"),
  WEBHOOK_SHARED_SECRET: z.string().default("claimrunner-demo-secret"),
  PAYMENT_WEBHOOK_SECRET: z.string().default("claimrunner-payment-secret"),
  CALLS_WEBHOOK_SECRET: z.string().default("claimrunner-calls-secret"),
  INTERNAL_API_SECRET: z.string().default("claimrunner-internal-secret"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-1.5-flash"),
  AGENTPHONE_API_KEY: z.string().optional(),
  AGENTPHONE_BASE_URL: z.string().url().optional(),
  AGENTMAIL_API_KEY: z.string().optional(),
  AGENTMAIL_BASE_URL: z.string().url().optional(),
  MOSS_API_KEY: z.string().optional(),
  MOSS_BASE_URL: z.string().url().optional(),
  SUPERMEMORY_API_KEY: z.string().optional(),
  SUPERMEMORY_BASE_URL: z.string().url().optional(),
  SPONGE_API_KEY: z.string().optional(),
  SPONGE_BASE_URL: z.string().url().optional(),
  BROWSER_USE_API_KEY: z.string().optional()
});

const parsed = envSchema.parse({
  NODE_ENV: process.env.NODE_ENV,
  DATABASE_URL: process.env.DATABASE_URL,
  APP_BASE_URL: process.env.APP_BASE_URL,
  DEMO_MODE: process.env.DEMO_MODE,
  DEFAULT_TENANT_ID: process.env.DEFAULT_TENANT_ID,
  DEFAULT_ATTORNEY_EMAIL: process.env.DEFAULT_ATTORNEY_EMAIL,
  WEBHOOK_SHARED_SECRET: process.env.WEBHOOK_SHARED_SECRET,
  PAYMENT_WEBHOOK_SECRET: process.env.PAYMENT_WEBHOOK_SECRET,
  CALLS_WEBHOOK_SECRET: process.env.CALLS_WEBHOOK_SECRET,
  INTERNAL_API_SECRET: process.env.INTERNAL_API_SECRET,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  AGENTPHONE_API_KEY: process.env.AGENTPHONE_API_KEY,
  AGENTPHONE_BASE_URL: process.env.AGENTPHONE_BASE_URL,
  AGENTMAIL_API_KEY: process.env.AGENTMAIL_API_KEY,
  AGENTMAIL_BASE_URL: process.env.AGENTMAIL_BASE_URL,
  MOSS_API_KEY: process.env.MOSS_API_KEY,
  MOSS_BASE_URL: process.env.MOSS_BASE_URL,
  SUPERMEMORY_API_KEY: process.env.SUPERMEMORY_API_KEY,
  SUPERMEMORY_BASE_URL: process.env.SUPERMEMORY_BASE_URL,
  SPONGE_API_KEY: process.env.SPONGE_API_KEY,
  SPONGE_BASE_URL: process.env.SPONGE_BASE_URL,
  BROWSER_USE_API_KEY: process.env.BROWSER_USE_API_KEY
});

export const env = {
  ...parsed,
  DEMO_MODE: parsed.DEMO_MODE
};

export function providerStatus() {
  return {
    gemini: Boolean(env.GEMINI_API_KEY),
    agentPhone: Boolean(env.AGENTPHONE_API_KEY && env.AGENTPHONE_BASE_URL),
    agentMail: Boolean(env.AGENTMAIL_API_KEY && env.AGENTMAIL_BASE_URL),
    moss: Boolean(env.MOSS_API_KEY && env.MOSS_BASE_URL),
    supermemory: Boolean(env.SUPERMEMORY_API_KEY && env.SUPERMEMORY_BASE_URL),
    sponge: Boolean(env.SPONGE_API_KEY && env.SPONGE_BASE_URL),
    browserUse: Boolean(env.BROWSER_USE_API_KEY)
  };
}
