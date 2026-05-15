import test from "node:test";
import assert from "node:assert/strict";
import { buildDemoInsuranceTranscript, buildDemoIntakeTranscript } from "@/lib/demo-content";
import { extractEtaDays, extractInsurance, extractIntake, extractRecords } from "@/lib/extraction";
import { extractAgentMailMessageText } from "@/lib/agentmail";
import {
  enforceSafeClientMessage,
  sanitizeCaseFactsForMemory,
  sanitizeTextForMemory
} from "@/lib/sanitize";
import { getCaseEventHistory, publishCaseEvent } from "@/lib/events";
import { verifySecret } from "@/lib/auth";
import {
  buildProviderContactEmail,
  normalizeCallWebhookBody,
  normalizeIntakeWebhookBody,
  normalizePaymentWebhookBody
} from "@/lib/normalizers";
import { highlightSnippet } from "@/lib/moss";
import { buildCaseFactsMemoryContent } from "@/lib/supermemory";

test("sanitize memory redacts direct identifiers", () => {
  const sanitized = sanitizeTextForMemory(
    "Email m.rodriguez@email.com call (916) 555-0142 claim CLM-48291 policy CAL-8847291"
  );

  assert.equal(sanitized.includes("m.rodriguez@email.com"), false);
  assert.equal(sanitized.includes("(916) 555-0142"), false);
  assert.equal(sanitized.includes("CLM-48291"), false);
});

test("sanitize case facts keeps shape and redacts values", () => {
  const payload = sanitizeCaseFactsForMemory({
    email: "m.rodriguez@email.com",
    providers: ["UC Davis Medical Center", "(916) 555-0847"],
    claimNumber: "CLM-48291"
  });

  assert.equal(payload.email, "[redacted-email]");
  assert.deepEqual(payload.providers, ["UC Davis Medical Center", "[redacted-phone]"]);
  assert.equal(payload.claimNumber, "[redacted-claim]");
});

test("client comm guard strips forbidden legal language", () => {
  const message = enforceSafeClientMessage(
    "We think liability is clear and settlement value is strong."
  );

  assert.equal(message.includes("liability"), false);
  assert.equal(message.includes("settlement"), false);
});

test("insurance extraction fallback finds claim facts", async () => {
  const result = await extractInsurance(buildDemoInsuranceTranscript(), {
    claimNumber: null,
    adjusterName: null,
    adjusterPhone: null,
    adjusterEmail: null,
    coverageConfirmed: null,
    claimOpened: null,
    callSuccessful: null,
    failureReason: null,
    confidence: null,
    needsReview: null,
    notes: null
  });

  assert.equal(result.data.claimNumber, "CLM-48291");
  assert.equal(result.data.adjusterName, "Dana Roberts");
  assert.equal(result.data.coverageConfirmed, true);
});

test("intake extraction fallback finds demo client", async () => {
  const result = await extractIntake(buildDemoIntakeTranscript(), {
    clientName: "Maria Rodriguez",
    phone: "(916) 555-0142",
    email: "m.rodriguez@email.com",
    accidentDate: "2026-04-03",
    accidentLocation: "Sacramento, CA",
    injuryDescription: "Rear-end collision on Highway 50 with whiplash and lower back pain",
    treatingProviders: [
      "UC Davis Medical Center",
      "Mercy General Hospital",
      "Dr. James Ortega, MD"
    ],
    insuranceCarrier: "State Farm",
    policyNumber: "CAL-8847291",
    opposingParty: "Jordan Keller",
    policeReportNumber: "SPD-2026-0418"
  });

  assert.equal(result.data.clientName, "Maria Rodriguez");
  assert.equal(result.data.insuranceCarrier, "State Farm");
  assert.equal(result.data.accidentLocation, "Sacramento, California");
});

test("records extraction fallback finds eta", async () => {
  const result = await extractRecords(
    "UC Davis Medical Center confirmed HIPAA receipt and gave 7 to 10 business day ETA.",
    "UC Davis Medical Center"
  );

  assert.equal(result.data.providerName, "UC Davis Medical Center");
  assert.equal(result.data.hipaaConfirmed, true);
  assert.equal(result.data.eta, "7 to 10 business days");
});

test("extractEtaDays normalizes business-day strings", () => {
  assert.equal(extractEtaDays("7 to 10 business days"), 7);
  assert.equal(extractEtaDays("10 business days"), 10);
  assert.equal(extractEtaDays("next week"), 7);
  assert.equal(extractEtaDays(null), null);
});

test("event bus stores and returns case history", () => {
  const event = publishCaseEvent("case-1", {
    type: "claim_opened",
    payload: {
      claimNumber: "CLM-48291"
    }
  });
  const history = getCaseEventHistory("case-1");

  assert.equal(history.at(-1)?.id, event.id);
  assert.equal(history.at(-1)?.payload?.claimNumber, "CLM-48291");
});

test("verifySecret accepts matching webhook secret", () => {
  const request = new Request("http://localhost/test", {
    headers: {
      "x-webhook-secret": "demo-secret"
    }
  });

  assert.equal(verifySecret(request, "demo-secret"), true);
  assert.equal(verifySecret(request, "wrong-secret"), false);
});

test("normalizers accept payload aliases", () => {
  const intake = normalizeIntakeWebhookBody({
    call_id: "call-1",
    transcript_text: "hello",
    duration_seconds: "61",
    from_number: "(916) 555-0101"
  });
  const payment = normalizePaymentWebhookBody({
    sponge_id: "pay-1",
    amount_cents: "50000",
    status: "paid"
  });
  const call = normalizeCallWebhookBody({
    external_call_id: "call-2",
    transcript_text: "carrier answered",
    duration_seconds: 99,
    metadata: { taskId: "task-1", caseId: "case-1" }
  });

  assert.equal(intake.callId, "call-1");
  assert.equal(intake.durationSeconds, 61);
  assert.equal(payment.paymentProviderId, "pay-1");
  assert.equal(call.callId, "call-2");
  assert.equal(call.taskId, "task-1");
});

test("highlightSnippet wraps query in mark tag", () => {
  const highlighted = highlightSnippet("Claim number CLM-48291 is open.", "CLM-48291");
  assert.equal(highlighted.includes("<mark>CLM-48291</mark>"), true);
});

test("provider contact email normalization is deterministic", () => {
  assert.equal(
    buildProviderContactEmail("Dr. James Ortega, MD"),
    "dr.james.ortega.md@records.example"
  );
});

test("extractAgentMailMessageText prefers extracted text", () => {
  const text = extractAgentMailMessageText({
    extracted_text: "ETA is 7 business days.",
    text: "fallback"
  });

  assert.equal(text, "ETA is 7 business days.");
});

test("buildCaseFactsMemoryContent keeps case id and strips direct identifiers", () => {
  const payload = buildCaseFactsMemoryContent("case-123", {
    providerName: "UC Davis Medical Center",
    phone: "(916) 555-0142",
    email: "records@hospital.example",
    eta: "7 business days"
  });

  assert.equal(payload.content.includes("caseId: case-123"), true);
  assert.equal(payload.content.includes("(916) 555-0142"), false);
  assert.equal(payload.content.includes("records@hospital.example"), false);
  assert.equal(payload.content.includes("eta: 7 business days"), true);
});
