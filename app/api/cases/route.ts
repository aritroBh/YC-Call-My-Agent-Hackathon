import { NextResponse } from "next/server";
import { CaseStatus, PartyType } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAttorneyContext } from "@/lib/auth";
import { getDashboardStats, listCasesScoped } from "@/lib/case-service";
import { createCaseFromIntake } from "@/lib/workflows";

export async function GET(request: Request) {
  const attorney = await requireAttorneyContext(request);
  const [cases, stats] = await Promise.all([
    listCasesScoped(attorney),
    getDashboardStats(attorney)
  ]);

  return NextResponse.json({
    ok: true,
    cases,
    stats
  });
}

export async function POST(request: Request) {
  const attorney = await requireAttorneyContext(request);
  const body = (await request.json()) as {
    transcript?: string;
    clientName?: string;
    phone?: string;
    email?: string;
    accidentDate?: string;
    accidentLocation?: string;
  };

  if (body.transcript) {
    const created = await createCaseFromIntake(attorney, {
      transcript: body.transcript,
      fromNumber: body.phone,
      email: body.email,
      demoMode: attorney.demoMode
    });

    return NextResponse.json({
      ok: true,
      caseId: created.caseRecord.id,
      status: created.caseRecord.status
    });
  }

  if (!body.clientName) {
    return NextResponse.json(
      {
        ok: false,
        error: "clientName or transcript is required."
      },
      { status: 400 }
    );
  }

  const caseRecord = await db.case.create({
    data: {
      tenantId: attorney.tenantId,
      attorneyId: attorney.attorneyId,
      demoMode: attorney.demoMode,
      status: CaseStatus.INTAKE_PENDING,
      clientName: body.clientName,
      clientPhone: body.phone ?? null,
      clientEmail: body.email ?? null,
      accidentDate: body.accidentDate ? new Date(`${body.accidentDate}T00:00:00.000Z`) : null,
      accidentLocation: body.accidentLocation ?? null
    }
  });

  await db.caseParty.create({
    data: {
      caseId: caseRecord.id,
      type: PartyType.CLIENT,
      name: caseRecord.clientName,
      phone: caseRecord.clientPhone,
      email: caseRecord.clientEmail
    }
  });

  return NextResponse.json({
    ok: true,
    caseId: caseRecord.id
  });
}
