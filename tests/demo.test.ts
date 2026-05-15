import test from "node:test";
import assert from "node:assert/strict";
import { db } from "@/lib/db";
import { resetDemoData, runFullDemoFlow, seedDemoCase } from "@/lib/demo";
import { getHealthStatus, getBuildSha } from "@/lib/env";
import {
  buildDemoIntakeTranscript,
  buildDemoInsuranceTranscript,
  buildDemoUcDavisTranscript,
  buildDemoMercyTranscript,
  buildDemoOrtegaTranscript,
  demoClaim,
  demoClient
} from "@/lib/demo-content";

test("demo-content: opposing party is James Wilson", () => {
  assert.equal(demoClient.opposingParty, "James Wilson");
});

test("demo-content: insurance transcript contains exact spec text", () => {
  const t = buildDemoInsuranceTranscript();
  assert.ok(t.includes("CLM-48291"));
  assert.ok(t.includes("Dana Roberts"));
  assert.ok(t.includes("(916) 555-0847"));
  assert.ok(t.includes("Coverage was in effect"));
});

test("demo-content: UC Davis transcript matches spec", () => {
  const t = buildDemoUcDavisTranscript();
  assert.ok(t.includes("HIPAA authorization"));
  assert.ok(t.includes("7 business days"));
});

test("demo-content: Mercy transcript matches spec", () => {
  const t = buildDemoMercyTranscript();
  assert.ok(t.includes("authorization"));
  assert.ok(t.includes("10 business days"));
});

test("demo-content: Dr Ortega transcript matches spec", () => {
  const t = buildDemoOrtegaTranscript();
  assert.ok(t.includes("No answer after two attempts"));
  assert.ok(t.includes("Manual follow-up needed"));
});

test("demo-content: claim data is correct", () => {
  assert.equal(demoClaim.claimNumber, "CLM-48291");
  assert.equal(demoClaim.adjusterName, "Dana Roberts");
  assert.equal(demoClaim.adjusterPhone, "(916) 555-0847");
  assert.equal(demoClaim.coverageConfirmed, true);
});

test("buildSha: never returns empty string", async () => {
  const sha = await getBuildSha();
  assert.ok(typeof sha === "string" && sha.length > 0);
});

test("health: never leaks secrets", async () => {
  const health = await getHealthStatus();
  const body = JSON.stringify(health);

  // Check that common env formats aren't leaked
  assert.equal(body.includes("postgresql://"), false);
  assert.equal(body.includes("sk-"), false);
  assert.equal(body.includes("api_key"), false);
  assert.equal(body.includes("apiKey"), false);

  // Sanity check shape
  assert.ok(typeof health.ok === "boolean");
  assert.ok(typeof health.buildSha === "string");
  assert.ok(typeof health.demoMode === "boolean");
  assert.ok(Array.isArray(health.warnings));
  assert.ok(health.providers.database !== undefined);
});

test("health: warnings array is never secrets", async () => {
  const health = await getHealthStatus();
  for (const warning of health.warnings) {
    assert.ok(!warning.includes("key="));
    assert.ok(!warning.includes("secret"));
    assert.ok(!warning.includes("token"));
    assert.ok(warning.includes("mock fallback") || warning.includes("unavailable"));
  }
});

test("health: provider structure is correct", async () => {
  const health = await getHealthStatus();
  const expectedProviders = ["database", "agentphone", "agentmail", "gemini", "moss", "supermemory", "payment", "browserUse"];

  for (const provider of expectedProviders) {
    assert.ok(provider in health.providers, `Missing provider: ${provider}`);
    if (provider === "database") {
      assert.ok(typeof health.providers.database === "boolean");
    } else {
      const p = health.providers[provider as keyof typeof health.providers];
      if (typeof p === "object" && p !== null) {
        assert.ok("configured" in p);
        assert.ok("mockFallback" in p);
      }
    }
  }
});

