import { env } from "@/lib/env";

async function run() {
  const baseUrl = env.APP_BASE_URL || "http://localhost:3000";

  console.log("Checking health...");
  const healthRes = await fetch(`${baseUrl}/api/health`);
  if (!healthRes.ok) throw new Error("Health check failed");
  const health = await healthRes.json();
  console.log("Health:", health);

  console.log("Resetting demo data...");
  const resetRes = await fetch(`${baseUrl}/api/demo/reset`, { method: "POST" });
  if (!resetRes.ok) throw new Error("Demo reset failed");

  console.log("Running full flow...");
  const runRes = await fetch(`${baseUrl}/api/demo/run-full-flow`, { method: "POST" });
  if (!runRes.ok) throw new Error("Full flow failed");
  const flowResult = await runRes.json();
  console.log("Flow result:", flowResult);

  const caseId = flowResult.caseId || flowResult.id || (flowResult.case && flowResult.case.id);

  console.log(`Fetching case details for case ${caseId}...`);
  const casesRes = await fetch(`${baseUrl}/api/cases/${caseId}`, {
     headers: {
        "ATTORNEY_SECRET_KEY": "demo-secret" // Just in case auth is strictly required via headers
     }
  });
  if (!casesRes.ok) {
     const casesRes2 = await fetch(`${baseUrl}/api/cases`);
     const data = await casesRes2.json();
     console.log("cases", data);
     throw new Error("Failed to fetch case detail");
  }
  const caseData = await casesRes.json();

  const caseObj = caseData.case || caseData;

  if (caseObj.status !== "REVIEW_READY") throw new Error(`Expected status REVIEW_READY, got ${caseObj.status}`);
  if (caseObj.insuranceClaim?.claimNumber !== "CLM-48291") throw new Error(`Expected claim CLM-48291`);
  if (caseObj.insuranceClaim?.adjusterName !== "Dana Roberts") throw new Error(`Expected adjuster Dana Roberts`);
  if (caseObj.tasks.length < 3) throw new Error(`Expected at least 3 tasks, got ${caseObj.tasks.length}`);
  if (caseObj.transcripts.length < 1) throw new Error(`Expected at least 1 transcript`);
  if (caseObj.comms.length < 1) throw new Error(`Expected at least 1 client comm`);

  console.log("✅ Demo flow verified successfully.");
}

run().catch((e) => {
  console.error("Demo verification failed:", e);
  process.exit(1);
});
