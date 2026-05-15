import { getEnv } from "./env";
import { logger } from "./logger";

export interface TranscriptTurn {
  role: "assistant" | "user";
  text: string;
}

export interface CallCompletionResult {
  callSuccessful: boolean;
  summary: string;
  claimNumber: string | null;
  adjusterName: string | null;
  adjusterPhone: string | null;
  adjusterEmail: string | null;
  coverageConfirmed: boolean | null;
  failureReason: string | null;
}

export interface CallCompletedPayload {
  caseId: string;
  taskId: string;
  callSid: string;
  agentType: string;
  transcript: TranscriptTurn[];
  result: CallCompletionResult;
  durationSeconds: number;
  provider: "twilio-deepgram";
}

export interface CallFailedPayload {
  caseId: string;
  taskId: string;
  callSid: string;
  agentType: string;
  reason: string;
  status: string;
}

export async function postCallCompleted(
  payload: CallCompletedPayload
): Promise<void> {
  const env = getEnv();
  const url = `${env.CLAIMRUNNER_API_URL.replace(/\/+$/, "")}/api/voice-bridge/call-completed`;

  logger.info("Posting call completion to ClaimRunner", {
    caseId: payload.caseId,
    taskId: payload.taskId,
    callSid: payload.callSid,
  });

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-voice-bridge-secret": env.CLAIMRUNNER_VOICE_BRIDGE_SECRET,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `ClaimRunner callback failed: ${response.status} ${response.statusText} — ${body}`
    );
  }

  logger.info("ClaimRunner callback succeeded", {
    caseId: payload.caseId,
    taskId: payload.taskId,
  });
}

export async function postCallFailed(
  payload: CallFailedPayload
): Promise<void> {
  const env = getEnv();
  const url = `${env.CLAIMRUNNER_API_URL.replace(/\/+$/, "")}/api/voice-bridge/call-completed`;

  logger.info("Posting call failure to ClaimRunner", {
    caseId: payload.caseId,
    taskId: payload.taskId,
    reason: payload.reason,
  });

  const completionPayload: CallCompletedPayload = {
    caseId: payload.caseId,
    taskId: payload.taskId,
    callSid: payload.callSid,
    agentType: payload.agentType,
    transcript: [],
    result: {
      callSuccessful: false,
      summary: `Call failed: ${payload.reason}`,
      claimNumber: null,
      adjusterName: null,
      adjusterPhone: null,
      adjusterEmail: null,
      coverageConfirmed: null,
      failureReason: payload.reason,
    },
    durationSeconds: 0,
    provider: "twilio-deepgram",
  };

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-voice-bridge-secret": env.CLAIMRUNNER_VOICE_BRIDGE_SECRET,
    },
    body: JSON.stringify(completionPayload),
  });

  if (!response.ok) {
    const body = await response.text();
    logger.error("ClaimRunner failure callback also failed", {
      status: response.status,
      body,
    });
  }
}
