import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAttorneyContext } from "@/lib/auth";
import { seedDemoCase } from "@/lib/demo";
import { simulateAgentCompletion } from "@/lib/workflows";

export async function POST(request: Request) {
  const attorney = await requireAttorneyContext(request);
  const latestCase =
    (await db.case.findFirst({
      where: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.attorneyId
      },
      orderBy: {
        createdAt: "desc"
      }
    })) ?? (await seedDemoCase());

  const caseRecord = await simulateAgentCompletion(latestCase.id, attorney);

  return NextResponse.json({
    ok: true,
    caseId: caseRecord.id
  });
}
