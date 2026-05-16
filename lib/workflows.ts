import {
  AgentStatus,
  AgentType,
  CallDirection,
  CaseStatus,
  DocumentStatus,
  DocumentType,
  PartyType,
  Prisma
} from "@prisma/client";
import type { AttorneyContext } from "@/lib/auth";
import { db } from "@/lib/db";
import { env, getMode } from "@/lib/env";
import { publishCaseEvent } from "@/lib/events";
import {
  buildDemoInsuranceTranscript,
  demoClaim,
  demoClient,
  demoProviders
} from "@/lib/demo-content";
import {
  extractInsurance,
  extractIntake,
  extractRecords,
  extractEtaDays,
  type InsuranceExtraction,
  type IntakeExtraction
} from "@/lib/extraction";
import { placeOutboundCall } from "@/lib/agentphone";
import { sendMessage } from "@/lib/agentmail";
import {
  buildProviderContactEmail,
  normalizeCallWebhookBody
} from "@/lib/normalizers";
import {
  createRetainerPayment,
  markPaymentPaidByProviderId
} from "@/lib/payments";
import { storeCaseFactsMemory } from "@/lib/supermemory";
import { enforceSafeClientMessage } from "@/lib/sanitize";
import { indexTranscriptInMoss } from "@/lib/moss";
import { generateStructured } from "@/lib/gemini";
import { CLIENT_COMMS_PROMPT } from "@/lib/prompts";

type JsonMap = Record<string, unknown>;

type IntakeInput = {
  transcript: string;
  callId?: string | null;
  durationSeconds?: number;
  fromNumber?: string | null;
  email?: string | null;
  demoMode?: boolean;
};

type CallCompletionInput = ReturnType<typeof normalizeCallWebhookBody>;

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

async function executeBackgroundWork(label: string, work: () => Promise<void>) {
  try {
    await work();
  } catch (error) {
    console.error(`[claimrunner-background:${label}]`, error);
  }
}

function isPendingAgentStatus(status: AgentStatus) {
  const pendingStatuses: AgentStatus[] = [
    AgentStatus.PENDING,
    AgentStatus.RETRY_PENDING,
    AgentStatus.FAILED,
    AgentStatus.MANUAL_NEEDED
  ];

  return pendingStatuses.includes(status);
}

function isDoneOrManualStatus(status: AgentStatus) {
  return status === AgentStatus.COMPLETED || status === AgentStatus.MANUAL_NEEDED;
}

function summarizeIntake(extraction: IntakeExtraction) {
  return {
    clientName: extraction.clientName,
    accidentDate: extraction.accidentDate,
    accidentLocation: extraction.accidentLocation,
    providers: extraction.treatingProviders.length
  };
}

function summarizeInsurance(extraction: InsuranceExtraction) {
  return {
    claimNumber: extraction.claimNumber,
    claimOpened: extraction.claimOpened,
    coverageConfirmed: extraction.coverageConfirmed,
    adjusterName: extraction.adjusterName
  };
}

function buildRetainerPreview(clientName: string) {
  return `Retainer ready for ${clientName}. Attorney approval required before any demand packet is sent.`;
}

function buildDefaultProviderPhone(index: number) {
  return `(916) 555-01${(50 + index).toString().padStart(2, "0")}`;
}

function normalizeSms(text: string) {
  const safe = enforceSafeClientMessage(text).replace(/\s+/g, " ").trim();
  return safe.length <= 160 ? safe : `${safe.slice(0, 157).trimEnd()}...`;
}

async function generateClientComms(caseRecord: {
  clientName: string;
  insuranceCarrier: string | null;
}) {
  const fallback = {
    sms: normalizeSms(
      `ClaimRunner update: ${caseRecord.insuranceCarrier ?? "carrier"} outreach started, records requested, attorney review required before any demand is sent.`
    ),
    emailBody: enforceSafeClientMessage(
      `ClaimRunner has started carrier outreach and requested medical records. Next checkpoints are logged in your case timeline. Attorney review remains required before any demand packet is sent.`
    )
  };

  const result = await generateStructured<{
    sms: string;
    emailBody: string;
  }>({
    schemaLabel: "ClientComms",
    systemPrompt: CLIENT_COMMS_PROMPT,
    userPrompt: `Client: ${caseRecord.clientName}\nCarrier: ${caseRecord.insuranceCarrier ?? "Unknown"}`,
    mock: () => fallback
  });

  const emailSentences = (result.data.emailBody ?? fallback.emailBody)
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join(" ");

  return {
    sms: normalizeSms(result.data.sms ?? fallback.sms),
    emailBody: enforceSafeClientMessage(emailSentences || fallback.emailBody)
  };
}

