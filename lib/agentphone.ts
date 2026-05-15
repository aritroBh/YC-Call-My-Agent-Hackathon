import { buildDemoInsuranceTranscript, demoClaim } from "@/lib/demo-content";
import { env } from "@/lib/env";

export type OutboundCallRequest = {
  to: string;
  caseId: string;
  demoMode?: boolean;
  taskId?: string;
  purpose: "insurance_claim" | "records_request";
};

export type OutboundCallResult = {
  externalCallId: string;
  transcript: string;
  durationSeconds: number;
  participant: string;
  mock: boolean;
  extractedHint?: Record<string, unknown>;
};

export async function placeOutboundCall(
  request: OutboundCallRequest
): Promise<OutboundCallResult> {
  if (request.demoMode || !env.AGENTPHONE_API_KEY || !env.AGENTPHONE_BASE_URL) {
    if (request.purpose === "insurance_claim") {
      return {
        externalCallId: `mock-call-${request.caseId}`,
        transcript: buildDemoInsuranceTranscript(),
        durationSeconds: 196,
        participant: "State Farm claims",
        mock: true,
        extractedHint: demoClaim
      };
    }

    return {
      externalCallId: `mock-call-${request.caseId}`,
      transcript:
        "Records desk confirmed HIPAA receipt and gave seven to ten business day ETA.",
      durationSeconds: 98,
      participant: "Medical records desk",
      mock: true
    };
  }

  const response = await fetch(`${env.AGENTPHONE_BASE_URL}/calls`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.AGENTPHONE_API_KEY}`
    },
    body: JSON.stringify(request),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`AgentPhone HTTP ${response.status}`);
  }

  return (await response.json()) as OutboundCallResult;
}
