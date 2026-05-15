import { NextResponse } from "next/server";
import { requireAttorneyContext } from "@/lib/auth";
import { dispatchAgents } from "@/lib/workflows";

export async function POST(request: Request) {
  const attorney = await requireAttorneyContext(request);
  const body = (await request.json()) as {
    caseId?: string;
    runImmediately?: boolean;
  };

  if (!body.caseId) {
    return NextResponse.json({ ok: false, error: "caseId required." }, { status: 400 });
  }

  const result = await dispatchAgents(body.caseId, attorney, body.runImmediately ?? true);
  return NextResponse.json({
    ok: true,
    result
  });
}
