import { env, getMode } from "@/lib/env";
import type { AgentType } from "@prisma/client";

export interface StartCallParams {
  caseId: string;
  taskId: string;
  agentType: string;
  to: string;
  clientName: string;
  firmName: string;
  attorneyName: string;
  accidentDate: string;
  insuranceCarrier: string;
  policyNumber: string;
  opposingParty: string;
}

export interface StartCallResult {
  callSid: string;
  status: string;
}

export interface VoiceBridgeHealth {
  status: "ok" | "degraded";
  providers: Array<{
    name: string;
    configured: boolean;
    status: "LIVE" | "MISSING";
  }>;
  mode: string;
  timestamp: string;
}

export class VoiceBridgeError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public body?: string
  ) {
    super(message);
    this.name = "VoiceBridgeError";
  }
}

function getVoiceBridgeUrl(): string {
  if (!env.VOICE_BRIDGE_URL) {
    throw new VoiceBridgeError(
      "VOICE_BRIDGE_URL is not configured. Set this env var to point to the voice-bridge service."
    );
  }
  return env.VOICE_BRIDGE_URL.replace(/\/+$/, "");
}

export async function checkVoiceBridgeHealth(): Promise<VoiceBridgeHealth> {
  const baseUrl = getVoiceBridgeUrl();
  const response = await fetch(`${baseUrl}/health`, {
    cache: "no-store",
  });
  if (!response.ok) {
    throw new VoiceBridgeError(
      `Voice bridge health check failed: ${response.status}`
    );
  }
  return response.json() as Promise<VoiceBridgeHealth>;
}

export async function startInsuranceCarrierCall(
  params: StartCallParams
): Promise<StartCallResult> {
  const mode = getMode();

  if (mode === "demo") {
    return {
      callSid: `mock-call-${params.taskId}-${Date.now()}`,
      status: "mock",
    };
  }

  const baseUrl = getVoiceBridgeUrl();
  const response = await fetch(`${baseUrl}/calls/start`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new VoiceBridgeError(
      `Voice bridge call start failed: ${response.status}`,
      response.status,
      body
    );
  }

  return response.json() as Promise<StartCallResult>;
}
