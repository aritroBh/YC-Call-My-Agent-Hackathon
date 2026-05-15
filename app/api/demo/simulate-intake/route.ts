import { NextResponse } from "next/server";
import { requireAttorneyContext } from "@/lib/auth";
import { buildDemoIntakeTranscript } from "@/lib/demo-content";
import { autoSignRetainerAndDispatch, createCaseFromIntake } from "@/lib/workflows";

export async function POST(request: Request) {
  const attorney = await requireAttorneyContext(request);
  const created = await createCaseFromIntake(attorney, {
    transcript: buildDemoIntakeTranscript(),
    externalCallId: "demo-intake-call",
    demoMode: true
  });

  if (!created.needsReview) {
    await autoSignRetainerAndDispatch(created.caseRecord.id, attorney);
  }

  return NextResponse.json({
    ok: true,
    caseId: created.caseRecord.id
  });
}
