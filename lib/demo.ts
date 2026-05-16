import { AgentStatus, AgentType, CallDirection, CaseStatus, DocumentStatus, DocumentType, PartyType, PaymentStatus, PaymentType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { clearCaseEventHistory, publishCaseEvent } from "@/lib/events";
import { storeCaseFactsMemory } from "@/lib/supermemory";
import { indexTranscriptInMoss } from "@/lib/moss";
import { env, getMode } from "@/lib/env";
import { getOrCreateDemoAttorney, getOrCreateHackathonAttorney } from "@/lib/auth";
import { buildDemoIntakeTranscript, buildDemoInsuranceTranscript, buildDemoMercyTranscript, buildDemoOrtegaTranscript, buildDemoUcDavisTranscript, demoClaim, demoClient, demoProviders } from "@/lib/demo-content";
import {
  autoSignRetainerAndDispatch,
  createCaseFromIntake,
  simulateAgentCompletion
} from "@/lib/workflows";

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

function toAttorneyContext(attorney: Awaited<ReturnType<typeof getOrCreateDemoAttorney>>) {
  return {
    attorneyId: attorney.id,
    tenantId: attorney.tenantId,
    attorneyEmail: attorney.email,
    demoMode: attorney.demoMode
  };
}

export async function resetDemoData() {
  const attorney = await getOrCreateDemoAttorney();
  const demoCases = await db.case.findMany({
    where: {
      tenantId: attorney.tenantId,
      attorneyId: attorney.id
    },
    select: {
      id: true
    }
  });

  for (const caseItem of demoCases) {
    clearCaseEventHistory(caseItem.id);
  }

  await db.caseDocument.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.id
      }
    }
  });
  await db.clientComm.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.id
      }
    }
  });
  await db.payment.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.id
      }
    }
  });
  await db.callTranscript.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.id
      }
    }
  });
  await db.medicalRecord.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.id
      }
    }
  });
  await db.insuranceClaim.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.id
      }
    }
  });
  await db.agentTask.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.id
      }
    }
  });
  await db.caseParty.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.id
      }
    }
  });
  await db.case.deleteMany({
    where: {
      tenantId: attorney.tenantId,
      attorneyId: attorney.id
    }
  });
}

export async function seedDemoCase() {
  await resetDemoData();
  const attorney = await getOrCreateDemoAttorney();
  const attorneyContext = toAttorneyContext(attorney);

  const created = await createCaseFromIntake(attorneyContext, {
    transcript: buildDemoIntakeTranscript(),
    callId: "demo-intake-call",
    durationSeconds: 244,
    fromNumber: "(916) 555-0142",
    email: "m.rodriguez@email.com",
    demoMode: true
  });

  await autoSignRetainerAndDispatch(created.caseRecord.id, attorneyContext);
  return simulateAgentCompletion(created.caseRecord.id, attorneyContext);
}

