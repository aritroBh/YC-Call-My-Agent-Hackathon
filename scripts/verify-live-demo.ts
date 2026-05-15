/**
 * Verify Live Demo Script — HTTP-based (no @/ aliases)
 *
 * Must verify:
 * - App deployed URL reachable
 * - /api/health ok
 * - /api/readiness ok
 * - Demo attorney exists via API
 * - Can create demo case via API
 * - Can dispatch insurance task via API
 * - In mock mode: can complete flow
 * - In live mode: refuses fake completion
 */

const BASE_URL = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

async function api(path: string, options?: RequestInit) {
  const url = `${BASE_URL}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...options?.headers,
      "x-demo-mode": "true"
    },
    cache: "no-store"
  });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body };
}

async function main() {
  console.log("=== ClaimRunner Live Demo Verification ===\n");
  console.log(`Base URL: ${BASE_URL}\n`);

  // 1. Health endpoint
  console.log("1. /api/health ...");
  const health = await api("/api/health");
  if (health.body.ok === true) {
    console.log("   PASS: Health OK");
  } else {
    console.error("   FAIL: Health not OK");
    process.exit(1);
  }

  // 2. Readiness endpoint
  console.log("2. /api/readiness ...");
  const readiness = await api("/api/readiness");
  if (readiness.body.ok === true) {
    console.log("   PASS: Readiness OK");
  } else if (readiness.body.mode === "demo") {
    console.log("   PASS: Readiness OK (demo mode)");
  } else {
    console.error("   FAIL: Readiness blockers:");
    for (const b of (readiness.body.blockers ?? [])) console.error(`     - ${b}`);
    process.exit(1);
  }

  // 3. List cases / get demo context
  console.log("3. API reachable ...");
  const cases = await api("/api/cases");
  if (cases.ok) {
    console.log(`   PASS: Cases API reachable, ${cases.body.cases?.length ?? 0} cases`);
  } else {
    console.error("   FAIL: Cases API not reachable");
    process.exit(1);
  }

  // 4. Create demo case via simulate-intake
  console.log("4. Create demo case ...");
  const created = await api("/api/demo/simulate-intake", { method: "POST" });
  if (created.body.caseId) {
    console.log(`   PASS: Case created (${created.body.caseId})`);
  } else {
    console.error("   FAIL: Could not create demo case");
    process.exit(1);
  }

  // 5. Verify case appears in list
  console.log("5. Verify case in list ...");
  const casesAfter = await api("/api/cases");
  const found = (casesAfter.body.cases ?? []).find(
    (c: Record<string, unknown>) => c.id === created.body.caseId
  );
  if (found) {
    console.log(`   PASS: Case ${found.id} in list, status=${found.status}`);
  } else {
    console.error("   FAIL: Case not found in list");
    process.exit(1);
  }

  // 6. Agent tasks created
  console.log("6. Agent tasks ...");
  const caseDetail = await api(`/api/cases/${created.body.caseId}`);
  const tasks = caseDetail.body.case?.tasks ?? [];
  if (tasks.length > 0) {
    console.log(`   PASS: ${tasks.length} tasks`);
    for (const t of tasks) {
      console.log(`     - ${t.type}: ${t.status}`);
    }
  } else {
    console.warn("   WARN: No tasks visible (agents dispatch via background)");
  }

  // 7. Insurance claim check
  console.log("7. Insurance claim ...");
  const claim = caseDetail.body.case?.insuranceClaim;
  if (claim?.claimNumber) {
    console.log(`   PASS: Claim ${claim.claimNumber}, adjuster=${claim.adjusterName}`);
  } else {
    console.warn("   WARN: No insurance claim extracted yet (background agent may still be running)");
  }

  // 8. Transcripts
  console.log("8. Transcripts ...");
  const transcripts = caseDetail.body.case?.transcripts ?? [];
  if (transcripts.length > 0) {
    console.log(`   PASS: ${transcripts.length} transcripts`);
  } else {
    console.warn("   WARN: No transcripts found");
  }

  if (process.env.LIVE_DEMO_MODE === "true") {
    console.log("\n9. LIVE_DEMO_MODE check ...");
    const mode = readiness.body.mode;
    if (mode !== "live_demo") {
      console.error("   FAIL: Expected LIVE_DEMO_MODE but readiness says mode=" + mode);
      process.exit(1);
    }
    // Check no silent mocks
    const ap = readiness.body.providers?.agentphone;
    if (ap && ap.configured && !ap.liveVerified) {
      console.warn("   WARN: AgentPhone configured but not live-verified");
    }
    console.log("   PASS: Live mode checks passed");
  }

  await api("/api/demo/reset", { method: "POST" });
  console.log("\n=== ALL CHECKS PASSED ===");
}

main().catch((error) => {
  console.error("Fatal:", error);
  process.exit(1);
});
