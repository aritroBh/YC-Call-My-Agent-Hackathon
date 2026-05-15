import { env, getMode } from "@/lib/env";
import { recordProviderEvent } from "@/lib/provider-status";
import { enforceSafeClientMessage } from "@/lib/sanitize";

type SendMessageInput = {
  to: string;
  body: string;
  subject?: string;
  channel: "SMS" | "EMAIL";
  demoMode?: boolean;
  headers?: Record<string, string>;
};

export type SendMessageResult = {
  externalId: string;
  status: "SENT" | "MOCKED";
  provider: "agentmail" | "mock";
  inboxId?: string | null;
  messageId?: string | null;
  threadId?: string | null;
};

function getAgentMailBaseUrl() {
  const base = env.AGENTMAIL_BASE_URL || "https://api.agentmail.to";
  return base.replace(/\/+$/, "");
}

function isRealAgentMailConfigured() {
  return Boolean(env.AGENTMAIL_API_KEY && env.AGENTMAIL_BASE_URL && env.AGENTMAIL_INBOX_ID);
}

function buildMockResult(channel: "SMS" | "EMAIL"): SendMessageResult {
  const id = `mock-${channel.toLowerCase()}-${Date.now()}`;
  return {
    externalId: id,
    status: "MOCKED",
    provider: "mock",
    inboxId: null,
    messageId: id,
    threadId: `mock-thread-${Date.now()}`
  };
}

export function extractAgentMailMessageText(message: Record<string, unknown>) {
  const directText = [
    message.extracted_text,
    message.text,
    message.body_text,
    message.preview
  ].find((value) => typeof value === "string" && value.trim().length > 0);

  if (typeof directText === "string") {
    return directText.trim();
  }

  const body = message.body;
  if (typeof body === "object" && body !== null) {
    const nestedText = [
      (body as Record<string, unknown>).text,
      (body as Record<string, unknown>).plain,
      (body as Record<string, unknown>).html
    ].find((value) => typeof value === "string" && value.trim().length > 0);

    if (typeof nestedText === "string") {
      return nestedText.trim();
    }
  }

  return "";
}

export async function sendMessage(
  input: SendMessageInput
): Promise<SendMessageResult> {
  const safeBody = input.channel === "SMS" || input.channel === "EMAIL"
    ? enforceSafeClientMessage(input.body)
    : input.body;

  const mode = getMode();

  if (input.channel === "SMS") {
    return buildMockResult("SMS");
  }

  if (input.demoMode || mode === "demo" || !isRealAgentMailConfigured()) {
    if ((mode === "live_demo" || mode === "production") && !env.AGENTMAIL_ALLOW_MOCK) {
      throw new Error(
        `AgentMail not configured and mock not allowed in ${mode} mode.`
      );
    }

    return buildMockResult("EMAIL");
  }

  const response = await fetch(
    `${getAgentMailBaseUrl()}/v0/inboxes/${encodeURIComponent(env.AGENTMAIL_INBOX_ID!)}/messages/send`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": env.AGENTMAIL_API_KEY!,
        ...(input.headers ?? {})
      },
      body: JSON.stringify({
        to: input.to,
        subject: input.subject ?? "",
        text: safeBody
      }),
      cache: "no-store"
    }
  );

  if (!response.ok) {
    throw new Error(`AgentMail HTTP ${response.status}`);
  }

  const payload = await response.json() as Record<string, unknown>;
  const messageId = String(payload.message_id ?? payload.id ?? "");
  const threadId = String(payload.thread_id ?? payload.threadId ?? "");

  const result: SendMessageResult = {
    externalId: messageId || `agentmail-${Date.now()}`,
    status: "SENT",
    provider: "agentmail",
    inboxId: env.AGENTMAIL_INBOX_ID ?? null,
    messageId: messageId || null,
    threadId: threadId || null
  };

  await recordProviderEvent({
    provider: "agentmail",
    eventType: "message.sent",
    status: "processed",
    payload: {
      to: input.to,
      subject: input.subject ?? "",
      inboxId: env.AGENTMAIL_INBOX_ID ?? null,
      messageId: result.messageId,
      threadId: result.threadId
    }
  });

  return result;
}

export const sendClientMessage = sendMessage;