async function getScopedCaseOrThrow(caseId: string, attorney: AttorneyContext) {
  return db.case.findFirstOrThrow({
    where: {
      id: caseId,
      tenantId: attorney.tenantId,
      attorneyId: attorney.attorneyId
    },
    include: {
      parties: true,
      tasks: true,
      payments: true,
      documents: true,
      medicalRecords: true,
      insuranceClaim: true
    }
  });
}

async function createProviderParties(caseId: string, providers: string[]) {
  const created = [] as Array<{
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
  }>;

  for (const [index, providerName] of providers.entries()) {
    const party = await db.caseParty.create({
      data: {
        caseId,
        type: PartyType.MEDICAL_PROVIDER,
        name: providerName,
        email: buildProviderContactEmail(providerName),
        phone: buildDefaultProviderPhone(index),
        organization: providerName
      }
    });
    created.push({
      id: party.id,
      name: party.name,
      email: party.email,
      phone: party.phone
    });
  }

  return created;
}

async function ensureDispatchTasks(caseId: string, providerParties: Array<{ id: string; name: string }>) {
  const existing = await db.agentTask.findMany({
    where: { caseId }
  });

  if (existing.length > 0) {
    return {
      created: false,
      tasks: existing
    };
  }

  const insuranceTask = await db.agentTask.create({
    data: {
      caseId,
      type: AgentType.INSURANCE_CARRIER,
      title: "Open insurance claim"
    }
  });

  const commsTask = await db.agentTask.create({
    data: {
      caseId,
      type: AgentType.CLIENT_COMMS,
      title: "Send client status update"
    }
  });

  const recordTasks = [] as Awaited<ReturnType<typeof db.agentTask.create>>[];

  for (const provider of providerParties) {
    const medicalRecord = await db.medicalRecord.findFirst({
      where: {
        caseId,
        casePartyId: provider.id
      }
    });

    const task = await db.agentTask.create({
      data: {
        caseId,
        type: AgentType.MEDICAL_RECORDS,
        title: `Request records from ${provider.name}`,
        metadata: toJsonValue({
          providerPartyId: provider.id,
          providerName: provider.name,
          medicalRecordId: medicalRecord?.id ?? null
        })
      }
    });

    recordTasks.push(task);
  }

  return {
    created: true,
    tasks: [insuranceTask, commsTask, ...recordTasks]
  };
}

async function completeInsuranceTaskFromCall(
  attorney: AttorneyContext,
  taskId: string,
  payload: CallCompletionInput
) {
  const task = await db.agentTask.findUniqueOrThrow({
    where: { id: taskId },
    include: {
      case: true
    }
  });

  const transcriptRow = await db.callTranscript.create({
    data: {
      caseId: task.caseId,
      taskId: task.id,
      callId: payload.callId ?? task.callId ?? crypto.randomUUID(),
      agentType: AgentType.INSURANCE_CARRIER,
      direction: payload.direction,
      participant: payload.participant,
      durationSeconds: payload.durationSeconds,
      transcript: payload.transcript ?? "",
      summary: "Insurance carrier transcript captured"
    }
  });

  const extraction = await extractInsurance(
    payload.transcript ?? buildDemoInsuranceTranscript(),
    demoClaim satisfies InsuranceExtraction
  );

  await db.callTranscript.update({
    where: { id: transcriptRow.id },
    data: {
      extractedData: toJsonValue(extraction.data)
    }
  });

  await db.insuranceClaim.upsert({
    where: { caseId: task.caseId },
    update: {
      carrier: task.case.insuranceCarrier,
      policyNumber: task.case.policyNumber,
      claimNumber: extraction.data.claimNumber,
      adjusterName: extraction.data.adjusterName,
      adjusterPhone: extraction.data.adjusterPhone,
      adjusterEmail: extraction.data.adjusterEmail,
      coverageConfirmed: extraction.data.coverageConfirmed,
      claimOpened: extraction.data.claimOpened,
      openedAt:
        extraction.data.claimOpened || extraction.data.claimNumber ? new Date() : undefined,
      statusNote: extraction.data.notes,
      metadata: toJsonValue({
        source: extraction.source,
        partial: extraction.partial
      })
    },
    create: {
      caseId: task.caseId,
      carrier: task.case.insuranceCarrier,
      policyNumber: task.case.policyNumber,
      claimNumber: extraction.data.claimNumber,
      adjusterName: extraction.data.adjusterName,
      adjusterPhone: extraction.data.adjusterPhone,
      adjusterEmail: extraction.data.adjusterEmail,
      coverageConfirmed: extraction.data.coverageConfirmed,
      claimOpened: extraction.data.claimOpened,
      openedAt:
        extraction.data.claimOpened || extraction.data.claimNumber ? new Date() : undefined,
      statusNote: extraction.data.notes,
      metadata: toJsonValue({
        source: extraction.source,
        partial: extraction.partial
      })
    }
  });

  const taskStatus =
    extraction.data.claimOpened || extraction.data.claimNumber
      ? AgentStatus.COMPLETED
      : extraction.data.callSuccessful === false
        ? AgentStatus.FAILED
        : AgentStatus.MANUAL_NEEDED;

  await db.agentTask.update({
    where: { id: task.id },
    data: {
      status: taskStatus,
      completedAt: new Date(),
      requiresReview: taskStatus !== AgentStatus.COMPLETED,
      lastError:
        taskStatus === AgentStatus.COMPLETED
          ? null
          : "Insurance claim facts incomplete. Manual review required.",
      extractedFacts: toJsonValue(extraction.data)
    }
  });

  publishCaseEvent(task.caseId, {
    type: taskStatus === AgentStatus.COMPLETED ? "agent_completed" : "agent_failed",
    payload: {
      agentType: AgentType.INSURANCE_CARRIER,
      ...summarizeInsurance(extraction.data)
    }
  });

  await storeCaseFactsMemory(task.caseId, summarizeInsurance(extraction.data), attorney.demoMode);
  await indexTranscriptInMoss({
    caseId: task.caseId,
    transcriptId: transcriptRow.id,
    transcript: payload.transcript ?? "",
    metadata: {
      taskId: task.id,
      agentType: AgentType.INSURANCE_CARRIER
    }
  });

  if (taskStatus === AgentStatus.COMPLETED) {
    await db.case.update({
      where: { id: task.caseId },
      data: {
        status: CaseStatus.RECORDS_PENDING,
        lastEventAt: new Date()
      }
    });

    await executeBackgroundWork("comms-after-insurance", async () => {
      await runCommsAgent(task.caseId, attorney, "insurance_opened");
    });
  }

  await updateCaseReviewReadiness(task.caseId);
}

