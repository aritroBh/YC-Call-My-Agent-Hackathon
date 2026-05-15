import { env, getMode } from "@/lib/env";
import { enforceSafeClientMessage } from "@/lib/sanitize";

type SendMessageInput = {
  to: string;
  body: string;
  subject?: string;
  channel: "SMS" | "EMAIL";
  demoMode?: boolean;
};

export type SendMessageResult = {
  externalId: string;
  status: "SENT" | "MOCKED";
};

export async function sendMessage(
  input: SendMessageInput
): Promise<SendMessageResult> {
  const safeBody = input.channel === "SMS" || input.channel === "EMAIL"
    ? enforceSafeClientMessage(input.body)
    : input.body;

  const mode = getMode();
  if (input.demoMode || mode === "demo" || !env.AGENTMAIL_API_KEY || !env.AGENTMAIL_BASE_URL) {
    if ((mode === "live_demo" || mode === "production") && !env.AGENTMAIL_ALLOW_MOCK) {
      throw new Error(
        `AgentMail not configured and mock not allowed in ${mode} mode.`
      );
    }
    return {
      externalId: `mock-${input.channel.toLowerCase()}-${Date.now()}`,
      status: "MOCKED"
    };
  }

  const response = await fetch(`${env.AGENTMAIL_BASE_URL}/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.AGENTMAIL_API_KEY}`
    },
    body: JSON.stringify({
      ...input,
      body: safeBody
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`AgentMail HTTP ${response.status}`);
  }

  return (await response.json()) as SendMessageResult;
}

export const sendClientMessage = sendMessage;
