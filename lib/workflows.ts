import { AgentStatus, AgentType, CaseStatus } from "@prisma/client";
import type { AttorneyContext } from "@/lib/auth";
import { db } from "@/lib/db";
import { publishCaseEvent } from "@/lib/events";
import {
  buildDemoInsuranceTranscript,
  demoClaim,
  demoClient,
  demoProviders
} from "@/lib/demo-content";
import {
  extractInsuranceFacts,
  extractIntakeFacts,
  type InsuranceExtraction,
  type IntakeExtraction
} from "@/lib/extraction";
import { placeOutboundCall } from "@/lib/agentphone";
import { sendClientMessage } from "@/lib/agentmail";
import { confirmCasePayment } from "@/lib/payments";
import { storeCaseFactsMemory } from "@/lib/supermemory";
import { enforceSafeClientMessage } from "@/lib/sanitize";
import { queueBrowserUseTask } from "@/lib/browseruse";

type IntakeInput = {
  transcript: string;
  externalCallId?: string;
  phone?: string | null;
  email?: string | null;
  demoMode?: boolean;
};

export async function createCaseFromIntake(
  attorney: AttorneyContext,
  input: IntakeInput
) {
  const mockIntake: IntakeExtraction = {
    ...demoClient
  };

  const extraction = await extractIntakeFacts(input.transcript, mockIntake);
  const hasEnoughFacts = Boolean(
    extraction.data.clientName &&
      (extraction.data.accidentDate || extraction.data.accidentLocation)
  );

  const nextStatus = hasEnoughFacts
    ? CaseStatus.INTAKE_COMPLETE
    : CaseStatus.INTAKE_REVIEW_NEEDED;

  const caseRecord = await db.case.create({
    data: {
      tenantId: attorney.tenantId,
      attorneyId: attorney.attorneyId,
      demoMode: Boolean(input.demoMode),
      status: nextStatus,
      clientName: extraction.data.clientName ?? "Intake Review Required",
      phone: extraction.data.phone ?? input.phone ?? null,
      email: extraction.data.email ?? input.email ?? null,
      accidentDate: extraction.data.accidentDate
        ? new Date(`${extraction.data.accidentDate}T00:00:00.000Z`)
        : null,
      accidentLocation: extraction.data.accidentLocation,
      injuryDescription: extraction.data.injuryDescription,
      treatingProviders:
        extraction.data.treatingProviders.length > 0
          ? extraction.data.treatingProviders
          : demoClient.treatingProviders,
      insuranceCarrier: extraction.data.insuranceCarrier,
      policyNumber: extraction.data.policyNumber,
      opposingParty: extraction.data.opposingParty,
      policeReportNumber: extraction.data.policeReportNumber,
      factsSummary: extraction.data,
      notes: extraction.partial ? "Partial intake extraction. Manual review recommended." : null,
      transcripts: {
        create: {
          externalCallId: input.externalCallId,
          direction: "INBOUND",
          participant: "Prospective client",
          durationSeconds: 240,
          transcript: input.transcript,
          summary: hasEnoughFacts
            ? "Client intake captured."
            : "Intake extraction partial; review required.",
          extractedData: extraction.data
        }
      }
    }
  });

  publishCaseEvent(caseRecord.id, "case_created", {
    clientName: caseRecord.clientName,
    status: caseRecord.status
  });

  await storeCaseFactsMemory(caseRecord.id, extraction.data, attorney.demoMode);

  return {
    caseRecord,
    extraction,
    needsReview: nextStatus === CaseStatus.INTAKE_REVIEW_NEEDED
  };
}

async function ensureBaseTasks(caseId: string) {
  const existing = await db.agentTask.findMany({
    where: { caseId }
  });

  const required = [
    {
      type: AgentType.INSURANCE_CARRIER,
      title: "Open insurance claim"
    },
    {
      type: AgentType.MEDICAL_RECORDS,
      title: "Send HIPAA and confirm record ETAs"
    },
    {
      type: AgentType.CLIENT_COMMS,
      title: "Send client status update"
    },
    {
      type: AgentType.BROWSER_FORM,
      title: "Queue browser-form automation stub"
    }
  ];

  for (const item of required) {
    if (!existing.find((task) => task.type === item.type)) {
      await db.agentTask.create({
        data: {
          caseId,
          type: item.type,
          title: item.title,
          status: AgentStatus.PENDING
        }
      });
    }
  }
}