async function completeRecordsTaskFromCall(
  attorney: AttorneyContext,
  taskId: string,
  payload: CallCompletionInput
) {
  const task = await db.agentTask.findUniqueOrThrow({
    where: { id: taskId },
    include: {
      case: {
        include: {
          medicalRecords: true,
          parties: true
        }
      }
    }
  });

  const metadata = (task.metadata as JsonMap | null) ?? {};
  const providerName =
    typeof metadata.providerName === "string" ? metadata.providerName : "Medical provider";
  const medicalRecordId =
    typeof metadata.medicalRecordId === "string" ? metadata.medicalRecordId : null;
  const providerPartyId =
    typeof metadata.providerPartyId === "string" ? metadata.providerPartyId : null;

  const transcriptRow = await db.callTranscript.create({
    data: {
      caseId: task.caseId,
      taskId: task.id,
      callId: payload.callId ?? task.callId ?? crypto.randomUUID(),
      agentType: AgentType.MEDICAL_RECORDS,
      direction: payload.direction,
      participant: payload.participant,
      durationSeconds: payload.durationSeconds,
      transcript: payload.transcript ?? "",
      summary: `Records transcript captured for ${providerName}`
    }
  });

  const extraction = await extractRecords(payload.transcript ?? "", providerName);
  const requestStatus = extraction.data.recordsReady
    ? "RECORDS_READY"
    : extraction.data.hipaaConfirmed || extraction.data.eta
      ? "REQUEST_CONFIRMED"
      : "MANUAL_FOLLOW_UP";
  const etaDays = extractEtaDays(extraction.data.eta);
  const taskStatus =
    requestStatus === "MANUAL_FOLLOW_UP"
      ? AgentStatus.MANUAL_NEEDED
      : AgentStatus.COMPLETED;

  if (medicalRecordId) {
    await db.medicalRecord.update({
      where: { id: medicalRecordId },
      data: {
        providerName,
        requestStatus,
        eta: extraction.data.eta,
        etaDays,
        lastContactedAt: new Date(),
        receivedConfirmedAt: extraction.data.recordsReady ? new Date() : null,
        needsManualFollowup: taskStatus !== AgentStatus.COMPLETED,
        notes: extraction.data.notes,
        metadata: toJsonValue({
          hipaaConfirmed: extraction.data.hipaaConfirmed,
          recordsReady: extraction.data.recordsReady
        })
      }
    });
  }

  if (providerPartyId) {
    await db.caseParty.update({
      where: { id: providerPartyId },
      data: {
        notes: extraction.data.notes,
        metadata: toJsonValue({
          eta: extraction.data.eta,
          recordsReady: extraction.data.recordsReady
        })
      }
    });
  }

  await db.callTranscript.update({
    where: { id: transcriptRow.id },
    data: {
      extractedData: toJsonValue(extraction.data)
    }
  });

  await db.agentTask.update({
    where: { id: task.id },
    data: {
      status: taskStatus,
      completedAt: new Date(),
      requiresReview: taskStatus !== AgentStatus.COMPLETED,
      lastError:
        taskStatus === AgentStatus.COMPLETED
          ? null
          : `Records follow-up incomplete for ${providerName}.`,
      extractedFacts: toJsonValue(extraction.data)
    }
  });

  publishCaseEvent(task.caseId, {
    type: "records_update",
    payload: {
      providerName,
      requestStatus,
      eta: extraction.data.eta,
      etaDays
    }
  });

  await storeCaseFactsMemory(
    task.caseId,
    {
      providerName,
      eta: extraction.data.eta,
      etaDays,
      recordsReady: extraction.data.recordsReady
    },
    attorney.demoMode
  );
  await indexTranscriptInMoss({
    caseId: task.caseId,
    transcriptId: transcriptRow.id,
    transcript: payload.transcript ?? "",
    metadata: {
      taskId: task.id,
      agentType: AgentType.MEDICAL_RECORDS,
      providerName
    }
  });

  await updateCaseReviewReadiness(task.caseId);
}

