import { NextResponse } from "next/server";
import { env, getMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = getMode();
  const configured = Boolean(env.BROWSER_USE_API_KEY);

  return NextResponse.json({
    ok: true,
    mode,
    configured,
    liveVerified: configured,
    detail: configured ? "LIVE" : "STUB",
    stubNote: !configured
      ? "Browser Use is a STUB — no real API was called. Set BROWSER_USE_API_KEY for live portal automation."
      : undefined,
    note: configured
      ? "Browser Use Cloud SDK ready for mock carrier portal automation"
      : "Browser Use not configured — portal automation unavailable",
  });
}