export async function autoSignRetainerAndDispatch(caseId: string, attorney: AttorneyContext) {
  await confirmCasePayment(
    caseId,
    attorney.attorneyId,
    {
      source: "demo-auto-sign",
      amountCents: 50000,
      currency: "USD"
    },
    "demo-auto-sign"
  );

  return dispatchAgents(caseId, attorney, true);
}

export async function dispatchAgents(
  caseId: string,
  attorney: AttorneyContext,
  runImmediately = false
) {
  await ensureBaseTasks(caseId);
  await db.case.update({
    where: { id: caseId },
    data: {
      status: CaseStatus.AGENTS_DISPATCHED,
      lastEventAt: new Date()
    }
  });

  publishCaseEvent(caseId, "agents_dispatched", {
    runImmediately
  });

  if (!runImmediately) {
    return {
      status: "queued"
    };
  }

  await runInsuranceAgent(caseId, attorney);
  await runRecordsAgent(caseId, attorney);
  await runCommsAgent(caseId, attorney);
  await runBrowserFormStub(caseId);
  await updateCaseReviewReadiness(caseId);

  return {
    status: "completed"
  };
}

async function setTaskState(
  taskId: string,
  status: AgentStatus,
  update: Record<string, unknown> = {}
) {
  return db.agentTask.update({
    where: { id: taskId },
    data: {
      status,
      ...update
    }
  });
}

export async function runInsuranceAgent(
  caseId: string,
  attorney: AttorneyContext
): Promise<void> {
  const caseRecord = await db.case.findFirstOrThrow({
    where: {
      id: caseId,
      tenantId: attorney.tenantId,
      attorneyId: attorney.attorneyId
    },
    include: {
      insuranceClaim: true,
      tasks: true
    }
  });

  const task = caseRecord.tasks.find((item) => item.type === AgentType.INSURANCE_CARRIER);
  if (!task) {
    throw new Error("Insurance task missing.");
  }

  await setTaskState(task.id, AgentStatus.RUNNING, {
    startedAt: new Date(),
    lastError: null
  });
  publishCaseEvent(caseId, "agent_running", {
    agentType: AgentType.INSURANCE_CARRIER
  });

  const outboundCall = await placeOutboundCall({
    to: caseRecord.insuranceClaim?.adjusterPhone ?? "(800) 782-8332",
    caseId,
    taskId: task.id,
    purpose: "insurance_claim",
    demoMode: attorney.demoMode
  });

  await processInsuranceCallResult(caseId, task.id, outboundCall, attorney);
}