export async function createCaseFromIntake(
  attorney: AttorneyContext,
  input: IntakeInput
) {
  const mockIntake: IntakeExtraction = (() => {
    if (getMode() === "live_demo" || getMode() === "production") {
      return {
        clientName: null,
        phone: null,
        email: null,
        accidentDate: null,
        accidentLocation: null,
        injuryDescription: null,
        treatingProviders: [],
        insuranceCarrier: null,
        policyNumber: null,
        opposingParty: null,
        policeReportNumber: null
      };
    }
    return { ...demoClient };
  })();

  const extraction = await extractIntake(input.transcript, mockIntake);
  const providers =
    extraction.data.treatingProviders.length > 0
      ? extraction.data.treatingProviders
      : getMode() === "live_demo" || getMode() === "production"
        ? []
        : [...demoClient.treatingProviders];

  const caseRecord = await db.case.create({
    data: {
      tenantId: attorney.tenantId,
      attorneyId: attorney.attorneyId,
      demoMode: input.demoMode ?? attorney.demoMode,
      status: CaseStatus.RETAINER_SENT,
      clientName: extraction.data.clientName ?? "Intake Review Required",
      clientPhone: extraction.data.phone ?? input.fromNumber ?? null,
      clientEmail: extraction.data.email ?? input.email ?? null,
      accidentDate: extraction.data.accidentDate
        ? new Date(`${extraction.data.accidentDate}T00:00:00.000Z`)
        : null,
      accidentLocation: extraction.data.accidentLocation,
      injuryDescription: extraction.data.injuryDescription,
      treatingProviders: toJsonValue(providers),
      insuranceCarrier: extraction.data.insuranceCarrier,
      policyNumber: extraction.data.policyNumber,
      opposingParty: extraction.data.opposingParty,
      policeReportNumber: extraction.data.policeReportNumber,
      factsSummary: toJsonValue(extraction.data),
      notes: extraction.partial ? "Partial intake extraction. Manual review recommended." : null,
      retainerSentAt: new Date(),
      lastEventAt: new Date()
    }
  });

  await db.caseParty.create({
    data: {
      caseId: caseRecord.id,
      type: PartyType.CLIENT,
      name: caseRecord.clientName,
      phone: caseRecord.clientPhone,
      email: caseRecord.clientEmail
    }
  });

  if (extraction.data.insuranceCarrier) {
    await db.caseParty.create({
      data: {
        caseId: caseRecord.id,
        type: PartyType.INSURANCE_CARRIER,
        name: extraction.data.insuranceCarrier,
        organization: extraction.data.insuranceCarrier
      }
    });
  }

  if (extraction.data.opposingParty) {
    await db.caseParty.create({
      data: {
        caseId: caseRecord.id,
        type: PartyType.OPPOSING_PARTY,
        name: extraction.data.opposingParty
      }
    });
  }

  const providerParties = await createProviderParties(caseRecord.id, providers);

  for (const provider of providerParties) {
    await db.medicalRecord.create({
      data: {
        caseId: caseRecord.id,
        casePartyId: provider.id,
        providerName: provider.name,
        requestStatus: "PENDING_HIPAA"
      }
    });
  }

  await db.callTranscript.create({
    data: {
      caseId: caseRecord.id,
      callId: input.callId ?? crypto.randomUUID(),
      direction: CallDirection.INBOUND,
      participant: caseRecord.clientName,
      durationSeconds: input.durationSeconds ?? 0,
      transcript: input.transcript,
      summary: "Client intake captured",
      extractedData: toJsonValue(extraction.data)
    }
  });

  await db.caseDocument.create({
    data: {
      caseId: caseRecord.id,
      type: DocumentType.RETAINER,
      name: `${caseRecord.clientName} retainer`,
      status: DocumentStatus.SENT,
      requiresAttorneyApproval: false,
      sentAt: new Date(),
      contentPreview: buildRetainerPreview(caseRecord.clientName)
    }
  });

  publishCaseEvent(caseRecord.id, {
    type: "case_created",
    payload: summarizeIntake(extraction.data)
  });

  const payment = await createRetainerPayment(caseRecord.id, attorney.attorneyId, {
    demoMode: input.demoMode ?? attorney.demoMode
  });

  await storeCaseFactsMemory(caseRecord.id, extraction.data, attorney.demoMode);

  if (env.USE_MOCK_RETAINER || attorney.demoMode || input.demoMode) {
    await executeBackgroundWork("mock-retainer-dispatch", async () => {
      if (payment.paymentProviderId) {
        await markPaymentPaidByProviderId(payment.paymentProviderId, {
          mock: true,
          source: "mock-retainer"
        });
        await dispatchAgents(caseRecord.id, attorney);
      }
    });
  }

  return {
    caseRecord,
    extraction
  };
}

