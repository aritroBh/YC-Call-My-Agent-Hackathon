import { NextResponse } from "next/server";
import { getHealthStatus } from "@/lib/env";

export async function GET() {
  const health = await getHealthStatus();

  return NextResponse.json({
    ok: health.ok,
    buildSha: health.buildSha,
    demoMode: health.demoMode,
    providers: health.providers,
    warnings: health.warnings
  });
}