export async function processInsuranceCallResult(
  caseId: string,
  taskId: string,
  call: {
    externalCallId: string;
    transcript: string;
    durationSeconds: number;
    participant: string;
    extractedHint?: Record<string, unknown>;
  },
  attorney: AttorneyContext
): Promise<void> {
  const extraction = await extractInsuranceFacts(
    call.transcript || buildDemoInsuranceTranscript(),
    demoClaim satisfies InsuranceExtraction
  );

  await db.callTranscript.create({
    data: {
      caseId,
      taskId,
      externalCallId: call.externalCallId,
      direction: "OUTBOUND",
      participant: call.participant,
      durationSeconds: call.durationSeconds,
      transcript: call.transcript,
      summary: "Carrier call transcript received",
      extractedData: extraction.data
    }
  });

  if (call.durationSeconds < 30) {
    const task = await db.agentTask.findUniqueOrThrow({ where: { id: taskId } });
    if (task.retryCount < 1) {
      await setTaskState(taskId, AgentStatus.RETRY_PENDING, {
        retryCount: task.retryCount + 1,
        lastError: "Carrier call shorter than 30 seconds. Retrying."
      });
      publishCaseEvent(caseId, "agent_retry_pending", {
        agentType: AgentType.INSURANCE_CARRIER
      });
      await runInsuranceAgent(caseId, attorney);
      return;
    }

    await setTaskState(taskId, AgentStatus.MANUAL_NEEDED, {
      completedAt: new Date(),
      lastError: "Carrier call too short after retry.",
      requiresReview: true
    });
    publishCaseEvent(caseId, "agent_manual_needed", {
      agentType: AgentType.INSURANCE_CARRIER
    });
    return;
  }

  await db.insuranceClaim.upsert({
    where: { caseId },
    update: {
      carrier: "State Farm",
      policyNumber: demoClient.policyNumber,
      claimNumber: extraction.data.claimNumber,
      adjusterName: extraction.data.adjusterName,
      adjusterPhone: extraction.data.adjusterPhone,
      adjusterEmail: extraction.data.adjusterEmail,
      coverageConfirmed: extraction.data.coverageConfirmed,
      claimOpened: extraction.data.claimOpened,
      statusNote:
        extraction.data.claimNumber === null
          ? "Claim number missing. Transcript review needed."
          : extraction.data.notes
    },
    create: {
      caseId,
      carrier: "State Farm",
      policyNumber: demoClient.policyNumber,
      claimNumber: extraction.data.claimNumber,
      adjusterName: extraction.data.adjusterName,
      adjusterPhone: extraction.data.adjusterPhone,
      adjusterEmail: extraction.data.adjusterEmail,
      coverageConfirmed: extraction.data.coverageConfirmed,
      claimOpened: extraction.data.claimOpened,
      statusNote:
        extraction.data.claimNumber === null
          ? "Claim number missing. Transcript review needed."
          : extraction.data.notes
    }
  });

  await setTaskState(taskId, AgentStatus.COMPLETED, {
    completedAt: new Date(),
    extractedFacts: extraction.data,
    requiresReview: extraction.data.claimNumber === null
  });

  await db.case.update({
    where: { id: caseId },
    data: {
      status: CaseStatus.RECORDS_PENDING,
      lastEventAt: new Date()
    }
  });

  publishCaseEvent(caseId, "insurance_completed", {
    claimNumber: extraction.data.claimNumber,
    adjusterName: extraction.data.adjusterName
  });
}

export async function runRecordsAgent(caseId: string, attorney: AttorneyContext) {
  const caseRecord = await db.case.findFirstOrThrow({
    where: {
      id: caseId,
      tenantId: attorney.tenantId,
      attorneyId: attorney.attorneyId
    },
    include: {
      tasks: true
    }
  });

  const task = caseRecord.tasks.find((item) => item.type === AgentType.MEDICAL_RECORDS);
  if (!task) {
    throw new Error("Records task missing.");
  }

  await setTaskState(task.id, AgentStatus.RUNNING, {
    startedAt: new Date(),
    lastError: null
  });
  publishCaseEvent(caseId, "agent_running", {
    agentType: AgentType.MEDICAL_RECORDS
  });

  await db.medicalRecord.deleteMany({ where: { caseId } });
  await db.medicalRecord.createMany({
    data: demoProviders.map((provider) => ({
      caseId,
      providerName: provider.providerName,
      eta: provider.eta,
      requestStatus: provider.requestStatus,
      needsManualFollowup: provider.needsManualFollowup,
      lastContactedAt: new Date(),
      notes: provider.needsManualFollowup ? "No answer. Retry later or manual follow-up." : null
    }))
  });

  await setTaskState(task.id, AgentStatus.COMPLETED, {
    completedAt: new Date(),
    extractedFacts: {
      providers: demoProviders
    },
    requiresReview: true
  });

  publishCaseEvent(caseId, "records_updated", {
    providers: demoProviders.length
  });
}

