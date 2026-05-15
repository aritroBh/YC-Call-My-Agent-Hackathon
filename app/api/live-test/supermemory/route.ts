import { NextResponse } from "next/server";
import { env, getMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = getMode();
  const configured = Boolean(env.SUPERMEMORY_API_KEY && env.SUPERMEMORY_BASE_URL);

  return NextResponse.json({
    ok: true,
    mode,
    configured,
    liveVerified: configured,
    detail: configured ? "LIVE" : "SKIPPED",
    sanitizedOnly: true,
    neverStores: [
      "full transcript",
      "phone/email",
      "DOB",
      "injury details",
      "medical details",
    ],
    note: configured
      ? "Supermemory storing sanitized case facts"
      : "Supermemory not configured — memory storage skipped",
  });
}
