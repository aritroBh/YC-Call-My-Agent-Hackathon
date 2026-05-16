import { CallDirection } from "@prisma/client";

type JsonRecord = Record<string, unknown>;

function asRecord(input: unknown): JsonRecord {
  return input && typeof input === "object" ? (input as JsonRecord) : {};
}

function asString(input: unknown) {
  return typeof input === "string" && input.trim().length > 0 ? input.trim() : null;
}

function asNumber(input: unknown) {
  if (typeof input === "number" && Number.isFinite(input)) {
    return input;
  }

  if (typeof input === "string" && input.trim().length > 0) {
    const parsed = Number(input);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

export function normalizeIntakeWebhookBody(input: unknown) {
  const body = asRecord(input);

  return {
    callId: asString(body.call_id) ?? asString(body.callId),
    transcript: asString(body.transcript) ?? asString(body.transcript_text),
    durationSeconds: asNumber(body.duration) ?? asNumber(body.duration_seconds) ?? 0,
    fromNumber: asString(body.from_number) ?? asString(body.from),
    email: asString(body.email),
    demoMode: body.demoMode === true || body.demo_mode === true,
    metadata: asRecord(body.metadata)
  };
}

export function normalizePaymentWebhookBody(input: unknown) {
  const body = asRecord(input);

  return {
    paymentProviderId:
      asString(body.paymentProviderId) ??
      asString(body.payment_provider_id) ??
      asString(body.spongeId) ??
      asString(body.sponge_id),
    amountCents: asNumber(body.amountCents) ?? asNumber(body.amount_cents),
    currency: asString(body.currency) ?? "USD",
    status: asString(body.status) ?? "PAID",
    metadata: body
  };
}

export function normalizeCallWebhookBody(input: unknown) {
  const body = asRecord(input);
  const metadata = asRecord(body.metadata);
  const direction = (asString(body.direction) ?? "OUTBOUND").toUpperCase();

  return {
    caseId: asString(body.caseId) ?? asString(body.case_id) ?? asString(metadata.caseId),
    taskId: asString(body.taskId) ?? asString(body.task_id) ?? asString(metadata.taskId) ?? asString(metadata.task_id),
    callId:
      asString(body.callId) ??
      asString(body.call_id) ??
      asString(body.externalCallId) ??
      asString(body.external_call_id),
    transcript: asString(body.transcript) ?? asString(body.transcript_text),
    durationSeconds: asNumber(body.durationSeconds) ?? asNumber(body.duration_seconds) ?? 0,
    participant:
      asString(body.participant) ??
      asString(body.from_number) ??
      asString(body.from) ??
      "AgentPhone",
    agentType: asString(body.agentType) ?? asString(body.agent_type),
    direction:
      direction === CallDirection.INBOUND ? CallDirection.INBOUND : CallDirection.OUTBOUND,
    metadata
  };
}

export function buildProviderContactEmail(providerName: string) {
  return `${providerName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "")}@records.example`;
}