export async function runCommsAgent(caseId: string, attorney: AttorneyContext) {
  const caseRecord = await db.case.findFirstOrThrow({
    where: {
      id: caseId,
      tenantId: attorney.tenantId,
      attorneyId: attorney.attorneyId
    },
    include: {
      tasks: true
    }
  });

  const task = caseRecord.tasks.find((item) => item.type === AgentType.CLIENT_COMMS);
  if (!task) {
    throw new Error("Client comms task missing.");
  }

  await setTaskState(task.id, AgentStatus.RUNNING, {
    startedAt: new Date()
  });
  publishCaseEvent(caseId, "agent_running", {
    agentType: AgentType.CLIENT_COMMS
  });

  const smsBody = enforceSafeClientMessage(
    "ClaimRunner update: claim opened, provider requests sent, and attorney review remains required before any packet leaves system."
  );
  const emailBody = enforceSafeClientMessage(
    "ClaimRunner opened the insurance claim, requested medical records, and logged next checkpoints. Attorney review stays required before any demand packet leaves system."
  );

  const [smsResult, emailResult] = await Promise.all([
    sendClientMessage({
      to: caseRecord.phone ?? demoClient.phone,
      body: smsBody,
      channel: "SMS",
      demoMode: attorney.demoMode
    }),
    sendClientMessage({
      to: caseRecord.email ?? demoClient.email,
      subject: "ClaimRunner case update",
      body: emailBody,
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
        body: smsBody,
        externalId: smsResult.externalId,
        status: smsResult.status
      },
      {
        caseId,
        channel: "EMAIL",
        direction: "OUTBOUND",
        subject: "ClaimRunner case update",
        body: emailBody,
        externalId: emailResult.externalId,
        status: emailResult.status
      }
    ]
  });

  await setTaskState(task.id, AgentStatus.COMPLETED, {
    completedAt: new Date(),
    extractedFacts: {
      sms: smsResult.status,
      email: emailResult.status
    }
  });

  publishCaseEvent(caseId, "client_update_sent", {
    sms: smsResult.status,
    email: emailResult.status
  });
}

export async function runBrowserFormStub(caseId: string) {
  const task = await db.agentTask.findFirst({
    where: {
      caseId,
      type: AgentType.BROWSER_FORM
    }
  });

  if (!task) {
    return;
  }

  await setTaskState(task.id, AgentStatus.COMPLETED, {
    startedAt: new Date(),
    completedAt: new Date(),
    extractedFacts: await queueBrowserUseTask({
      caseId,
      carrier: demoClient.insuranceCarrier,
      purpose: "claim_form"
    })
  });
}

export async function updateCaseReviewReadiness(caseId: string) {
  const caseRecord = await db.case.findUniqueOrThrow({
    where: { id: caseId },
    include: {
      tasks: true
    }
  });

  const insuranceDone = caseRecord.tasks.some(
    (task) => task.type === AgentType.INSURANCE_CARRIER && task.status === AgentStatus.COMPLETED
  );
  const recordsDone = caseRecord.tasks.some(
    (task) =>
      task.type === AgentType.MEDICAL_RECORDS &&
      (task.status === AgentStatus.COMPLETED || task.status === AgentStatus.MANUAL_NEEDED)
  );
  const commsDone = caseRecord.tasks.some(
    (task) => task.type === AgentType.CLIENT_COMMS && task.status === AgentStatus.COMPLETED
  );

  if (insuranceDone && recordsDone && commsDone && caseRecord.paymentConfirmedAt) {
    await db.case.update({
      where: { id: caseId },
      data: {
        status: CaseStatus.REVIEW_READY,
        lastEventAt: new Date()
      }
    });
    publishCaseEvent(caseId, "review_ready", {
      caseStatus: CaseStatus.REVIEW_READY
    });
  }
}

export async function approveAttorneyReview(caseId: string, attorney: AttorneyContext) {
  const caseRecord = await db.case.findFirstOrThrow({
    where: {
      id: caseId,
      tenantId: attorney.tenantId,
      attorneyId: attorney.attorneyId
    }
  });

  await db.case.update({
    where: { id: caseRecord.id },
    data: {
      reviewApprovedAt: new Date(),
      lastEventAt: new Date()
    }
  });

  await db.caseDocument.updateMany({
    where: {
      caseId,
      type: "DEMAND_PACKET"
    },
    data: {
      approvedAt: new Date(),
      status: "APPROVED_FOR_GENERATION"
    }
  });

  publishCaseEvent(caseId, "attorney_review_approved", {
    caseStatus: caseRecord.status
  });
}
