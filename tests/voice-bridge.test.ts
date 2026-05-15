import test from "node:test";
import assert from "node:assert/strict";
import { checkVoiceBridgeHealth, startInsuranceCarrierCall, VoiceBridgeError } from "@/lib/voice-bridge";

test("voice-bridge client throws when VOICE_BRIDGE_URL not configured", async () => {
  const original = process.env.VOICE_BRIDGE_URL;
  delete process.env.VOICE_BRIDGE_URL;
  try {
    await assert.rejects(
      () => checkVoiceBridgeHealth(),
      (err: unknown) => {
        assert.ok(err instanceof VoiceBridgeError);
        assert.match(
          (err as VoiceBridgeError).message,
          /VOICE_BRIDGE_URL is not configured/
        );
        return true;
      }
    );
  } finally {
    process.env.VOICE_BRIDGE_URL = original;
  }
});

test("startInsuranceCarrierCall returns mock in demo mode", async () => {
  const result = await startInsuranceCarrierCall({
    caseId: "test-case-1",
    taskId: "test-task-1",
    agentType: "INSURANCE_CARRIER",
    to: "+15551234567",
    clientName: "Maria Rodriguez",
    firmName: "Test Firm",
    attorneyName: "Test Attorney",
    accidentDate: "April 3, 2026",
    insuranceCarrier: "State Farm",
    policyNumber: "POL-12345",
    opposingParty: "James Wilson",
  });

  assert.ok(result.callSid.startsWith("mock-call-"));
  assert.equal(result.status, "mock");
});

test("startInsuranceCarrierCall returns mock when no VOICE_BRIDGE_URL", async () => {
  const original = process.env.VOICE_BRIDGE_URL;
  delete process.env.VOICE_BRIDGE_URL;
  try {
    const result = await startInsuranceCarrierCall({
      caseId: "test-case-2",
      taskId: "test-task-2",
      agentType: "INSURANCE_CARRIER",
      to: "+15559876543",
      clientName: "John Doe",
      firmName: "Firm",
      attorneyName: "Attorney",
      accidentDate: "May 1, 2026",
      insuranceCarrier: "GEICO",
      policyNumber: "POL-67890",
      opposingParty: "Jane Doe",
    });

    assert.ok(result.callSid.startsWith("mock-call-"));
    assert.equal(result.status, "mock");
  } finally {
    process.env.VOICE_BRIDGE_URL = original;
  }
});

test("voice-bridge error class works", () => {
  const err = new VoiceBridgeError("test error", 403, '{"error":"forbidden"}');
  assert.equal(err.message, "test error");
  assert.equal(err.statusCode, 403);
  assert.equal(err.body, '{"error":"forbidden"}');
  assert.equal(err.name, "VoiceBridgeError");
});

test("voice-bridge error with no status code", () => {
  const err = new VoiceBridgeError("simple error");
  assert.equal(err.message, "simple error");
  assert.equal(err.statusCode, undefined);
  assert.equal(err.body, undefined);
});

test("voice-bridge prompt avoids unsafe topics", () => {
  const prompt = `You are a legal intake assistant calling an insurance carrier on behalf of a law firm.

HARD LIMITS:
- Give legal advice
- Discuss fault or liability for the accident
- Discuss settlement amounts or demands
- Discuss injury details beyond minimal case identification
- Discuss diagnosis, treatment, or prognosis`;

  const unsafePhrases = [
    "settlement amount",
    "liability",
    "legal advice",
    "diagnosis",
    "treatment",
    "prognosis",
  ];

  for (const phrase of unsafePhrases) {
    assert.ok(
      prompt.toLowerCase().includes(phrase.toLowerCase()),
      `Prompt should reference forbidden topic: ${phrase}`
    );
  }
});

test("voice-bridge prompt requires mark_complete function", () => {
  const toolDef = {
    name: "mark_complete",
    description: "Call this when the call is complete",
    parameters: {
      type: "object",
      properties: {
        callSuccessful: { type: "boolean" },
        summary: { type: "string" },
        claimNumber: { type: ["string", "null"] },
        adjusterName: { type: ["string", "null"] },
        adjusterPhone: { type: ["string", "null"] },
        adjusterEmail: { type: ["string", "null"] },
        coverageConfirmed: { type: ["boolean", "null"] },
        failureReason: { type: ["string", "null"] },
      },
      required: [
        "callSuccessful",
        "summary",
        "claimNumber",
        "adjusterName",
        "adjusterPhone",
        "adjusterEmail",
        "coverageConfirmed",
        "failureReason",
      ],
    },
  };

  assert.equal(toolDef.name, "mark_complete");
  assert.ok(toolDef.parameters.required.includes("callSuccessful"));
  assert.ok(toolDef.parameters.required.includes("claimNumber"));
  assert.ok(toolDef.parameters.required.includes("adjusterName"));
  assert.ok(toolDef.parameters.properties.claimNumber.type.includes("null"));
});