export async function autoSignRetainerAndDispatch(caseId: string, attorney: AttorneyContext) {
  const caseRecord = await getScopedCaseOrThrow(caseId, attorney);
  const payment =
    caseRecord.payments.find((item) => item.paymentProviderId) ??
    (await createRetainerPayment(caseId, attorney.attorneyId, {
      demoMode: attorney.demoMode
    }));

  if (payment.paymentProviderId) {
    await markPaymentPaidByProviderId(payment.paymentProviderId, {
      mock: true,
      source: "demo-auto-sign"
    });
  }

  return dispatchAgents(caseId, attorney);
}

export async function dispatchAgents(caseId: string, attorney: AttorneyContext) {
  const caseRecord = await getScopedCaseOrThrow(caseId, attorney);

  if (caseRecord.dispatchStartedAt || caseRecord.tasks.length > 0) {
    return {
      status: "already_dispatched"
    };
  }

  const providerParties = caseRecord.parties.filter(
    (party) => party.type === PartyType.MEDICAL_PROVIDER
  );
  const taskState = await ensureDispatchTasks(caseId, providerParties);

  await db.case.update({
    where: { id: caseId },
    data: {
      dispatchStartedAt: new Date(),
      status: providerParties.length > 0 ? CaseStatus.RECORDS_PENDING : CaseStatus.AGENTS_DISPATCHED,
      lastEventAt: new Date()
    }
  });

  publishCaseEvent(caseId, {
    type: "agents_dispatched",
    payload: {
      taskCount: taskState.tasks.length,
      medicalProviders: providerParties.length
    }
  });

  await executeBackgroundWork("agent-dispatch", async () => {
    await Promise.allSettled([
      runInsuranceAgent(caseId, attorney),
      runRecordsAgent(caseId, attorney),
      runCommsAgent(caseId, attorney, "dispatch")
    ]);
  });

  return {
    status: "queued",
    taskCount: taskState.tasks.length
  };
}

export async function runInsuranceAgent(
  caseId: string,
  attorney: AttorneyContext
): Promise<{ taskId: string; callId: string } | { status: string }> {
  const caseRecord = await getScopedCaseOrThrow(caseId, attorney);
  const task = caseRecord.tasks.find(
    (item) => item.type === AgentType.INSURANCE_CARRIER && isPendingAgentStatus(item.status)
  );

  if (!task) {
    return { status: "no_pending_insurance_task" };
  }

  await db.agentTask.update({
    where: { id: task.id },
    data: {
      status: AgentStatus.RUNNING,
      startedAt: new Date(),
      lastError: null
    }
  });

  publishCaseEvent(caseId, {
    type: "agent_started",
    payload: {
      agentType: AgentType.INSURANCE_CARRIER
    }
  });

  const outboundNumber = (() => {
    if (getMode() === "live_demo" || getMode() === "production") {
      if (!env.AGENTPHONE_TEST_OUTBOUND_NUMBER) {
        throw new Error(
          "AGENTPHONE_TEST_OUTBOUND_NUMBER must be set in live_demo/production mode."
        );
      }
      return env.AGENTPHONE_TEST_OUTBOUND_NUMBER;
    }
    return caseRecord.insuranceClaim?.adjusterPhone ?? env.AGENTPHONE_TEST_OUTBOUND_NUMBER ?? "(800) 782-8332";
  })();

  const outboundCall = await placeOutboundCall({
    to: outboundNumber,
    caseId,
    taskId: task.id,
    purpose: "insurance_claim",
    demoMode: attorney.demoMode,
    clientName: caseRecord.clientName,
    insuranceCarrier: caseRecord.insuranceCarrier ?? undefined,
    policyNumber: caseRecord.policyNumber ?? undefined,
    accidentDate: caseRecord.accidentDate
      ? new Date(caseRecord.accidentDate).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
      : undefined,
  });

  await db.agentTask.update({
    where: { id: task.id },
    data: {
      callId: outboundCall.callId,
      metadata: toJsonValue({
        mock: outboundCall.mock,
        participant: outboundCall.participant
      })
    }
  });

  if (outboundCall.mock && outboundCall.transcript) {
    await executeBackgroundWork("insurance-call-complete", async () => {
      await completeInsuranceTaskFromCall(attorney, task.id, {
        caseId,
        taskId: task.id,
        callId: outboundCall.callId,
        transcript: outboundCall.transcript ?? null,
        durationSeconds: outboundCall.durationSeconds ?? 0,
        participant: outboundCall.participant,
        agentType: AgentType.INSURANCE_CARRIER,
        direction: CallDirection.OUTBOUND,
        metadata: {}
      });
    });
  }

  return {
    taskId: task.id,
    callId: outboundCall.callId
  };
}

