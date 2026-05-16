import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/browseruse";
import { getLatestProviderEvent } from "@/lib/provider-status";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get("sessionId");
  if (!sessionId) {
    return NextResponse.json({ ok: false, error: "sessionId query param required" }, { status: 400 });
  }

  const session = await getSession(sessionId);
  const status = String(session.status ?? "unknown");
  const finished = ["finished", "completed", "stopped", "failed", "error", "timed_out", "cancelled"].includes(status);
  const successful = session.success === true || session.isTaskSuccessful === true || status === "completed";

  return NextResponse.json({
    ok: true,
    sessionId,
    status,
    finished,
    successful,
    liveUrl: typeof session.liveUrl === "string" ? session.liveUrl : null,
    screenshotUrl: typeof session.screenshotUrl === "string" ? session.screenshotUrl : null,
    recordingUrl: typeof session.recordingUrl === "string" ? session.recordingUrl : null,
    output: typeof session.output === "object" && session.output !== null
      ? session.output as Record<string, unknown>
      : null,
    lastProof: finished && successful
      ? await getLatestProviderEvent("browser_use", ["session.completed"], ["processed"])
      : null
  });
}
