import { AgentStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { AttorneyContext } from "@/lib/auth";
import type { CaseDetail, DashboardCase, DashboardStats } from "@/lib/types";

export const caseInclude = {
  attorney: true,
  insuranceClaim: true,
  medicalRecords: {
    orderBy: {
      createdAt: "asc"
    }
  },
  tasks: {
    orderBy: {
      createdAt: "asc"
    }
  },
  transcripts: {
    orderBy: {
      createdAt: "desc"
    }
  },
  documents: {
    orderBy: {
      createdAt: "desc"
    }
  },
  payments: {
    orderBy: {
      createdAt: "desc"
    }
  },
  comms: {
    orderBy: {
      createdAt: "desc"
    }
  }
} satisfies Prisma.CaseInclude;

export type CaseDetailRecord = Prisma.CaseGetPayload<{
  include: typeof caseInclude;
}>;

export function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function listCasesScoped(attorney: AttorneyContext): Promise<DashboardCase[]> {
  const cases = await db.case.findMany({
    where: {
      tenantId: attorney.tenantId,
      attorneyId: attorney.attorneyId
    },
    include: {
      insuranceClaim: true,
      tasks: true
    },
    orderBy: {
      updatedAt: "desc"
    }
  });

  return cases.map((caseItem) => ({
    id: caseItem.id,
    clientName: caseItem.clientName,
    phone: caseItem.phone,
    email: caseItem.email,
    accidentDate: caseItem.accidentDate?.toISOString() ?? null,
    accidentLocation: caseItem.accidentLocation,
    injuryDescription: caseItem.injuryDescription,
    insuranceCarrier: caseItem.insuranceCarrier,
    policyNumber: caseItem.policyNumber,
    status: caseItem.status,
    demoMode: caseItem.demoMode,
    updatedAt: caseItem.updatedAt.toISOString(),
    lastEventAt: caseItem.lastEventAt.toISOString(),
    activeAgents: caseItem.tasks.filter((task) => task.status === AgentStatus.RUNNING).length,
    tasks: caseItem.tasks.map((task) => ({
      id: task.id,
      type: task.type,
      title: task.title,
      status: task.status,
      startedAt: task.startedAt?.toISOString() ?? null,
      completedAt: task.completedAt?.toISOString() ?? null,
      extractedFacts: (task.extractedFacts as Record<string, unknown> | null) ?? null
    })),
    insuranceClaim: caseItem.insuranceClaim
      ? {
          claimNumber: caseItem.insuranceClaim.claimNumber,
          adjusterName: caseItem.insuranceClaim.adjusterName,
          adjusterPhone: caseItem.insuranceClaim.adjusterPhone,
          coverageConfirmed: caseItem.insuranceClaim.coverageConfirmed
        }
      : null
  }));
}

export async function getCaseScoped(
  caseId: string,
  attorney: AttorneyContext
): Promise<CaseDetail | null> {
  const caseRecord = await db.case.findFirst({
    where: {
      id: caseId,
      tenantId: attorney.tenantId,
      attorneyId: attorney.attorneyId
    },
    include: caseInclude
  });

  if (!caseRecord) {
    return null;
  }

  return {
    id: caseRecord.id,
    clientName: caseRecord.clientName,
    phone: caseRecord.phone,
    email: caseRecord.email,
    accidentDate: caseRecord.accidentDate?.toISOString() ?? null,
    accidentLocation: caseRecord.accidentLocation,
    injuryDescription: caseRecord.injuryDescription,
    insuranceCarrier: caseRecord.insuranceCarrier,
    policyNumber: caseRecord.policyNumber,
    status: caseRecord.status,
    demoMode: caseRecord.demoMode,
    updatedAt: caseRecord.updatedAt.toISOString(),
    lastEventAt: caseRecord.lastEventAt.toISOString(),
    activeAgents: caseRecord.tasks.filter((task) => task.status === AgentStatus.RUNNING).length,
    tasks: caseRecord.tasks.map((task) => ({
      id: task.id,
      type: task.type,
      title: task.title,
      status: task.status,
      startedAt: task.startedAt?.toISOString() ?? null,
      completedAt: task.completedAt?.toISOString() ?? null,
      extractedFacts: (task.extractedFacts as Record<string, unknown> | null) ?? null
    })),
    insuranceClaim: caseRecord.insuranceClaim
      ? {
          claimNumber: caseRecord.insuranceClaim.claimNumber,
          adjusterName: caseRecord.insuranceClaim.adjusterName,
          adjusterPhone: caseRecord.insuranceClaim.adjusterPhone,
          coverageConfirmed: caseRecord.insuranceClaim.coverageConfirmed
        }
      : null,
    attorney: {
      id: caseRecord.attorney.id,
      name: caseRecord.attorney.name,
      email: caseRecord.attorney.email
    },
    notes: caseRecord.notes,
    opposingParty: caseRecord.opposingParty,
    policeReportNumber: caseRecord.policeReportNumber,
    retainerSignedAt: caseRecord.retainerSignedAt?.toISOString() ?? null,
    paymentConfirmedAt: caseRecord.paymentConfirmedAt?.toISOString() ?? null,
    reviewApprovedAt: caseRecord.reviewApprovedAt?.toISOString() ?? null,
    factsSummary: (caseRecord.factsSummary as Record<string, unknown> | null) ?? null,
    documents: caseRecord.documents.map((document) => ({
      id: document.id,
      type: document.type,
      name: document.name,
      status: document.status,
      contentPreview: document.contentPreview,
      approvedAt: document.approvedAt?.toISOString() ?? null
    })),
    medicalRecords: caseRecord.medicalRecords.map((record) => ({
      id: record.id,
      providerName: record.providerName,
      requestStatus: record.requestStatus,
      eta: record.eta,
      needsManualFollowup: record.needsManualFollowup,
      notes: record.notes,
      updatedAt: record.updatedAt.toISOString()
    })),
    transcripts: caseRecord.transcripts.map((transcript) => ({
      id: transcript.id,
      participant: transcript.participant,
      direction: transcript.direction,
      durationSeconds: transcript.durationSeconds,
      transcript: transcript.transcript,
      summary: transcript.summary,
      extractedData: (transcript.extractedData as Record<string, unknown> | null) ?? null,
      createdAt: transcript.createdAt.toISOString()
    })),
    comms: caseRecord.comms.map((comm) => ({
      id: comm.id,
      channel: comm.channel,
      direction: comm.direction,
      subject: comm.subject,
      body: comm.body,
      status: comm.status,
      createdAt: comm.createdAt.toISOString()
    })),
    payments: caseRecord.payments.map((payment) => ({
      id: payment.id,
      amountCents: payment.amountCents,
      status: payment.status,
      currency: payment.currency,
      confirmedAt: payment.confirmedAt?.toISOString() ?? null
    }))
  };
}

export async function getDashboardStats(attorney: AttorneyContext): Promise<DashboardStats> {
  const [cases, settled] = await Promise.all([
    db.case.findMany({
      where: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.attorneyId
      },
      include: {
        tasks: true
      }
    }),
    db.case.count({
      where: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.attorneyId,
        status: "SETTLED"
      }
    })
  ]);

  const totalCases = cases.length;
  const activeAgents = cases.flatMap((caseItem) => caseItem.tasks).filter((task) => task.status === AgentStatus.RUNNING).length;
  const demandReady = cases.filter((caseItem) => caseItem.status === "REVIEW_READY").length;

  return {
    totalCases,
    activeAgents,
    avgTimeToDemand: totalCases > 0 ? `${Math.max(5, 14 - demandReady)} days` : "0 days",
    settledMtd: `$${(settled * 18000).toLocaleString()}`
  };
}
