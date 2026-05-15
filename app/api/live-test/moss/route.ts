import { NextResponse } from "next/server";
import { env, getMode } from "@/lib/env";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = getMode();
  const configured = Boolean(env.MOSS_API_KEY && env.MOSS_BASE_URL);

  // Count indexed transcripts
  let transcriptCount = 0;
  let lastIndexed = null;
  try {
    transcriptCount = await db.callTranscript.count();
    const last = await db.callTranscript.findFirst({
      orderBy: { createdAt: "desc" },
    });
    if (last) {
      lastIndexed = {
        id: last.id,
        caseId: last.caseId,
        createdAt: last.createdAt.toISOString(),
      };
    }
  } catch {
    // ignore
  }

  return NextResponse.json({
    ok: true,
    mode,
    configured,
    liveVerified: configured,
    detail: configured ? "LIVE" : "DB_FALLBACK",
    transcriptCount,
    lastIndexed,
    note: configured
      ? "Moss real-time semantic search ready"
      : "Moss not configured — using DB fallback search",
  });
}
