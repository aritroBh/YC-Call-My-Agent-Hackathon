import { env, getMode } from "@/lib/env";

type TwilioCallInput = {
  to: string;
  from: string;
  caseId: string;
  taskId: string;
  agentType: string;
  webhookBaseUrl: string;
};

type TwilioCallResult = {
  callSid: string;
  status: string;
  direction: string;
};

export async function createOutboundCall(input: TwilioCallInput): Promise<TwilioCallResult> {
  const accountSid = env.TWILIO_ACCOUNT_SID;
  const authToken = env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) {
    throw new Error("Twilio credentials not configured");
  }

  const twimlUrl = `${input.webhookBaseUrl}/api/voice-bridge/outbound-twiml?agentType=${encodeURIComponent(input.agentType)}&caseId=${encodeURIComponent(input.caseId)}&taskId=${encodeURIComponent(input.taskId)}`;

  const basicAuth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls.json`,
    {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Basic ${basicAuth}`
      },
      body: new URLSearchParams({
        To: input.to,
        From: input.from,
        Url: twimlUrl,
        StatusCallback: `${input.webhookBaseUrl}/api/voice-bridge/call-completed`,
        StatusCallbackEvent: ["completed", "failed", "answered"].join(" "),
        Timeout: "30",
        MachineDetection: "Enable"
      }).toString(),
      cache: "no-store"
    }
  );

  if (!response.ok) {
    const text = await response.text().catch(() => "unknown");
    throw new Error(`Twilio call creation failed HTTP ${response.status}: ${text}`);
  }

  const payload = await response.json() as Record<string, unknown>;
  return {
    callSid: String(payload.sid ?? ""),
    status: String(payload.status ?? "unknown"),
    direction: "OUTBOUND"
  };
}

export function validateTwilioConfig(): string | null {
  if (!env.TWILIO_ACCOUNT_SID) return "TWILIO_ACCOUNT_SID not set";
  if (!env.TWILIO_AUTH_TOKEN) return "TWILIO_AUTH_TOKEN not set";
  if (!env.TWILIO_PHONE_NUMBER) return "TWILIO_PHONE_NUMBER not set";
  return null;
}
