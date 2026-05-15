import { NextResponse } from "next/server";
import { checkVoiceBridgeHealth } from "@/lib/voice-bridge";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const health = await checkVoiceBridgeHealth();
    return NextResponse.json({
      ok: true,
      ...health,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        status: "unreachable",
        error: error instanceof Error ? error.message : "Voice bridge unreachable",
        providers: [
          {
            name: "Twilio",
            configured: false,
            status: "MISSING",
          },
          {
            name: "Deepgram",
            configured: false,
            status: "MISSING",
          },
          {
            name: "Gemini",
            configured: false,
            status: "MISSING",
          },
          {
            name: "ClaimRunner Client",
            configured: false,
            status: "MISSING",
          },
        ],
      },
      { status: 200 }
    );
  }
}
