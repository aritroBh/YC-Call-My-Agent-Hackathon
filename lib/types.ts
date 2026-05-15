import type { CaseEvent } from "@/lib/events";

export type DashboardCase = {
  id: string;
  clientName: string;
  phone: string | null;
  email: string | null;
  accidentDate: string | null;
  accidentLocation: string | null;
  injuryDescription: string | null;
  insuranceCarrier: string | null;
  policyNumber: string | null;
  status: string;
  demoMode: boolean;
  updatedAt: string;
  lastEventAt: string;
  activeAgents: number;
  tasks: Array<{
    id: string;
    type: string;
    title: string;
    status: string;
    startedAt: string | null;
    completedAt: string | null;
    extractedFacts: Record<string, unknown> | null;
  }>;
  insuranceClaim: {
    claimNumber: string | null;
    adjusterName: string | null;
    adjusterPhone: string | null;
    coverageConfirmed: boolean | null;
  } | null;
};

export type CaseDetail = DashboardCase & {
  attorney: {
    id: string;
    name: string;
    email: string;
  };
  notes: string | null;
  opposingParty: string | null;
  policeReportNumber: string | null;
  retainerSignedAt: string | null;
  paymentConfirmedAt: string | null;
  reviewApprovedAt: string | null;
  factsSummary: Record<string, unknown> | null;
  documents: Array<{
    id: string;
    type: string;
    name: string;
    status: string;
    contentPreview: string | null;
    approvedAt: string | null;
  }>;
  medicalRecords: Array<{
    id: string;
    providerName: string;
    requestStatus: string;
    eta: string | null;
    needsManualFollowup: boolean;
    notes: string | null;
    updatedAt: string;
  }>;
  transcripts: Array<{
    id: string;
    participant: string;
    direction: string;
    durationSeconds: number;
    transcript: string;
    summary: string | null;
    extractedData: Record<string, unknown> | null;
    createdAt: string;
  }>;
  comms: Array<{
    id: string;
    channel: string;
    direction: string;
    subject: string | null;
    body: string;
    status: string;
    createdAt: string;
  }>;
  payments: Array<{
    id: string;
    amountCents: number;
    status: string;
    currency: string;
    confirmedAt: string | null;
  }>;
};

export type DashboardStats = {
  totalCases: number;
  activeAgents: number;
  avgTimeToDemand: string;
  settledMtd: string;
};

export type CaseStreamState = {
  connected: boolean;
  reconnecting: boolean;
  lastEvent: CaseEvent | null;
};