export async function runRecordsAgent(
  caseId: string,
  attorney: AttorneyContext
): Promise<{ status: string; tasksProcessed: number }> {
  const caseRecord = await getScopedCaseOrThrow(caseId, attorney);
  const tasks = caseRecord.tasks.filter(
    (item) => item.type === AgentType.MEDICAL_RECORDS && isPendingAgentStatus(item.status)
  );

  for (const task of tasks) {
    const metadata = (task.metadata as JsonMap | null) ?? {};
    const providerPartyId =
      typeof metadata.providerPartyId === "string" ? metadata.providerPartyId : null;
    const providerName =
      typeof metadata.providerName === "string" ? metadata.providerName : task.title;
    const medicalRecordId =
      typeof metadata.medicalRecordId === "string" ? metadata.medicalRecordId : null;
    const providerParty = caseRecord.parties.find((party) => party.id === providerPartyId);
    const medicalRecord = caseRecord.medicalRecords.find((record) => record.id === medicalRecordId);

    if (!providerParty || !medicalRecord) {
      await db.agentTask.update({
        where: { id: task.id },
        data: {
          status: AgentStatus.MANUAL_NEEDED,
          completedAt: new Date(),
          lastError: "Provider metadata missing for records task.",
          requiresReview: true
        }
      });
      publishCaseEvent(caseId, {
        type: "agent_failed",
        payload: {
          agentType: AgentType.MEDICAL_RECORDS,
          providerName
        }
      });
      continue;
    }

    await db.agentTask.update({
      where: { id: task.id },
      data: {
        status: AgentStatus.RUNNING,
        startedAt: new Date(),
        lastError: null
      }
    });

    publishCaseEvent(caseId, {
      type: "agent_started",
      payload: {
        agentType: AgentType.MEDICAL_RECORDS,
        providerName
      }
    });

    const emailResult = await sendMessage({
      to: providerParty.email ?? buildProviderContactEmail(providerName),
      subject: `HIPAA authorization for ${caseRecord.clientName}`,
      body: `ClaimRunner sent HIPAA authorization for ${caseRecord.clientName}. Please confirm receipt and ETA for records release.`,
      channel: "EMAIL",
      demoMode: attorney.demoMode,
      headers: {
        "x-claimrunner-case-id": caseId,
        "x-claimrunner-task-id": task.id,
        "x-claimrunner-medical-record-id": medicalRecord.id
      }
    });

    await db.clientComm.create({
      data: {
        caseId,
        channel: "EMAIL",
        direction: "OUTBOUND",
        subject: `HIPAA authorization for ${caseRecord.clientName}`,
        body: `ClaimRunner sent HIPAA authorization for ${caseRecord.clientName}. Please confirm receipt and ETA for records release.`,
        externalId: emailResult.externalId,
        status: emailResult.status,
        metadata: toJsonValue({
          reason: "records_request",
          providerName,
          providerPartyId,
          medicalRecordId: medicalRecord.id,
          taskId: task.id,
          agentmailMessageId: emailResult.messageId ?? null,
          agentmailThreadId: emailResult.threadId ?? null,
          agentmailInboxId: emailResult.inboxId ?? null,
          provider: emailResult.provider
        })
      }
    });

    await db.medicalRecord.update({
      where: { id: medicalRecord.id },
      data: {
        hipaaSentAt: new Date(),
        lastContactedAt: new Date(),
        requestStatus: "HIPAA_SENT"
      }
    });

    publishCaseEvent(caseId, {
      type: "records_update",
      payload: {
        providerName,
        requestStatus: "HIPAA_SENT"
      }
    });

    const outboundCall = await placeOutboundCall({
      to: providerParty.phone ?? buildDefaultProviderPhone(1),
      caseId,
      taskId: task.id,
      providerName,
      providerPhone: providerParty.phone ?? undefined,
      purpose: "records_request",
      demoMode: attorney.demoMode,
      clientName: caseRecord.clientName
    });

    await db.agentTask.update({
      where: { id: task.id },
      data: {
        callId: outboundCall.callId,
        metadata: toJsonValue({
          ...metadata,
          providerPartyId,
          providerName,
          medicalRecordId: medicalRecord.id
        })
      }
    });

    await db.medicalRecord.update({
      where: { id: medicalRecord.id },
      data: {
        callId: outboundCall.callId
      }
    });

    if (outboundCall.mock && outboundCall.transcript) {
      await executeBackgroundWork("records-call-complete", async () => {
        await completeRecordsTaskFromCall(attorney, task.id, {
          caseId,
          taskId: task.id,
          callId: outboundCall.callId,
          transcript: outboundCall.transcript ?? null,
          durationSeconds: outboundCall.durationSeconds ?? 0,
          participant: outboundCall.participant,
          agentType: AgentType.MEDICAL_RECORDS,
          direction: CallDirection.OUTBOUND,
          metadata: {}
        });
      });
    }
  }

  return {
    status: "queued",
    tasksProcessed: tasks.length
  };
}

