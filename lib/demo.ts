import { AgentStatus, AgentType, CaseStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { publishCaseEvent } from "@/lib/events";
import { env } from "@/lib/env";
import { getOrCreateDemoAttorney } from "@/lib/auth";
import {
  buildDemoInsuranceTranscript,
  demoClaim,
  demoClient,
  demoProviders
} from "@/lib/demo-content";

export async function resetDemoData() {
  const attorney = await getOrCreateDemoAttorney();
  await db.caseDocument.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        demoMode: true
      }
    }
  });
  await db.clientComm.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        demoMode: true
      }
    }
  });
  await db.payment.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        demoMode: true
      }
    }
  });
  await db.callTranscript.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        demoMode: true
      }
    }
  });
  await db.medicalRecord.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        demoMode: true
      }
    }
  });
  await db.insuranceClaim.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        demoMode: true
      }
    }
  });
  await db.agentTask.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        demoMode: true
      }
    }
  });
  await db.caseParty.deleteMany({
    where: {
      case: {
        tenantId: attorney.tenantId,
        demoMode: true
      }
    }
  });
  await db.case.deleteMany({
    where: {
      tenantId: attorney.tenantId,
      demoMode: true
    }
  });
}

export async function seedDemoCase() {
  const attorney = await getOrCreateDemoAttorney();

  const seededCase = await db.case.create({
    data: {
      tenantId: attorney.tenantId,
      attorneyId: attorney.id,
      demoMode: true,
      status: CaseStatus.REVIEW_READY,
      clientName: demoClient.clientName,
      phone: demoClient.phone,
      email: demoClient.email,
      accidentDate: new Date(`${demoClient.accidentDate}T00:00:00.000Z`),
      accidentLocation: demoClient.accidentLocation,
      injuryDescription: demoClient.injuryDescription,
      treatingProviders: [...demoClient.treatingProviders],
      insuranceCarrier: demoClient.insuranceCarrier,
      policyNumber: demoClient.policyNumber,
      opposingParty: demoClient.opposingParty,
      policeReportNumber: demoClient.policeReportNumber,
      retainerSignedAt: new Date(),
      paymentConfirmedAt: new Date(),
      documents: {
        create: {
          type: "DEMAND_PACKET",
          name: "Demand packet draft",
          status: "AWAITING_ATTORNEY_REVIEW",
          requiresAttorneyApproval: true,
          contentPreview: "No demand leaves ClaimRunner without attorney approval."
        }
      },
      insuranceClaim: {
        create: {
          carrier: demoClient.insuranceCarrier,
          policyNumber: demoClient.policyNumber,
          claimNumber: demoClaim.claimNumber,
          adjusterName: demoClaim.adjusterName,
          adjusterPhone: demoClaim.adjusterPhone,
          adjusterEmail: demoClaim.adjusterEmail,
          coverageConfirmed: demoClaim.coverageConfirmed,
          claimOpened: demoClaim.claimOpened,
          statusNote: demoClaim.notes
        }
      },
      medicalRecords: {
        createMany: {
          data: demoProviders.map((provider) => ({
            providerName: provider.providerName,
            eta: provider.eta,
            requestStatus: provider.requestStatus,
            needsManualFollowup: provider.needsManualFollowup,
            notes: provider.needsManualFollowup ? "Retry later or manual follow-up" : null
          }))
        }
      },
      tasks: {
        createMany: {
          data: [
            {
              type: AgentType.INSURANCE_CARRIER,
              title: "Open insurance claim",
              status: AgentStatus.COMPLETED,
              extractedFacts: {
                claimNumber: demoClaim.claimNumber,
                adjusterName: demoClaim.adjusterName
              }
            },
            {
              type: AgentType.MEDICAL_RECORDS,
              title: "Send HIPAA to providers",
              status: AgentStatus.COMPLETED,
              extractedFacts: { providers: demoProviders.length }
            },
            {
              type: AgentType.CLIENT_COMMS,
              title: "Send client status update",
              status: AgentStatus.COMPLETED,
              extractedFacts: { email: "sent", sms: "sent" }
            }
          ]
        }
      },
      transcripts: {
        create: {
          externalCallId: "demo-call-seed",
          direction: "OUTBOUND",
          participant: "State Farm claims",
          durationSeconds: 196,
          transcript: buildDemoInsuranceTranscript(),
          summary: "Claim opened and adjuster assigned",
          extractedData: demoClaim
        }
      },
      payments: {
        create: {
          attorneyId: attorney.id,
          amountCents: 50000,
          currency: "USD",
          status: "CONFIRMED",
          confirmedAt: new Date(),
          providerRef: "demo-payment-seed",
          rawPayload: { source: "demo-seed" }
        }
      },
      comms: {
        createMany: {
          data: [
            {
              channel: "SMS",
              direction: "OUTBOUND",
              body: "ClaimRunner update: claim opened, provider requests sent, attorney review still required before any packet leaves system.",
              status: "SENT"
            },
            {
              channel: "EMAIL",
              direction: "OUTBOUND",
              subject: "ClaimRunner case update",
              body: "ClaimRunner opened the claim, requested records, and queued attorney review.",
              status: "SENT"
            }
          ]
        }
      }
    }
  });

  publishCaseEvent(seededCase.id, "case_seeded", {
    clientName: seededCase.clientName,
    demoMode: true
  });

  return seededCase;
}

export function buildDemoBaseUrl() {
  return env.APP_BASE_URL;
}

export async function runDemoFullFlow() {
  await resetDemoData();
  const caseData = await seedDemoCase();
  return { case: caseData, caseId: caseData.id };
}
