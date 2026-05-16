import { timingSafeEqual } from "node:crypto";
import { CallDirection } from "@prisma/client";
import { env, getMode } from "@/lib/env";

export type AgentPhoneWebhookEvent = {
  event: "call.ended" | "call.started" | "call.answered" | "recording.ready";
  call_id: string;
  direction: "inbound" | "outbound";
  from_number: string;
  to_number: string;
  duration_seconds?: number;
  recording_url?: string;
  transcript?: string;
  transcript_text?: string;
  status?: string;
  metadata?: Record<string, string>;
  started_at?: string;
  ended_at?: string;
};

export type NormalizedCallEvent = {
  callId: string;
  direction: CallDirection;
  transcript: string | null;
  durationSeconds: number;
  participant: string;
  fromNumber: string;
  toNumber: string;
  agentType?: string;
  caseId?: string;
  taskId?: string;
  metadata: Record<string, unknown>;
};

export type OutboundCallRequest = {
  to: string;
  caseId: string;
  demoMode?: boolean;
  taskId?: string;
  providerName?: string | null;
  providerPhone?: string | null;
  purpose: "insurance_claim" | "records_request";
  clientName?: string | null;
  insuranceCarrier?: string | null;
  policyNumber?: string | null;
  accidentDate?: string | null;
};

export type OutboundCallResult = {
  callId: string;
  transcript?: string;
  durationSeconds?: number;
  participant: string;
  mock: boolean;
  extractedHint?: Record<string, unknown>;
};

