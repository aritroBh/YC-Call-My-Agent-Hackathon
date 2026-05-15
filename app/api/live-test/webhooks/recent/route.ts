import { NextResponse } from "next/server";
import { getRecentOrphanWebhooks } from "@/lib/provider-status";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  // Collect recent webhook events from various sources
  const [orphans, recentTranscripts] = await Promise.all([
    getRecentOrphanWebhooks(20),
    db.callTranscript.findMany({
      take: 20,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        caseId: true,
        callId: true,
        direction: true,
        participant: true,
        durationSeconds: true,
        createdAt: true,
        agentType: true
      }
    })
  ]);

  // Try to get raw webhook events from DB if table exists
  let rawWebhooks: Array<Record<string, unknown>> = [];
  try {
    const rows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT id, "provider", "eventType", "status", "caseId", "taskId", payload, "createdAt"
       FROM "WebhookEvent"
       ORDER BY "createdAt" DESC
       LIMIT 20`
    );
    rawWebhooks = rows;
  } catch {
    // Table may not exist
  }

  return NextResponse.json({
    ok: true,
    orphanWebhooks: orphans,
    recentTranscripts: recentTranscripts.map((t) => ({
      ...t,
      createdAt: t.createdAt.toISOString()
    })),
    rawWebhooks
  });
}