export async function runFullDemoFlow() {
  await resetDemoData();
  const isLive = getMode() === "live_demo";
  const attorney = isLive ? await getOrCreateHackathonAttorney() : await getOrCreateDemoAttorney();
  const ac = toAttorneyContext(attorney);

  // 1. Create case
  const caseRecord = await db.case.create({
    data: {
      tenantId: ac.tenantId,
      attorneyId: ac.attorneyId,
      demoMode: !isLive,
      status: CaseStatus.INTAKE_PENDING,
      clientName: demoClient.clientName,
      clientPhone: demoClient.phone,
      clientEmail: demoClient.email,
      accidentDate: new Date("2026-04-03T00:00:00.000Z"),
      accidentLocation: demoClient.accidentLocation,
      injuryDescription: demoClient.injuryDescription,
      treatingProviders: toJsonValue(demoClient.treatingProviders),
      insuranceCarrier: demoClient.insuranceCarrier,
      policyNumber: demoClient.policyNumber,
      opposingParty: demoClient.opposingParty,
      policeReportNumber: demoClient.policeReportNumber,
      factsSummary: toJsonValue(demoClient),
      lastEventAt: new Date()
    }
  });

  // Client party
  await db.caseParty.create({
    data: {
      caseId: caseRecord.id,
      type: PartyType.CLIENT,
      name: demoClient.clientName,
      phone: demoClient.phone,
      email: demoClient.email
    }
  });

  await db.caseParty.create({
    data: {
      caseId: caseRecord.id,
      type: PartyType.INSURANCE_CARRIER,
      name: demoClient.insuranceCarrier,
      organization: demoClient.insuranceCarrier
    }
  });

  await db.caseParty.create({
    data: {
      caseId: caseRecord.id,
      type: PartyType.OPPOSING_PARTY,
      name: demoClient.opposingParty
    }
  });

  // Provider parties + medical records
  const providerNames = [
    "UC Davis Medical Center",
    "Mercy General Hospital",
    "Dr. James Ortega, MD"
  ];

  for (const name of providerNames) {
    const party = await db.caseParty.create({
      data: {
        caseId: caseRecord.id,
        type: PartyType.MEDICAL_PROVIDER,
        name,
        email: `${name.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "")}@records.example`,
        organization: name
      }
    });
    await db.medicalRecord.create({
      data: {
        caseId: caseRecord.id,
        casePartyId: party.id,
        providerName: name,
        requestStatus: "PENDING_HIPAA"
      }
    });
  }

  // Intake transcript
  const intakeTranscriptRecord = await db.callTranscript.create({
    data: {
      caseId: caseRecord.id,
      callId: "demo-intake-call",
      direction: CallDirection.INBOUND,
      participant: demoClient.clientName,
      durationSeconds: 244,
      transcript: buildDemoIntakeTranscript(),
      summary: "Client intake captured",
      extractedData: toJsonValue(demoClient)
    }
  });
  if (!ac.demoMode) {
    await storeCaseFactsMemory(caseRecord.id, { clientName: demoClient.clientName, insuranceCarrier: demoClient.insuranceCarrier, policyNumber: demoClient.policyNumber, accidentDate: "2026-04-03" }, false);
    await indexTranscriptInMoss({ caseId: caseRecord.id, transcriptId: intakeTranscriptRecord.id, transcript: buildDemoIntakeTranscript(), metadata: { agentType: "INTAKE" } });
  }

  // 2. Emit case_created
  publishCaseEvent(caseRecord.id, {
    type: "case_created",
    payload: { clientName: demoClient.clientName }
  });

  // 3. Mark retainer sent
  await db.case.update({
    where: { id: caseRecord.id },
    data: { status: CaseStatus.RETAINER_SENT, retainerSentAt: new Date(), lastEventAt: new Date() }
  });

  await db.caseDocument.create({
    data: {
      caseId: caseRecord.id,
      type: DocumentType.RETAINER,
      name: "Retainer agreement: Davis Law Firm & Maria Rodriguez",
      status: DocumentStatus.SENT,
      requiresAttorneyApproval: false,
      sentAt: new Date(),
      contentPreview: "Standard retainer for personal injury representation. 33.3% contingency fee."
    }
  });

  publishCaseEvent(caseRecord.id, {
    type: "retainer_sent",
    payload: { caseStatus: CaseStatus.RETAINER_SENT }
  });

  // 4. Mark retainer signed
  const payment = await db.payment.create({
    data: {
      caseId: caseRecord.id,
      attorneyId: ac.attorneyId,
      type: PaymentType.RETAINER,
      amountCents: 50000,
      currency: "USD",
      status: PaymentStatus.MOCK_PAID,
      paymentLink: `${env.APP_BASE_URL}/demo/payments/retainer-${caseRecord.id}`,
      paymentProviderId: `retainer-${caseRecord.id}`,
      confirmedAt: new Date(),
      rawPayload: { source: "demo-full-flow", mock: true }
    }
  });

  await db.case.update({
    where: { id: caseRecord.id },
    data: { status: CaseStatus.RETAINER_SIGNED, retainerSignedAt: new Date(), paymentConfirmedAt: new Date(), lastEventAt: new Date() }
  });

  publishCaseEvent(caseRecord.id, {
    type: "retainer_signed",
    payload: { paymentId: payment.id, paymentProviderId: payment.paymentProviderId, status: "MOCK_PAID" }
  });

  // 5. Dispatch agents
  await db.case.update({
    where: { id: caseRecord.id },
    data: { dispatchStartedAt: new Date(), status: CaseStatus.AGENTS_DISPATCHED, lastEventAt: new Date() }
  });

  // Create agent tasks
  const insuranceTask = await db.agentTask.create({
    data: {
      caseId: caseRecord.id,
      type: AgentType.INSURANCE_CARRIER,
      title: "Open insurance claim",
      callId: `mock-call-${caseRecord.id}-insurance`
    }
  });

  const commsTask = await db.agentTask.create({
    data: {
      caseId: caseRecord.id,
      type: AgentType.CLIENT_COMMS,
      title: "Send client status update"
    }
  });

  const ucDavisParty = await db.caseParty.findFirst({
    where: { caseId: caseRecord.id, name: "UC Davis Medical Center" }
  });
  const mercyParty = await db.caseParty.findFirst({
    where: { caseId: caseRecord.id, name: "Mercy General Hospital" }
  });
  const ortegaParty = await db.caseParty.findFirst({
    where: { caseId: caseRecord.id, name: "Dr. James Ortega, MD" }
  });

  const ucDavisRecord = await db.medicalRecord.findFirst({
    where: { caseId: caseRecord.id, providerName: "UC Davis Medical Center" }
  });
  const mercyRecord = await db.medicalRecord.findFirst({
    where: { caseId: caseRecord.id, providerName: "Mercy General Hospital" }
  });
  const ortegaRecord = await db.medicalRecord.findFirst({
    where: { caseId: caseRecord.id, providerName: "Dr. James Ortega, MD" }
  });

  const recordsTask1 = await db.agentTask.create({
    data: {
      caseId: caseRecord.id,
      type: AgentType.MEDICAL_RECORDS,
      title: "Request records from UC Davis Medical Center",
      callId: `mock-call-${caseRecord.id}-ucdavis`,
      metadata: toJsonValue({
        providerPartyId: ucDavisParty?.id ?? null,
        providerName: "UC Davis Medical Center",
        medicalRecordId: ucDavisRecord?.id ?? null
      })
    }
  });

  const recordsTask2 = await db.agentTask.create({
    data: {
      caseId: caseRecord.id,
      type: AgentType.MEDICAL_RECORDS,
      title: "Request records from Mercy General Hospital",
      callId: `mock-call-${caseRecord.id}-mercy`,
      metadata: toJsonValue({
        providerPartyId: mercyParty?.id ?? null,
        providerName: "Mercy General Hospital",
        medicalRecordId: mercyRecord?.id ?? null
      })
    }
  });

  const recordsTask3 = await db.agentTask.create({
    data: {
      caseId: caseRecord.id,
      type: AgentType.MEDICAL_RECORDS,
      title: "Request records from Dr. James Ortega, MD",
      callId: `mock-call-${caseRecord.id}-ortega`,
      metadata: toJsonValue({
        providerPartyId: ortegaParty?.id ?? null,
        providerName: "Dr. James Ortega, MD",
        medicalRecordId: ortegaRecord?.id ?? null
      })
    }
  });

  publishCaseEvent(caseRecord.id, {
    type: "agents_dispatched",
    payload: { taskCount: 5, medicalProviders: 3 }
  });

  // 6. Insurance task RUNNING
  await db.agentTask.update({
    where: { id: insuranceTask.id },
    data: { status: AgentStatus.RUNNING, startedAt: new Date() }
  });

  publishCaseEvent(caseRecord.id, {
    type: "agent_started",
    payload: { agentType: AgentType.INSURANCE_CARRIER }
  });

  // 7. Records tasks RUNNING
  for (const task of [recordsTask1, recordsTask2, recordsTask3]) {
    await db.agentTask.update({
      where: { id: task.id },
      data: { status: AgentStatus.RUNNING, startedAt: new Date() }
    });
    publishCaseEvent(caseRecord.id, {
      type: "agent_started",
      payload: { agentType: AgentType.MEDICAL_RECORDS, providerName: task.title.replace("Request records from ", "") }
    });
  }

  // 8. Client comms COMPLETED
  await db.agentTask.update({
    where: { id: commsTask.id },
    data: { status: AgentStatus.RUNNING, startedAt: new Date() }
  });

  const commsBody = "ClaimRunner update: claim intake processed, records requests are in flight, and attorney review stays required before any packet leaves system.";
  await db.clientComm.createMany({
    data: [
      { caseId: caseRecord.id, channel: "SMS", direction: "OUTBOUND", body: commsBody, externalId: "mock-sms-comms", status: "SENT" },
      { caseId: caseRecord.id, channel: "EMAIL", direction: "OUTBOUND", subject: "ClaimRunner case update", body: commsBody, externalId: "mock-email-comms", status: "SENT" }
    ]
  });

  await db.agentTask.update({
    where: { id: commsTask.id },
    data: { status: AgentStatus.COMPLETED, completedAt: new Date(), extractedFacts: toJsonValue({ reason: "dispatch", sms: "SENT", email: "SENT" }) }
  });

  publishCaseEvent(caseRecord.id, {
    type: "comms_sent",
    payload: { reason: "dispatch", sms: "SENT", email: "SENT" }
  });

  // 9. Insurance COMPLETED
  const insuranceTranscript = buildDemoInsuranceTranscript();
  const insuranceTranscriptRecord = await db.callTranscript.create({
    data: {
      caseId: caseRecord.id,
      taskId: insuranceTask.id,
      callId: insuranceTask.callId,
      agentType: AgentType.INSURANCE_CARRIER,
      direction: CallDirection.OUTBOUND,
      participant: "State Farm claims",
      durationSeconds: 196,
      transcript: insuranceTranscript,
      summary: "Insurance carrier transcript captured",
      extractedData: toJsonValue(demoClaim)
    }
  });
  if (!ac.demoMode) {
    await storeCaseFactsMemory(caseRecord.id, { claimNumber: demoClaim.claimNumber, adjusterName: demoClaim.adjusterName, adjusterPhone: demoClaim.adjusterPhone, coverageConfirmed: demoClaim.coverageConfirmed }, false);
    await indexTranscriptInMoss({ caseId: caseRecord.id, transcriptId: insuranceTranscriptRecord.id, transcript: insuranceTranscript, metadata: { agentType: AgentType.INSURANCE_CARRIER, taskId: insuranceTask.id } });
  }

  await db.insuranceClaim.create({
    data: {
      caseId: caseRecord.id,
      carrier: demoClient.insuranceCarrier,
      policyNumber: demoClient.policyNumber,
      claimNumber: demoClaim.claimNumber,
      adjusterName: demoClaim.adjusterName,
      adjusterPhone: demoClaim.adjusterPhone,
      adjusterEmail: demoClaim.adjusterEmail,
      coverageConfirmed: demoClaim.coverageConfirmed,
      claimOpened: true,
      openedAt: new Date(),
      statusNote: demoClaim.notes
    }
  });

  await db.agentTask.update({
    where: { id: insuranceTask.id },
    data: {
      status: AgentStatus.COMPLETED,
      completedAt: new Date(),
      extractedFacts: toJsonValue(demoClaim)
    }
  });

  publishCaseEvent(caseRecord.id, {
    type: "agent_completed",
    payload: { agentType: AgentType.INSURANCE_CARRIER, claimNumber: demoClaim.claimNumber, adjusterName: demoClaim.adjusterName, coverageConfirmed: demoClaim.coverageConfirmed }
  });

  // Set case to RECORDS_PENDING after insurance completes
  await db.case.update({
    where: { id: caseRecord.id },
    data: { status: CaseStatus.RECORDS_PENDING, lastEventAt: new Date() }
  });

  // 10. UC Davis records ETA 7 days
  if (ucDavisRecord) {
    await db.medicalRecord.update({
      where: { id: ucDavisRecord.id },
      data: {
        requestStatus: "REQUEST_CONFIRMED",
        eta: "7 business days",
        hipaaSentAt: new Date(),
        lastContactedAt: new Date(),
        needsManualFollowup: false
      }
    });
  }

  const ucDavisTranscriptRecord = await db.callTranscript.create({
    data: {
      caseId: caseRecord.id,
      taskId: recordsTask1.id,
      callId: recordsTask1.callId,
      agentType: AgentType.MEDICAL_RECORDS,
      direction: CallDirection.OUTBOUND,
      participant: "UC Davis Medical Center",
      durationSeconds: 92,
      transcript: buildDemoUcDavisTranscript(),
      summary: "Records transcript captured for UC Davis Medical Center",
      extractedData: toJsonValue({ providerName: "UC Davis Medical Center", hipaaConfirmed: true, eta: "7 business days", recordsReady: false })
    }
  });
  if (!ac.demoMode) {
    await storeCaseFactsMemory(caseRecord.id, { providerName: "UC Davis Medical Center", eta: "7 business days", hipaaConfirmed: true }, false);
    await indexTranscriptInMoss({ caseId: caseRecord.id, transcriptId: ucDavisTranscriptRecord.id, transcript: buildDemoUcDavisTranscript(), metadata: { agentType: AgentType.MEDICAL_RECORDS, providerName: "UC Davis Medical Center" } });
  }

  await db.agentTask.update({
    where: { id: recordsTask1.id },
    data: {
      status: AgentStatus.COMPLETED,
      completedAt: new Date(),
      extractedFacts: toJsonValue({ providerName: "UC Davis Medical Center", eta: "7 business days", hipaaConfirmed: true })
    }
  });

  publishCaseEvent(caseRecord.id, {
    type: "records_update",
    payload: { providerName: "UC Davis Medical Center", requestStatus: "REQUEST_CONFIRMED", eta: "7 business days" }
  });

  // 11. Mercy General records ETA 10 days
  if (mercyRecord) {
    await db.medicalRecord.update({
      where: { id: mercyRecord.id },
      data: {
        requestStatus: "REQUEST_CONFIRMED",
        eta: "10 business days",
        hipaaSentAt: new Date(),
        lastContactedAt: new Date(),
        needsManualFollowup: false
      }
    });
  }

  const mercyTranscriptRecord = await db.callTranscript.create({
    data: {
      caseId: caseRecord.id,
      taskId: recordsTask2.id,
      callId: recordsTask2.callId,
      agentType: AgentType.MEDICAL_RECORDS,
      direction: CallDirection.OUTBOUND,
      participant: "Mercy General Hospital",
      durationSeconds: 85,
      transcript: buildDemoMercyTranscript(),
      summary: "Records transcript captured for Mercy General Hospital",
      extractedData: toJsonValue({ providerName: "Mercy General Hospital", hipaaConfirmed: true, eta: "10 business days", recordsReady: false })
    }
  });
  if (!ac.demoMode) {
    await storeCaseFactsMemory(caseRecord.id, { providerName: "Mercy General Hospital", eta: "10 business days", hipaaConfirmed: true }, false);
    await indexTranscriptInMoss({ caseId: caseRecord.id, transcriptId: mercyTranscriptRecord.id, transcript: buildDemoMercyTranscript(), metadata: { agentType: AgentType.MEDICAL_RECORDS, providerName: "Mercy General Hospital" } });
  }

  await db.agentTask.update({
    where: { id: recordsTask2.id },
    data: {
      status: AgentStatus.COMPLETED,
      completedAt: new Date(),
      extractedFacts: toJsonValue({ providerName: "Mercy General Hospital", eta: "10 business days", hipaaConfirmed: true })
    }
  });

  publishCaseEvent(caseRecord.id, {
    type: "records_update",
    payload: { providerName: "Mercy General Hospital", requestStatus: "REQUEST_CONFIRMED", eta: "10 business days" }
  });

  // 12. Dr. Ortega MANUAL_NEEDED
  if (ortegaRecord) {
    await db.medicalRecord.update({
      where: { id: ortegaRecord.id },
      data: {
        requestStatus: "MANUAL_FOLLOW_UP",
        eta: null,
        hipaaSentAt: new Date(),
        lastContactedAt: new Date(),
        needsManualFollowup: true,
        notes: "No answer after two attempts. Manual follow-up needed."
      }
    });
  }

  const ortegaTranscriptRecord = await db.callTranscript.create({
    data: {
      caseId: caseRecord.id,
      taskId: recordsTask3.id,
      callId: recordsTask3.callId,
      agentType: AgentType.MEDICAL_RECORDS,
      direction: CallDirection.OUTBOUND,
      participant: "Dr. James Ortega, MD",
      durationSeconds: 60,
      transcript: buildDemoOrtegaTranscript(),
      summary: "Records transcript captured for Dr. James Ortega, MD",
      extractedData: toJsonValue({ providerName: "Dr. James Ortega, MD", hipaaConfirmed: false, eta: null, recordsReady: false, callSuccessful: false })
    }
  });
  if (!ac.demoMode) {
    await storeCaseFactsMemory(caseRecord.id, { providerName: "Dr. James Ortega, MD", needsManualFollowup: true }, false);
    await indexTranscriptInMoss({ caseId: caseRecord.id, transcriptId: ortegaTranscriptRecord.id, transcript: buildDemoOrtegaTranscript(), metadata: { agentType: AgentType.MEDICAL_RECORDS, providerName: "Dr. James Ortega, MD" } });
  }

  await db.agentTask.update({
    where: { id: recordsTask3.id },
    data: {
      status: AgentStatus.MANUAL_NEEDED,
      completedAt: new Date(),
      requiresReview: true,
      lastError: "No answer after two attempts. Manual follow-up needed.",
      extractedFacts: toJsonValue({ providerName: "Dr. James Ortega, MD", needsManualFollowup: true })
    }
  });

  publishCaseEvent(caseRecord.id, {
    type: "records_update",
    payload: { providerName: "Dr. James Ortega, MD", requestStatus: "MANUAL_FOLLOW_UP", needsManualFollowup: true }
  });

  // 13. Case REVIEW_READY
  await db.case.update({
    where: { id: caseRecord.id },
    data: { status: CaseStatus.REVIEW_READY, lastEventAt: new Date() }
  });

  publishCaseEvent(caseRecord.id, {
    type: "review_ready",
    payload: { caseStatus: CaseStatus.REVIEW_READY }
  });

  // Return the complete case
  const result = await db.case.findUnique({
    where: { id: caseRecord.id },
    include: {
      attorney: true,
      parties: true,
      tasks: true,
      insuranceClaim: true,
      medicalRecords: true,
      transcripts: true,
      documents: true,
      payments: true,
      comms: true
    }
  });

  return result;
}

export function buildDemoBaseUrl() {
  return env.APP_BASE_URL;
}
