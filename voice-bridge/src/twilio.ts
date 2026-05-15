import { getEnv } from "./env";
import { logger } from "./logger";

let twilioClient: import("twilio").Twilio | null = null;

function getTwilio(): import("twilio").Twilio {
  if (twilioClient) return twilioClient;
  const env = getEnv();
  const twilio = require("twilio");
  twilioClient = twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
  return twilioClient;
}

export interface StartCallParams {
  to: string;
  caseId: string;
  taskId: string;
  agentType: string;
  from?: string;
}

export interface StartCallResult {
  callSid: string;
}

export async function initiateCall(
  params: StartCallParams
): Promise<StartCallResult> {
  const env = getEnv();
  const client = getTwilio();
  const from = params.from || env.TWILIO_PHONE_NUMBER;
  const webhookBase = env.TWILIO_WEBHOOK_BASE.replace(/\/+$/, "");

  const call = await client.calls.create({
    to: params.to,
    from,
    url: `${webhookBase}/outbound-twiml?caseId=${encodeURIComponent(params.caseId)}&taskId=${encodeURIComponent(params.taskId)}&agentType=${encodeURIComponent(params.agentType)}`,
    statusCallback: `${webhookBase}/call-status?caseId=${encodeURIComponent(params.caseId)}&taskId=${encodeURIComponent(params.taskId)}&agentType=${encodeURIComponent(params.agentType)}`,
    statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
    statusCallbackMethod: "POST",
  });

  logger.info("Twilio call initiated", {
    callSid: call.sid,
    to: params.to,
    caseId: params.caseId,
    taskId: params.taskId,
  });

  return { callSid: call.sid };
}

export async function hangUpCall(callSid: string): Promise<void> {
  const client = getTwilio();
  await client.calls(callSid).update({ status: "completed" });
  logger.info("Twilio call hung up", { callSid });
}

export function validateTwilioSignature(
  url: string,
  params: Record<string, string>,
  signature: string
): boolean {
  try {
    const env = getEnv();
    const twilio = require("twilio");
    const validator = new twilio.webhook(env.TWILIO_AUTH_TOKEN);
    return validator.validateRequest(
      env.TWILIO_AUTH_TOKEN,
      signature,
      url,
      params
    );
  } catch (err) {
    logger.error("Twilio signature validation error", {
      error: String(err),
    });
    return false;
  }
}
