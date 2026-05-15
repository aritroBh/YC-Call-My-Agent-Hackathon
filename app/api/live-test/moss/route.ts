import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { env, getMode } from "@/lib/env";
import { getLatestProviderEvent } from "@/lib/provider-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = getMode();
  const configured = Boolean(env.MOSS_API_KEY && env.MOSS_BASE_URL);
  const liveSearchProof = await getLatestProviderEvent("moss", ["transcript.searched"], ["processed"]);
  const indexProof = await getLatestProviderEvent("moss", ["transcript.indexed"], ["processed"]);

  let transcriptCount = 0;
  let lastIndexed = null;
  try {
    transcriptCount = await db.callTranscript.count();
    const last = await db.callTranscript.findFirst({
      orderBy: { createdAt: "desc" }
    });
    if (last) {
      lastIndexed = {
        id: last.id,
        caseId: last.caseId,
        createdAt: last.createdAt.toISOString()
      };
    }
  } catch {
    // ignore
  }

  return NextResponse.json({
    ok: true,
    mode,
    configured,
    liveVerified: Boolean(liveSearchProof),
    status: liveSearchProof ? "LIVE" : configured ? "CONFIGURED" : "DB_FALLBACK",
    detail: liveSearchProof ? "LIVE" : configured ? "CONFIGURED" : "DB_FALLBACK",
    transcriptCount,
    lastIndexed,
    lastProof: liveSearchProof
      ? {
          eventType: liveSearchProof.eventType,
          createdAt: liveSearchProof.createdAt.toISOString(),
          caseId: liveSearchProof.caseId
        }
      : indexProof
        ? {
            eventType: indexProof.eventType,
            createdAt: indexProof.createdAt.toISOString(),
            caseId: indexProof.caseId
          }
        : null,
    note: configured
      ? liveSearchProof
        ? "Moss live transcript search proved"
        : indexProof
          ? "Moss indexed transcripts, but live search proof still missing"
          : "Moss configured, but no live proof recorded yet"
      : "Moss not configured - using DB fallback search"
  });
}
