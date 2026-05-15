import { NextResponse } from "next/server";
import { requireAttorneyContext } from "@/lib/auth";
import { buildDemoIntakeTranscript, demoClient } from "@/lib/demo-content";
import { createCaseFromIntake } from "@/lib/workflows";

export async function POST(request: Request) {
  const attorney = await requireAttorneyContext(request);
  const created = await createCaseFromIntake(attorney, {
    transcript: buildDemoIntakeTranscript(),
    callId: "demo-intake-call",
    durationSeconds: 244,
    fromNumber: demoClient.phone,
    email: demoClient.email,
    demoMode: true
  });

  return NextResponse.json({
    ok: true,
    caseId: created.caseRecord.id
  });
}
