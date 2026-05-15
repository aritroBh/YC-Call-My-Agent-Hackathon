import test from "node:test";
import assert from "node:assert/strict";
import { buildVoiceBridgeTaskMetadata, resolveVoiceBridgeTaskContext } from "@/lib/voice-bridge-context";

test("voice-bridge context resolves from stored task metadata first", () => {
  const metadata = buildVoiceBridgeTaskMetadata(null, {
    to: "+15551234567",
    callContext: {
      clientName: "Maria Rodriguez",
      firmName: "ClaimRunner Law Firm",
      attorneyName: "Avery Quinn",
      accidentDate: "April 3, 2026",
      insuranceCarrier: "State Farm",
      policyNumber: "POL-12345",
      opposingParty: "James Wilson",
    },
  });

  const resolved = resolveVoiceBridgeTaskContext({
    id: "task-1",
    caseId: "case-1",
    callId: null,
    type: "INSURANCE_CARRIER",
    title: "Call carrier",
    status: "RUNNING",
    retryCount: 0,
    requiresReview: false,
    startedAt: null,
    completedAt: null,
    lastError: null,
    extractedFacts: null,
    metadata: metadata as any,
    createdAt: new Date("2026-05-15T00:00:00.000Z"),
    updatedAt: new Date("2026-05-15T00:00:00.000Z"),
    case: {
      id: "case-1",
      tenantId: "tenant-1",
      attorneyId: "attorney-1",
      status: "RETAINER_SIGNED",
      demoMode: false,
      clientName: "Wrong Name",
      clientPhone: null,
      clientEmail: null,
      accidentDate: new Date("2026-04-03T00:00:00.000Z"),
      accidentLocation: null,
      injuryDescription: null,
      treatingProviders: null,
      insuranceCarrier: "Wrong Carrier",
      policyNumber: "Wrong Policy",
      opposingParty: "Wrong Opposing Party",
      policeReportNumber: null,
      factsSummary: null,
      notes: null,
      retainerSentAt: null,
      retainerSignedAt: null,
      paymentConfirmedAt: null,
      reviewApprovedAt: null,
      dispatchStartedAt: null,
      lastEventAt: new Date("2026-05-15T00:00:00.000Z"),
      createdAt: new Date("2026-05-15T00:00:00.000Z"),
      updatedAt: new Date("2026-05-15T00:00:00.000Z"),
      attorney: { name: "Wrong Attorney" },
    },
  });

  assert.equal(resolved.source, "metadata");
  assert.equal(resolved.to, "+15551234567");
  assert.equal(resolved.callContext.clientName, "Maria Rodriguez");
  assert.equal(resolved.callContext.policyNumber, "POL-12345");
  assert.equal(resolved.callContext.attorneyName, "Avery Quinn");
});

test("voice-bridge context falls back to case data when metadata missing", () => {
  const resolved = resolveVoiceBridgeTaskContext({
    id: "task-2",
    caseId: "case-2",
    callId: null,
    type: "INSURANCE_CARRIER",
    title: "Call carrier",
    status: "RUNNING",
    retryCount: 0,
    requiresReview: false,
    startedAt: null,
    completedAt: null,
    lastError: null,
    extractedFacts: null,
    metadata: null,
    createdAt: new Date("2026-05-15T00:00:00.000Z"),
    updatedAt: new Date("2026-05-15T00:00:00.000Z"),
    case: {
      id: "case-2",
      tenantId: "tenant-1",
      attorneyId: "attorney-1",
      status: "RETAINER_SIGNED",
      demoMode: false,
      clientName: "Maria Rodriguez",
      clientPhone: null,
      clientEmail: null,
      accidentDate: new Date("2026-04-03T00:00:00.000Z"),
      accidentLocation: null,
      injuryDescription: null,
      treatingProviders: null,
      insuranceCarrier: "State Farm",
      policyNumber: "POL-12345",
      opposingParty: "James Wilson",
      policeReportNumber: null,
      factsSummary: null,
      notes: null,
      retainerSentAt: null,
      retainerSignedAt: null,
      paymentConfirmedAt: null,
      reviewApprovedAt: null,
      dispatchStartedAt: null,
      lastEventAt: new Date("2026-05-15T00:00:00.000Z"),
      createdAt: new Date("2026-05-15T00:00:00.000Z"),
      updatedAt: new Date("2026-05-15T00:00:00.000Z"),
      attorney: { name: "Avery Quinn" },
    },
  });

  assert.equal(resolved.source, "case");
  assert.equal(resolved.to, null);
  assert.equal(resolved.callContext.clientName, "Maria Rodriguez");
  assert.equal(resolved.callContext.policyNumber, "POL-12345");
  assert.equal(resolved.callContext.attorneyName, "Avery Quinn");
});
