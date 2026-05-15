import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  console.log("Seeding database for OrphanWebhookEvent and WebhookEvent tables...");

  // These tables may need to be created if the schema doesn't have them
  // (they're used via raw SQL for webhook storage)
  try {
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "OrphanWebhookEvent" (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        event_type TEXT NOT NULL,
        payload JSONB NOT NULL DEFAULT '{}',
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      )
    `);
    console.log("OrphanWebhookEvent table ready");
  } catch (e) {
    console.warn("Could not create OrphanWebhookEvent table (may already exist or permissions):", e instanceof Error ? e.message : e);
  }

  try {
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "WebhookEvent" (
        id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        event_type TEXT NOT NULL,
        payload JSONB NOT NULL DEFAULT '{}',
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      )
    `);
    console.log("WebhookEvent table ready");
  } catch (e) {
    console.warn("Could not create WebhookEvent table:", e instanceof Error ? e.message : e);
  }

  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