export function verifyAgentPhoneWebhook(request: Request): boolean {
  if (getMode() === "demo" && env.AGENTPHONE_ALLOW_MOCK) {
    return true;
  }

  const secret = env.AGENTPHONE_WEBHOOK_SECRET || env.AGENTPHONE_SECRET;
  if (!secret) return false;

  const header =
    request.headers.get("x-agentphone-secret") ??
    request.headers.get("x-webhook-secret") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    null;

  if (!header) return false;

  try {
    const left = Buffer.from(header);
    const right = Buffer.from(secret);
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

export function normalizeAgentPhoneEvent(body: unknown): NormalizedCallEvent {
  const raw = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const metadata = (raw.metadata && typeof raw.metadata === "object"
    ? raw.metadata
    : {}) as Record<string, unknown>;

  const callId =
    String(raw.call_id ?? raw.callId ?? raw.externalCallId ?? raw.id ?? "");
  const direction =
    String(raw.direction ?? "outbound").toLowerCase() === "inbound"
      ? CallDirection.INBOUND
      : CallDirection.OUTBOUND;
  const transcript =
    String(raw.transcript ?? raw.transcript_text ?? raw.recording_transcript ?? "");
  const durationSeconds =
    typeof raw.duration_seconds === "number"
      ? raw.duration_seconds
      : typeof raw.durationSeconds === "number"
        ? raw.durationSeconds
        : typeof raw.duration === "number"
          ? raw.duration
          : 0;
  const fromNumber = String(raw.from_number ?? raw.from ?? "");
  const toNumber = String(raw.to_number ?? raw.to ?? "");

  return {
    callId: callId || crypto.randomUUID(),
    direction,
    transcript: transcript || null,
    durationSeconds,
    participant: direction === CallDirection.INBOUND ? fromNumber : toNumber,
    fromNumber,
    toNumber,
    agentType: String(metadata.agentType ?? metadata.agent_type ?? ""),
    caseId: String(metadata.caseId ?? metadata.case_id ?? ""),
    taskId: String(metadata.taskId ?? metadata.task_id ?? ""),
    metadata
  };
}

export async function initiateOutboundCall(input: {
  to: string;
  caseId: string;
  taskId?: string;
  agentType?: string;
  providerId?: string;
  providerName?: string;
  providerPhone?: string;
  purpose?: string;
  clientName?: string;
  insuranceCarrier?: string;
  policyNumber?: string;
  accidentDate?: string;
}): Promise<OutboundCallResult> {
  const mode = getMode();
  if (mode === "demo" || !env.AGENTPHONE_API_KEY || !env.AGENTPHONE_BASE_URL) {
    if (mode === "live_demo" || mode === "production") {
      throw new Error(
        `AgentPhone API key or base URL not configured. Cannot initiate outbound call in ${mode} mode.`
      );
    }
    const isInsurance = input.purpose === "insurance_claim" || input.agentType === "INSURANCE_CARRIER";
    const { buildDemoInsuranceTranscript, demoClaim } = await import("@/lib/demo-content");
    return {
      callId: `mock-call-${input.taskId ?? input.caseId}-${isInsurance ? "insurance" : "records"}`,
      transcript: isInsurance ? buildDemoInsuranceTranscript() : `${input.providerId ?? "Provider"} confirmed HIPAA receipt and 7 business day ETA.`,
      durationSeconds: isInsurance ? 196 : 92,
      participant: isInsurance ? "State Farm claims" : (input.providerId ?? "Medical records desk"),
      mock: true,
      extractedHint: isInsurance ? demoClaim : undefined
    };
  }

  const webhookBase = env.APP_BASE_URL || env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const response = await fetch(`${env.AGENTPHONE_BASE_URL}/calls`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.AGENTPHONE_API_KEY}`
    },
    body: JSON.stringify({
      to: input.to,
      system_prompt: input.agentType === "INSURANCE_CARRIER"
        ? `You are a paralegal calling ${input.insuranceCarrier ?? "an insurance carrier"} on behalf of the law firm representing ${input.clientName ?? "a client"}. The client's policy number is ${input.policyNumber ?? "unknown"}. The accident occurred on ${input.accidentDate ?? "an unknown date"}. Your goal: open a claim, get the claim number, get the adjuster's name and direct phone number, confirm coverage was active on the accident date. Be professional and concise. Do not discuss liability, fault, or legal strategy.`
        : `You are a paralegal calling a medical records department on behalf of a law firm representing ${input.providerName ?? "a patient"}. You have sent a HIPAA authorization. Your goal: confirm they received the HIPAA authorization, get a records release ETA in business days. Be professional and concise.`,
      webhook_url: `${webhookBase}/api/calls/webhook`,
      metadata: {
        caseId: input.caseId,
        taskId: input.taskId ?? "",
        agentType: input.agentType ?? "",
        providerId: input.providerId ?? ""
      }
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`AgentPhone HTTP ${response.status}: ${await response.text().catch(() => "unknown")}`);
  }

  const payload = (await response.json()) as Record<string, unknown>;
  return {
    callId: String(payload.callId ?? payload.id ?? payload.externalCallId ?? crypto.randomUUID()),
    transcript: typeof payload.transcript === "string" ? payload.transcript : undefined,
    durationSeconds: typeof payload.durationSeconds === "number" ? payload.durationSeconds : undefined,
    participant: typeof payload.participant === "string" ? payload.participant : "AgentPhone call",
    mock: false,
    extractedHint: payload.extractedHint && typeof payload.extractedHint === "object"
      ? (payload.extractedHint as Record<string, unknown>)
      : undefined
  };
}

export async function getInboundNumber(): Promise<string | null> {
  return env.AGENTPHONE_INBOUND_NUMBER ?? null;
}

export async function verifyAgentPhoneConfig(): Promise<{ ok: boolean; detail: string }> {
  if (!env.AGENTPHONE_API_KEY || !env.AGENTPHONE_BASE_URL) {
    return { ok: false, detail: "AgentPhone API key or base URL not configured" };
  }

  try {
    const response = await fetch(`${env.AGENTPHONE_BASE_URL}/me`, {
      headers: {
        authorization: `Bearer ${env.AGENTPHONE_API_KEY}`,
        "content-type": "application/json"
      },
      cache: "no-store"
    });

    if (response.ok) {
      return { ok: true, detail: "AgentPhone API key valid" };
    }

    return { ok: false, detail: `AgentPhone returned HTTP ${response.status}` };
  } catch (error) {
    return { ok: false, detail: `AgentPhone unreachable: ${error instanceof Error ? error.message : "unknown"}` };
  }
}

export async function placeTestCall(to: string): Promise<{ callId: string }> {
  const mode = getMode();
  if (!env.AGENTPHONE_API_KEY || !env.AGENTPHONE_BASE_URL) {
    if (mode === "live_demo" || mode === "production") {
      throw new Error(
        `AgentPhone API key or base URL not configured. Cannot place test call in ${mode} mode.`
      );
    }
    return { callId: `mock-test-call-${Date.now()}` };
  }

  const response = await fetch(`${env.AGENTPHONE_BASE_URL}/calls`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.AGENTPHONE_API_KEY}`
    },
    body: JSON.stringify({
      to,
      metadata: { purpose: "live-demo-test" }
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`AgentPhone test call HTTP ${response.status}`);
  }

  const payload = (await response.json()) as Record<string, unknown>;
  return { callId: String(payload.callId ?? payload.id ?? crypto.randomUUID()) };
}

export async function placeOutboundCall(
  request: OutboundCallRequest
): Promise<OutboundCallResult> {
  const mode = getMode();
  if (request.demoMode || mode === "demo" || !env.AGENTPHONE_API_KEY || !env.AGENTPHONE_BASE_URL) {
    if (mode === "live_demo" || mode === "production") {
      throw new Error(
        `AgentPhone API key or base URL not configured. Cannot place outbound call in ${mode} mode.`
      );
    }
    if (request.purpose === "insurance_claim") {
      const { buildDemoInsuranceTranscript, demoClaim } = await import("@/lib/demo-content");
      return {
        callId: `mock-call-${request.taskId ?? request.caseId}-insurance`,
        transcript: buildDemoInsuranceTranscript(),
        durationSeconds: 196,
        participant: "State Farm claims",
        mock: true,
        extractedHint: demoClaim
      };
    }
    return {
      callId: `mock-call-${request.taskId ?? request.caseId}-records`,
      transcript: `${request.providerName ?? "Provider"} confirmed HIPAA receipt and gave 7 to 10 business day ETA.`,
      durationSeconds: 98,
      participant: request.providerName ?? "Medical records desk",
      mock: true
    };
  }

  const result = await initiateOutboundCall({
    to: request.to,
    caseId: request.caseId,
    taskId: request.taskId,
    agentType: request.purpose === "insurance_claim" ? "INSURANCE_CARRIER" : "MEDICAL_RECORDS",
    providerId: request.providerName ?? undefined,
    providerName: request.providerName ?? undefined,
    providerPhone: request.providerPhone ?? undefined,
    purpose: request.purpose,
    clientName: request.clientName ?? undefined,
    insuranceCarrier: request.insuranceCarrier ?? undefined,
    policyNumber: request.policyNumber ?? undefined,
    accidentDate: request.accidentDate ?? undefined
  });

  return result;
}
