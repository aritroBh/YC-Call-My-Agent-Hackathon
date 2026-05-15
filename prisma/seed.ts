import { loadEnvConfig } from "@next/env";
import { PrismaClient, AgentStatus, AgentType, CaseStatus } from "@prisma/client";

loadEnvConfig(process.cwd());

const prisma = new PrismaClient();

async function main() {
  const attorney = await prisma.attorney.upsert({
    where: { email: "demo@claimrunner.ai" },
    update: {
      name: "Avery Quinn",
      tenantId: "demo-tenant",
      demoMode: true
    },
    create: {
      name: "Avery Quinn",
      email: "demo@claimrunner.ai",
      tenantId: "demo-tenant",
      demoMode: true
    }
  });

  const demoCase = await prisma.case.upsert({
    where: { id: "demo-case-maria-rodriguez" },
    update: {
      status: CaseStatus.REVIEW_READY,
      demoMode: true,
      clientName: "Maria Rodriguez",
      phone: "(916) 555-0142",
      email: "m.rodriguez@email.com",
      accidentDate: new Date("2026-04-03T00:00:00.000Z"),
      accidentLocation: "Sacramento, CA",
      injuryDescription: "Whiplash and lower back pain after rear-end collision on Highway 50",
      insuranceCarrier: "State Farm",
      policyNumber: "CAL-8847291",
      policeReportNumber: "SPD-2026-0418",
      retainerSignedAt: new Date("2026-04-03T19:15:00.000Z"),
      paymentConfirmedAt: new Date("2026-04-03T19:16:00.000Z"),
      lastEventAt: new Date()
    },
    create: {
      id: "demo-case-maria-rodriguez",
      tenantId: attorney.tenantId,
      attorneyId: attorney.id,
      status: CaseStatus.REVIEW_READY,
      demoMode: true,
      clientName: "Maria Rodriguez",
      phone: "(916) 555-0142",
      email: "m.rodriguez@email.com",
      accidentDate: new Date("2026-04-03T00:00:00.000Z"),
      accidentLocation: "Sacramento, CA",
      injuryDescription: "Whiplash and lower back pain after rear-end collision on Highway 50",
      insuranceCarrier: "State Farm",
      policyNumber: "CAL-8847291",
      opposingParty: "Jordan Keller",
      policeReportNumber: "SPD-2026-0418",
      treatingProviders: [
        "UC Davis Medical Center",
        "Mercy General Hospital",
        "Dr. James Ortega, MD"
      ],
      factsSummary: {
        accidentDate: "April 3, 2026",
        accidentLocation: "Sacramento, CA",
        coverageConfirmed: true
      },
      retainerSignedAt: new Date("2026-04-03T19:15:00.000Z"),
      paymentConfirmedAt: new Date("2026-04-03T19:16:00.000Z")
    }
  });

  await prisma.insuranceClaim.upsert({
    where: { caseId: demoCase.id },
    update: {
      carrier: "State Farm",
      policyNumber: "CAL-8847291",
      claimNumber: "CLM-48291",
      adjusterName: "Dana Roberts",
      adjusterPhone: "(916) 555-0847",
      adjusterEmail: "dana.roberts@statefarm.example",
      coverageConfirmed: true,
      claimOpened: true,
      statusNote: "Demo seeded claim ready for review"
    },
    create: {
      caseId: demoCase.id,
      carrier: "State Farm",
      policyNumber: "CAL-8847291",
      claimNumber: "CLM-48291",
      adjusterName: "Dana Roberts",
      adjusterPhone: "(916) 555-0847",
      adjusterEmail: "dana.roberts@statefarm.example",
      coverageConfirmed: true,
      claimOpened: true,
      statusNote: "Demo seeded claim ready for review"
    }
  });

  await prisma.medicalRecord.deleteMany({ where: { caseId: demoCase.id } });
  await prisma.medicalRecord.createMany({
    data: [
      {
        caseId: demoCase.id,
        providerName: "UC Davis Medical Center",
        requestStatus: "REQUEST_SENT",
        eta: "7 business days"
      },
      {
        caseId: demoCase.id,
        providerName: "Mercy General Hospital",
        requestStatus: "REQUEST_SENT",
        eta: "10 business days"
      },
      {
        caseId: demoCase.id,
        providerName: "Dr. James Ortega, MD",
        requestStatus: "MANUAL_FOLLOW_UP",
        notes: "Retry later or manual follow-up"
      }
    ]
  });

  await prisma.agentTask.deleteMany({ where: { caseId: demoCase.id } });
  await prisma.agentTask.createMany({
    data: [
      {
        caseId: demoCase.id,
        type: AgentType.INSURANCE_CARRIER,
        title: "Open insurance claim",
        status: AgentStatus.COMPLETED,
        startedAt: new Date("2026-04-03T19:18:00.000Z"),
        completedAt: new Date("2026-04-03T19:22:00.000Z"),
        extractedFacts: {
          claimNumber: "CLM-48291",
          adjusterName: "Dana Roberts",
          coverageConfirmed: true
        }
      },
      {
        caseId: demoCase.id,
        type: AgentType.MEDICAL_RECORDS,
        title: "Send HIPAA to providers",
        status: AgentStatus.COMPLETED,
        startedAt: new Date("2026-04-03T19:19:00.000Z"),
        completedAt: new Date("2026-04-03T19:28:00.000Z"),
        extractedFacts: {
          providers: 3,
          completed: 2,
          manualNeeded: 1
        }
      },
      {
        caseId: demoCase.id,
        type: AgentType.CLIENT_COMMS,
        title: "Send client status update",
        status: AgentStatus.COMPLETED,
        startedAt: new Date("2026-04-03T19:29:00.000Z"),
        completedAt: new Date("2026-04-03T19:30:00.000Z"),
        extractedFacts: {
          email: "sent",
          sms: "sent"
        }
      }
    ]
  });

  await prisma.callTranscript.deleteMany({ where: { caseId: demoCase.id } });
  await prisma.callTranscript.create({
    data: {
      caseId: demoCase.id,
      externalCallId: "seeded-call-001",
      direction: "OUTBOUND",
      participant: "State Farm claims",
      durationSeconds: 196,
      transcript:
        "Agent opened claim with State Farm. Dana Roberts confirmed coverage, assigned claim number CLM-48291, and provided direct line (916) 555-0847.",
      summary: "Claim opened and adjuster assigned",
      extractedData: {
        claimNumber: "CLM-48291",
        adjusterName: "Dana Roberts",
        adjusterPhone: "(916) 555-0847",
        coverageConfirmed: true
      }
    }
  });

  await prisma.payment.deleteMany({ where: { caseId: demoCase.id } });
  await prisma.payment.create({
    data: {
      caseId: demoCase.id,
      attorneyId: attorney.id,
      amountCents: 50000,
      currency: "USD",
      status: "CONFIRMED",
      confirmedAt: new Date("2026-04-03T19:16:00.000Z"),
      providerRef: "demo-payment-001",
      rawPayload: { source: "seed" }
    }
  });

  await prisma.clientComm.deleteMany({ where: { caseId: demoCase.id } });
  await prisma.clientComm.createMany({
    data: [
      {
        caseId: demoCase.id,
        channel: "SMS",
        direction: "OUTBOUND",
        body: "ClaimRunner update: your State Farm claim is open and records requests are in flight.",
        status: "SENT"
      },
      {
        caseId: demoCase.id,
        channel: "EMAIL",
        direction: "OUTBOUND",
        subject: "Your claim is in motion",
        body: "ClaimRunner opened the insurance claim and sent provider record requests.",
        status: "SENT"
      }
    ]
  });

  await prisma.caseDocument.upsert({
    where: { id: "demo-demand-doc" },
    update: {
      caseId: demoCase.id,
      type: "DEMAND_PACKET",
      name: "Demand packet draft",
      status: "AWAITING_ATTORNEY_REVIEW",
      requiresAttorneyApproval: true,
      contentPreview: "No demand leaves ClaimRunner without attorney approval."
    },
    create: {
      id: "demo-demand-doc",
      caseId: demoCase.id,
      type: "DEMAND_PACKET",
      name: "Demand packet draft",
      status: "AWAITING_ATTORNEY_REVIEW",
      requiresAttorneyApproval: true,
      contentPreview: "No demand leaves ClaimRunner without attorney approval."
    }
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
