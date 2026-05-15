import { NextResponse } from "next/server";
import { requireAttorneyContext } from "@/lib/auth";
import { runCommsAgent } from "@/lib/workflows";

export async function POST(request: Request) {
  const attorney = await requireAttorneyContext(request);
  const body = (await request.json()) as {
    caseId?: string;
    reason?: string;
  };

  if (!body.caseId) {
    return NextResponse.json({ ok: false, error: "caseId required." }, { status: 400 });
  }

  const result = await runCommsAgent(body.caseId, attorney, body.reason ?? "manual");
  return NextResponse.json({
    ok: true,
    result
  });
}
