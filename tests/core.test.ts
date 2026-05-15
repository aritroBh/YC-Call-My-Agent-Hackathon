import test from "node:test";
import assert from "node:assert/strict";
import { buildDemoInsuranceTranscript, buildDemoIntakeTranscript } from "@/lib/demo-content";
import { extractInsuranceFacts, extractIntakeFacts } from "@/lib/extraction";
import {
  enforceSafeClientMessage,
  sanitizeCaseFactsForMemory,
  sanitizeTextForMemory
} from "@/lib/sanitize";
import { getCaseEventHistory, publishCaseEvent } from "@/lib/events";
import { verifySecret } from "@/lib/auth";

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
  const result = await extractInsuranceFacts(buildDemoInsuranceTranscript(), {
    claimNumber: null,
    adjusterName: null,
    adjusterPhone: null,
    adjusterEmail: null,
    coverageConfirmed: null,
    claimOpened: null,
    callSuccessful: null,
    notes: null
  });

  assert.equal(result.data.claimNumber, "CLM-48291");
  assert.equal(result.data.adjusterName, "Dana Roberts");
  assert.equal(result.data.coverageConfirmed, true);
});

test("intake extraction fallback finds demo client", async () => {
  const result = await extractIntakeFacts(buildDemoIntakeTranscript(), {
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
});

test("event bus stores and returns case history", () => {
  const event = publishCaseEvent("case-1", "claim_opened", {
    claimNumber: "CLM-48291"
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