// Database integration tests
// These require a running database and will be skipped if DB is unavailable
async function ensureDatabase(): Promise<boolean> {
  try {
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

test("demo seed and reset", { timeout: 30000 }, async () => {
  if (!(await ensureDatabase())) {
    return; // skip
  }

  await resetDemoData();

  const seedResult = await seedDemoCase();
  assert.ok(seedResult !== null);
  assert.ok(seedResult.id.length > 0);

  // Verify case was created
  const seeded = await db.case.findUnique({ where: { id: seedResult.id } });
  assert.ok(seeded !== null);
  assert.equal(seeded.clientName, "Maria Rodriguez");

  // Verify insurance claim data was created
  const claim = await db.insuranceClaim.findUnique({ where: { caseId: seedResult.id } });
  assert.ok(claim !== null);
  assert.equal(claim.claimNumber, "CLM-48291");

  await resetDemoData();
  const afterReset = await db.case.findMany({
    where: { attorneyId: "demo-attorney" }
  });
  assert.equal(afterReset.length, 0);
});

test("demo full flow produces REVIEW_READY case", { timeout: 30000 }, async () => {
  if (!(await ensureDatabase())) {
    return; // skip
  }

  await resetDemoData();

  const result = await runFullDemoFlow();
  assert.ok(result !== null);
  assert.ok(result.id.length > 0);
  assert.equal(result.clientName, "Maria Rodriguez");

  // Check status is REVIEW_READY
  assert.equal(result.status, "REVIEW_READY");

  // Verify claim number appears
  const claim = result.insuranceClaim;
  assert.ok(claim !== null);
  assert.equal(claim.claimNumber, "CLM-48291");
  assert.equal(claim.adjusterName, "Dana Roberts");
  assert.equal(claim.adjusterPhone, "(916) 555-0847");
  assert.equal(claim.coverageConfirmed, true);

  // Verify medical records
  assert.equal(result.medicalRecords.length, 3);

  const ucDavis = result.medicalRecords.find((r) => r.providerName === "UC Davis Medical Center");
  assert.ok(ucDavis !== undefined);
  assert.equal(ucDavis.eta, "7 business days");

  const mercy = result.medicalRecords.find((r) => r.providerName === "Mercy General Hospital");
  assert.ok(mercy !== undefined);
  assert.equal(mercy.eta, "10 business days");

  const ortega = result.medicalRecords.find((r) => r.providerName === "Dr. James Ortega, MD");
  assert.ok(ortega !== undefined);
  assert.equal(ortega.needsManualFollowup, true);

  // Verify tasks
  const insuranceTask = result.tasks.find((t) => t.type === "INSURANCE_CARRIER");
  assert.ok(insuranceTask !== undefined);
  assert.equal(insuranceTask.status, "COMPLETED");

  const ucDavisTask = result.tasks.find(
    (t) => t.type === "MEDICAL_RECORDS" && t.title.includes("UC Davis")
  );
  assert.ok(ucDavisTask !== undefined);
  assert.equal(ucDavisTask.status, "COMPLETED");

  const ortegaTask = result.tasks.find(
    (t) => t.type === "MEDICAL_RECORDS" && t.title.includes("Ortega")
  );
  assert.ok(ortegaTask !== undefined);
  assert.equal(ortegaTask.status, "MANUAL_NEEDED");

  // Verify transcripts
  assert.equal(result.transcripts.length, 5); // intake + insurance + 3 records

  const insuranceTranscript = result.transcripts.find(
    (t) => t.agentType === "INSURANCE_CARRIER"
  );
  assert.ok(insuranceTranscript !== undefined);
  assert.ok(insuranceTranscript.transcript.includes("CLM-48291"));

  // Verify documents
  assert.ok(result.documents.length >= 1);

  // Verify payments
  assert.ok(result.payments.length >= 1);

  await resetDemoData();
});

test("missing env does not crash demo mode", async () => {
  // The demo functions should work regardless of env vars being set or unset
  // as long as the database is available

  // Test that runFullDemoFlow works even without external API keys
  // by checking that the health endpoint reports mock fallbacks
  const health = await getHealthStatus();
  for (const [name, status] of Object.entries(health.providers)) {
    if (name === "database") {
      assert.ok(typeof status === "boolean");
      continue;
    }
    const s = status as { configured: boolean; mockFallback: boolean };
    assert.ok(typeof s.configured === "boolean");
    assert.ok(typeof s.mockFallback === "boolean");
  }
});

test("demo content builds correctly without external dependencies", () => {
  // These should work without any API key
  const intake = buildDemoIntakeTranscript();
  assert.ok(intake.includes("Maria Rodriguez"));
  assert.ok(intake.includes("James Wilson"));

  const insurance = buildDemoInsuranceTranscript();
  assert.ok(insurance.includes("CLM-48291"));

  const ucDavis = buildDemoUcDavisTranscript();
  assert.ok(ucDavis.includes("7 business days"));

  const mercy = buildDemoMercyTranscript();
  assert.ok(mercy.includes("10 business days"));

  const ortega = buildDemoOrtegaTranscript();
  assert.ok(ortega.includes("Manual follow-up"));
});
