import type { CaseEvent } from "@/lib/events";

export type CaseTask = {
  id: string;
  type: string;
  title: string;
  status: string;
  callId?: string | null;
  startedAt: string | null;
  completedAt: string | null;
  extractedFacts: Record<string, unknown> | null;
  lastError?: string | null;
  requiresReview?: boolean;
  metadata?: Record<string, unknown> | null;
  createdAt?: string;
};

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
  createdAt: string;
  updatedAt: string;
  lastEventAt: string;
  activeAgents: number;
  tasks: CaseTask[];
  insuranceClaim: {
    claimNumber: string | null;
    adjusterName: string | null;
    adjusterPhone: string | null;
    coverageConfirmed: boolean | null;
    openedAt?: string | null;
    adjusterEmail?: string | null;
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
  retainerSentAt: string | null;
  retainerSignedAt: string | null;
  paymentConfirmedAt: string | null;
  reviewApprovedAt: string | null;
  dispatchStartedAt?: string | null;
  factsSummary: Record<string, unknown> | null;
  documents: Array<{
    id: string;
    type: string;
    name: string;
    status: string;
    contentPreview: string | null;
    approvedAt: string | null;
    sentAt?: string | null;
  }>;
  medicalRecords: Array<{
    id: string;
    providerName: string;
    requestStatus: string;
    eta: string | null;
    etaDays?: number | null;
    needsManualFollowup: boolean;
    notes: string | null;
    updatedAt: string;
    hipaaSentAt?: string | null;
    receivedConfirmedAt?: string | null;
    metadata?: Record<string, unknown> | null;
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
    agentType?: string | null;
    callId?: string | null;
  }>;
  comms: Array<{
    id: string;
    channel: string;
    direction: string;
    subject: string | null;
    body: string;
    status: string;
    createdAt: string;
    metadata?: Record<string, unknown> | null;
  }>;
  payments: Array<{
    id: string;
    amountCents: number;
    status: string;
    currency: string;
    confirmedAt: string | null;
    paymentLink?: string | null;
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
  events: CaseEvent[];
};

export type ProviderReadiness = {
  configured: boolean;
  liveVerified: boolean;
  status:
    | "LIVE"
    | "CONFIGURED"
    | "STUB"
    | "MOCK"
    | "MISSING"
    | "ERROR"
    | "DB_FALLBACK"
    | "SKIPPED"
    | "PLANNED"
    | "LOADING";
  detail?: string;
  fallback?: boolean;
  inboundNumber?: string | null;
  webhookUrl?: string;
};

export type ReadinessResponse = {
  ok: boolean;
  mode: "demo" | "live_demo" | "production";
  providers: {
    database: ProviderReadiness;
    agentphone: ProviderReadiness;
    agentmail: ProviderReadiness;
    gemini: ProviderReadiness;
    moss: ProviderReadiness;
    supermemory: ProviderReadiness;
    payment: ProviderReadiness;
    stripe: ProviderReadiness;
    browserUse: ProviderReadiness;
    voiceBridge: ProviderReadiness;
  };
  warnings: string[];
  blockers: string[];
};
