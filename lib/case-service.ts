import { AgentStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { AttorneyContext } from "@/lib/auth";
import type { CaseDetail, DashboardCase, DashboardStats } from "@/lib/types";

export const caseInclude = {
  attorney: true,
  parties: {
    orderBy: {
      createdAt: "asc"
    }
  },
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

function mapTask(task: {
  id: string;
  type: string;
  title: string;
  status: string;
  callId: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  extractedFacts: Prisma.JsonValue | null;
  lastError: string | null;
  requiresReview: boolean;
  metadata: Prisma.JsonValue | null;
  createdAt: Date;
}) {
  return {
    id: task.id,
    type: task.type,
    title: task.title,
    status: task.status,
    callId: task.callId,
    startedAt: task.startedAt?.toISOString() ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
    extractedFacts: (task.extractedFacts as Record<string, unknown> | null) ?? null,
    lastError: task.lastError,
    requiresReview: task.requiresReview,
    metadata: (task.metadata as Record<string, unknown> | null) ?? null,
    createdAt: task.createdAt.toISOString()
  };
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
    phone: caseItem.clientPhone,
    email: caseItem.clientEmail,
    accidentDate: caseItem.accidentDate?.toISOString() ?? null,
    accidentLocation: caseItem.accidentLocation,
    injuryDescription: caseItem.injuryDescription,
    insuranceCarrier: caseItem.insuranceCarrier,
    policyNumber: caseItem.policyNumber,
    status: caseItem.status,
    demoMode: caseItem.demoMode,
    createdAt: caseItem.createdAt.toISOString(),
    updatedAt: caseItem.updatedAt.toISOString(),
    lastEventAt: caseItem.lastEventAt.toISOString(),
    activeAgents: caseItem.tasks.filter((task) => task.status === AgentStatus.RUNNING).length,
    tasks: caseItem.tasks.map(mapTask),
    insuranceClaim: caseItem.insuranceClaim
      ? {
          claimNumber: caseItem.insuranceClaim.claimNumber,
          adjusterName: caseItem.insuranceClaim.adjusterName,
          adjusterPhone: caseItem.insuranceClaim.adjusterPhone,
          adjusterEmail: caseItem.insuranceClaim.adjusterEmail,
          coverageConfirmed: caseItem.insuranceClaim.coverageConfirmed,
          openedAt: caseItem.insuranceClaim.openedAt?.toISOString() ?? null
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
    phone: caseRecord.clientPhone,
    email: caseRecord.clientEmail,
    accidentDate: caseRecord.accidentDate?.toISOString() ?? null,
    accidentLocation: caseRecord.accidentLocation,
    injuryDescription: caseRecord.injuryDescription,
    insuranceCarrier: caseRecord.insuranceCarrier,
    policyNumber: caseRecord.policyNumber,
    status: caseRecord.status,
    demoMode: caseRecord.demoMode,
    createdAt: caseRecord.createdAt.toISOString(),
    updatedAt: caseRecord.updatedAt.toISOString(),
    lastEventAt: caseRecord.lastEventAt.toISOString(),
    activeAgents: caseRecord.tasks.filter((task) => task.status === AgentStatus.RUNNING).length,
    tasks: caseRecord.tasks.map(mapTask),
    insuranceClaim: caseRecord.insuranceClaim
      ? {
          claimNumber: caseRecord.insuranceClaim.claimNumber,
          adjusterName: caseRecord.insuranceClaim.adjusterName,
          adjusterPhone: caseRecord.insuranceClaim.adjusterPhone,
          adjusterEmail: caseRecord.insuranceClaim.adjusterEmail,
          coverageConfirmed: caseRecord.insuranceClaim.coverageConfirmed,
          openedAt: caseRecord.insuranceClaim.openedAt?.toISOString() ?? null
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
    retainerSentAt: caseRecord.retainerSentAt?.toISOString() ?? null,
    retainerSignedAt: caseRecord.retainerSignedAt?.toISOString() ?? null,
    paymentConfirmedAt: caseRecord.paymentConfirmedAt?.toISOString() ?? null,
    reviewApprovedAt: caseRecord.reviewApprovedAt?.toISOString() ?? null,
    dispatchStartedAt: caseRecord.dispatchStartedAt?.toISOString() ?? null,
    factsSummary: (caseRecord.factsSummary as Record<string, unknown> | null) ?? null,
    documents: caseRecord.documents.map((document) => ({
      id: document.id,
      type: document.type,
      name: document.name,
      status: document.status,
      contentPreview: document.contentPreview,
      approvedAt: document.approvedAt?.toISOString() ?? null,
      sentAt: document.sentAt?.toISOString() ?? null
    })),
    medicalRecords: caseRecord.medicalRecords.map((record) => ({
      id: record.id,
      providerName: record.providerName,
      requestStatus: record.requestStatus,
      eta: record.eta,
      etaDays: record.etaDays,
      needsManualFollowup: record.needsManualFollowup,
      notes: record.notes,
      updatedAt: record.updatedAt.toISOString(),
      hipaaSentAt: record.hipaaSentAt?.toISOString() ?? null,
      receivedConfirmedAt: record.receivedConfirmedAt?.toISOString() ?? null,
      metadata: (record.metadata as Record<string, unknown> | null) ?? null
    })),
    transcripts: caseRecord.transcripts.map((transcript) => ({
      id: transcript.id,
      participant: transcript.participant,
      direction: transcript.direction,
      durationSeconds: transcript.durationSeconds,
      transcript: transcript.transcript,
      summary: transcript.summary,
      extractedData: (transcript.extractedData as Record<string, unknown> | null) ?? null,
      createdAt: transcript.createdAt.toISOString(),
      agentType: transcript.agentType ?? null,
      callId: transcript.callId ?? null
    })),
    comms: caseRecord.comms.map((comm) => ({
      id: comm.id,
      channel: comm.channel,
      direction: comm.direction,
      subject: comm.subject,
      body: comm.body,
      status: comm.status,
      createdAt: comm.createdAt.toISOString(),
      metadata: (comm.metadata as Record<string, unknown> | null) ?? null
    })),
    payments: caseRecord.payments.map((payment) => ({
      id: payment.id,
      amountCents: payment.amountCents,
      status: payment.status,
      currency: payment.currency,
      confirmedAt: payment.confirmedAt?.toISOString() ?? null,
      paymentLink: payment.paymentLink ?? null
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
  const activeAgents = cases
    .flatMap((caseItem) => caseItem.tasks)
    .filter((task) => task.status === AgentStatus.RUNNING).length;
  const demandReady = cases.filter((caseItem) => caseItem.status === "REVIEW_READY").length;

  return {
    totalCases,
    activeAgents,
    avgTimeToDemand: totalCases > 0 ? `${Math.max(5, 14 - demandReady)} days` : "0 days",
    settledMtd: `$${(settled * 18000).toLocaleString()}`
  };
}
