import type { AgentTask, Attorney, Case, Prisma } from "@prisma/client";

export type VoiceBridgeCallContext = {
  clientName: string;
  firmName: string;
  attorneyName: string;
  accidentDate: string;
  insuranceCarrier: string;
  policyNumber: string;
  opposingParty: string;
};

type TaskWithCaseAndAttorney = AgentTask & {
  case: Case & {
    attorney?: Pick<Attorney, "name"> | null;
  };
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function toStringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function toOptionalStringValue(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function formatAccidentDate(value: Date | null | undefined) {
  if (!value) {
    return "Unknown";
  }
  return value.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function buildCaseBackedContext(task: TaskWithCaseAndAttorney): VoiceBridgeCallContext {
  return {
    clientName: task.case.clientName ?? "",
    firmName: "ClaimRunner Law Firm",
    attorneyName: task.case.attorney?.name ?? "",
    accidentDate: formatAccidentDate(task.case.accidentDate),
    insuranceCarrier: task.case.insuranceCarrier ?? "Unknown",
    policyNumber: task.case.policyNumber ?? "Unknown",
    opposingParty: task.case.opposingParty ?? "Unknown",
  };
}

function readStoredVoiceBridgeContext(
  metadata: Prisma.JsonValue | null | undefined
): { to: string | null; callContext: Partial<VoiceBridgeCallContext> } | null {
  const metadataRecord = asRecord(metadata);
  const voiceBridge = asRecord(metadataRecord?.voiceBridge);
  const callContextRecord = asRecord(voiceBridge?.callContext);

  if (!voiceBridge && !callContextRecord) {
    return null;
  }

  return {
    to: toOptionalStringValue(voiceBridge?.to),
    callContext: {
      clientName: toStringValue(callContextRecord?.clientName),
      firmName: toStringValue(callContextRecord?.firmName),
      attorneyName: toStringValue(callContextRecord?.attorneyName),
      accidentDate: toStringValue(callContextRecord?.accidentDate),
      insuranceCarrier: toStringValue(callContextRecord?.insuranceCarrier),
      policyNumber: toStringValue(callContextRecord?.policyNumber),
      opposingParty: toStringValue(callContextRecord?.opposingParty),
    },
  };
}

export function buildVoiceBridgeTaskMetadata(
  existingMetadata: Prisma.JsonValue | null | undefined,
  input: {
    to?: string | null;
    callContext: VoiceBridgeCallContext;
  }
): Prisma.InputJsonValue {
  const current = asRecord(existingMetadata) ?? {};
  const currentVoiceBridge = asRecord(current.voiceBridge) ?? {};

  return {
    ...current,
    voiceBridge: {
      ...currentVoiceBridge,
      to: input.to ?? currentVoiceBridge.to ?? null,
      callContext: input.callContext,
    },
  } as Prisma.InputJsonValue;
}

export function resolveVoiceBridgeTaskContext(task: TaskWithCaseAndAttorney) {
  const fallback = buildCaseBackedContext(task);
  const stored = readStoredVoiceBridgeContext(task.metadata);

  if (!stored) {
    return {
      source: "case" as const,
      to: null,
      callContext: fallback,
    };
  }

  return {
    source: "metadata" as const,
    to: stored.to,
    callContext: {
      clientName: stored.callContext.clientName || fallback.clientName,
      firmName: stored.callContext.firmName || fallback.firmName,
      attorneyName: stored.callContext.attorneyName || fallback.attorneyName,
      accidentDate: stored.callContext.accidentDate || fallback.accidentDate,
      insuranceCarrier: stored.callContext.insuranceCarrier || fallback.insuranceCarrier,
      policyNumber: stored.callContext.policyNumber || fallback.policyNumber,
      opposingParty: stored.callContext.opposingParty || fallback.opposingParty,
    },
  };
}
