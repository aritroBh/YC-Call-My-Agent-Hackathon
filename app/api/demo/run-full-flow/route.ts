import { NextResponse } from "next/server";
import { runFullDemoFlow } from "@/lib/demo";

export async function POST() {
  const result = await runFullDemoFlow();

  if (!result) {
    return NextResponse.json({ ok: false, error: "Full flow failed to produce a case" }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    caseId: result.id,
    status: result.status,
    clientName: result.clientName,
    insuranceClaim: result.insuranceClaim
      ? {
          claimNumber: result.insuranceClaim.claimNumber,
          adjusterName: result.insuranceClaim.adjusterName,
          adjusterPhone: result.insuranceClaim.adjusterPhone,
          coverageConfirmed: result.insuranceClaim.coverageConfirmed
        }
      : null,
    tasks: result.tasks.map((t) => ({
      id: t.id,
      type: t.type,
      title: t.title,
      status: t.status
    })),
    medicalRecords: result.medicalRecords.map((r) => ({
      providerName: r.providerName,
      requestStatus: r.requestStatus,
      eta: r.eta,
      needsManualFollowup: r.needsManualFollowup
    }))
  });
}