export async function runCommsAgent(
  caseId: string,
  attorney: AttorneyContext,
  reason = "status_update"
): Promise<{ status: string }> {
  const caseRecord = await getScopedCaseOrThrow(caseId, attorney);
  const task = caseRecord.tasks.find(
    (item) => item.type === AgentType.CLIENT_COMMS && isPendingAgentStatus(item.status)
  );

  if (!task) {
    return { status: "no_pending_comms_task" };
  }

  await db.agentTask.update({
    where: { id: task.id },
    data: {
      status: AgentStatus.RUNNING,
      startedAt: new Date(),
      lastError: null
    }
  });

  publishCaseEvent(caseId, {
    type: "agent_started",
    payload: {
      agentType: AgentType.CLIENT_COMMS,
      reason
    }
  });

  const comms = await generateClientComms({
    clientName: caseRecord.clientName,
    insuranceCarrier: caseRecord.insuranceCarrier
  });

  const [smsResult, emailResult] = await Promise.all([
    sendMessage({
      to: caseRecord.clientPhone ?? demoClient.phone,
      body: comms.sms,
      channel: "SMS",
      demoMode: attorney.demoMode
    }),
    sendMessage({
      to: caseRecord.clientEmail ?? demoClient.email,
      subject: "ClaimRunner case update",
      body: comms.emailBody,
      channel: "EMAIL",
      demoMode: attorney.demoMode
    })
  ]);

  await db.clientComm.createMany({
    data: [
      {
        caseId,
        channel: "SMS",
        direction: "OUTBOUND",
        body: comms.sms,
        externalId: smsResult.externalId,
        status: smsResult.status,
        metadata: toJsonValue({ reason })
      },
      {
        caseId,
        channel: "EMAIL",
        direction: "OUTBOUND",
        subject: "ClaimRunner case update",
        body: comms.emailBody,
        externalId: emailResult.externalId,
        status: emailResult.status,
        metadata: toJsonValue({ reason })
      }
    ]
  });

  await db.agentTask.update({
    where: { id: task.id },
    data: {
      status: AgentStatus.COMPLETED,
      completedAt: new Date(),
      extractedFacts: toJsonValue({
        reason,
        sms: smsResult.status,
        email: emailResult.status
      })
    }
  });

  publishCaseEvent(caseId, {
    type: "comms_sent",
    payload: {
      reason,
      sms: smsResult.status,
      email: emailResult.status
    }
  });

  await updateCaseReviewReadiness(caseId);
  return { status: "completed" };
}

export async function handleCallWebhook(
  attorney: AttorneyContext,
  payload: CallCompletionInput
) {
  const task =
    (payload.taskId
      ? await db.agentTask.findUnique({
          where: { id: payload.taskId }
        })
      : null) ??
    (payload.callId
      ? await db.agentTask.findFirst({
          where: { callId: payload.callId }
        })
      : null);

  if (!task) {
    throw new Error("Agent task not found for call webhook.");
  }

  const scopedCase = await db.case.findFirst({
    where: {
      id: task.caseId,
      tenantId: attorney.tenantId,
      attorneyId: attorney.attorneyId
    }
  });

  if (!scopedCase) {
    throw new Error("Case outside attorney scope.");
  }

  if (task.type === AgentType.INSURANCE_CARRIER) {
    await completeInsuranceTaskFromCall(attorney, task.id, payload);
    return {
      ok: true,
      taskType: task.type
    };
  }

  if (task.type === AgentType.MEDICAL_RECORDS) {
    await completeRecordsTaskFromCall(attorney, task.id, payload);
    return {
      ok: true,
      taskType: task.type
    };
  }

  const transcript = await db.callTranscript.create({
    data: {
      caseId: task.caseId,
      taskId: task.id,
      callId: payload.callId ?? task.callId ?? crypto.randomUUID(),
      agentType: task.type,
      direction: payload.direction,
      participant: payload.participant,
      durationSeconds: payload.durationSeconds,
      transcript: payload.transcript ?? "",
      summary: "Stored for manual review"
    }
  });

  await indexTranscriptInMoss({
    caseId: task.caseId,
    transcriptId: transcript.id,
    transcript: payload.transcript ?? "",
    metadata: {
      taskId: task.id,
      agentType: task.type
    }
  });

  return {
    ok: true,
    taskType: task.type
  };
}

