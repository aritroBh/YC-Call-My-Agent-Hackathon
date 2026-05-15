import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAttorneyContext } from "@/lib/auth";
import { seedDemoCase } from "@/lib/demo";
import { autoSignRetainerAndDispatch, dispatchAgents } from "@/lib/workflows";

export async function POST(request: Request) {
  const attorney = await requireAttorneyContext(request);
  const latestCase =
    (await db.case.findFirst({
      where: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.attorneyId,
        demoMode: true
      },
      orderBy: {
        createdAt: "desc"
      }
    })) ?? (await seedDemoCase());

  if (!latestCase.paymentConfirmedAt) {
    await autoSignRetainerAndDispatch(latestCase.id, attorney);
  } else {
    await dispatchAgents(latestCase.id, attorney, true);
  }

  return NextResponse.json({
    ok: true,
    caseId: latestCase.id
  });
}
