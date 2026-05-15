import { NextResponse } from "next/server";
import { env, getMode } from "@/lib/env";
import { getLatestProviderEvent } from "@/lib/provider-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = getMode();
  const configured = Boolean(env.SUPERMEMORY_API_KEY && env.SUPERMEMORY_BASE_URL);
  const readBackProof = await getLatestProviderEvent("supermemory", ["memory.read_back"], ["processed"]);
  const syncProof = await getLatestProviderEvent("supermemory", ["memory.synced"], ["processed"]);

  return NextResponse.json({
    ok: true,
    mode,
    configured,
    liveVerified: Boolean(readBackProof),
    status: readBackProof ? "LIVE" : configured ? "CONFIGURED" : "SKIPPED",
    detail: readBackProof ? "LIVE" : configured ? "CONFIGURED" : "SKIPPED",
    sanitizedOnly: true,
    neverStores: [
      "full transcript",
      "phone/email",
      "DOB",
      "injury details",
      "medical details"
    ],
    lastProof: readBackProof
      ? {
          eventType: readBackProof.eventType,
          createdAt: readBackProof.createdAt.toISOString(),
          caseId: readBackProof.caseId
        }
      : syncProof
        ? {
            eventType: syncProof.eventType,
            createdAt: syncProof.createdAt.toISOString(),
            caseId: syncProof.caseId
          }
        : null,
    note: configured
      ? readBackProof
        ? "Supermemory sanitized write + read-back proved"
        : syncProof
          ? "Supermemory writes proved, but read-back proof still missing"
          : "Supermemory configured, but no live proof recorded yet"
      : "Supermemory not configured - memory storage skipped"
  });
}