export async function updateCaseReviewReadiness(caseId: string) {
  const caseRecord = await db.case.findUniqueOrThrow({
    where: { id: caseId },
    include: {
      tasks: true,
      insuranceClaim: true,
      medicalRecords: true
    }
  });

  const insuranceReady = Boolean(
    caseRecord.insuranceClaim?.claimOpened || caseRecord.insuranceClaim?.claimNumber
  );
  const recordsTasks = caseRecord.tasks.filter((task) => task.type === AgentType.MEDICAL_RECORDS);
  const recordsReady =
    recordsTasks.length === 0 ||
    recordsTasks.every((task) => isDoneOrManualStatus(task.status)) ||
    caseRecord.medicalRecords.every(
      (record) => Boolean(record.eta) || Boolean(record.receivedConfirmedAt)
    );

  if (insuranceReady && recordsReady) {
    await db.case.update({
      where: { id: caseId },
      data: {
        status: CaseStatus.REVIEW_READY,
        lastEventAt: new Date()
      }
    });

    publishCaseEvent(caseId, {
      type: "review_ready",
      payload: {
        caseStatus: CaseStatus.REVIEW_READY
      }
    });

    return;
  }

  if (insuranceReady) {
    await db.case.update({
      where: { id: caseId },
      data: {
        status: CaseStatus.RECORDS_PENDING,
        lastEventAt: new Date()
      }
    });
  }
}

export async function approveAttorneyReview(caseId: string, attorney: AttorneyContext) {
  await getScopedCaseOrThrow(caseId, attorney);

  await db.case.update({
    where: { id: caseId },
    data: {
      reviewApprovedAt: new Date(),
      lastEventAt: new Date()
    }
  });

  await db.caseDocument.updateMany({
    where: {
      caseId,
      type: DocumentType.DEMAND_PACKET
    },
    data: {
      approvedAt: new Date(),
      status: DocumentStatus.APPROVED_FOR_GENERATION
    }
  });

  publishCaseEvent(caseId, {
    type: "attorney_review_approved",
    payload: {
      caseStatus: CaseStatus.REVIEW_READY
    }
  });
}

export async function simulateAgentCompletion(caseId: string, attorney: AttorneyContext) {
  const dispatchResult = await dispatchAgents(caseId, attorney);
  if (dispatchResult.status === "queued") {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  const caseRecord = await getScopedCaseOrThrow(caseId, attorney);
  const insuranceTask = caseRecord.tasks.find((task) => task.type === AgentType.INSURANCE_CARRIER);

  if (insuranceTask) {
    await completeInsuranceTaskFromCall(attorney, insuranceTask.id, {
      caseId,
      taskId: insuranceTask.id,
      callId: insuranceTask.callId ?? `mock-call-${insuranceTask.id}-insurance`,
      transcript: buildDemoInsuranceTranscript(),
      durationSeconds: 196,
      participant: "State Farm claims",
      agentType: AgentType.INSURANCE_CARRIER,
      direction: CallDirection.OUTBOUND,
      metadata: {}
    });
  }

  const refreshed = await getScopedCaseOrThrow(caseId, attorney);
  const recordTasks = refreshed.tasks.filter((task) => task.type === AgentType.MEDICAL_RECORDS);

  for (const task of recordTasks) {
    const metadata = (task.metadata as JsonMap | null) ?? {};
    const providerName =
      typeof metadata.providerName === "string" ? metadata.providerName : "Medical provider";

    await completeRecordsTaskFromCall(attorney, task.id, {
      caseId,
      taskId: task.id,
      callId: task.callId ?? `mock-call-${task.id}-records`,
      transcript: `${providerName} confirmed HIPAA receipt and 7 business day ETA. Claim facts include CLM-48291 in related carrier notes.`,
      durationSeconds: 92,
      participant: providerName,
      agentType: AgentType.MEDICAL_RECORDS,
      direction: CallDirection.OUTBOUND,
      metadata: {}
    });
  }

  return getScopedCaseOrThrow(caseId, attorney);
}
