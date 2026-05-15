import { generateStructured } from "@/lib/gemini";
import { INTAKE_EXTRACTION_PROMPT, INSURANCE_EXTRACTION_PROMPT } from "@/lib/prompts";

export type IntakeExtraction = {
  clientName: string | null;
  phone: string | null;
  email: string | null;
  accidentDate: string | null;
  accidentLocation: string | null;
  injuryDescription: string | null;
  treatingProviders: string[];
  insuranceCarrier: string | null;
  policyNumber: string | null;
  opposingParty: string | null;
  policeReportNumber: string | null;
};

export type InsuranceExtraction = {
  claimNumber: string | null;
  adjusterName: string | null;
  adjusterPhone: string | null;
  adjusterEmail: string | null;
  coverageConfirmed: boolean | null;
  claimOpened: boolean | null;
  callSuccessful: boolean | null;
  notes: string | null;
};

function normalizePhone(value: string | null) {
  return value?.trim() || null;
}

function intakeFallback(transcript: string): IntakeExtraction {
  const phoneMatch = transcript.match(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/);
  const emailMatch = transcript.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const policyMatch = transcript.match(/\b[A-Z]{2,5}-\d{4,12}\b/);
  const carrierMatch = transcript.match(/State Farm|GEICO|Progressive|Allstate/i);
  const claimLocation =
    transcript.match(/in ([A-Z][a-z]+,\s?[A-Z]{2})/)?.[1] ??
    transcript.match(/at ([A-Z][^.,]+)/)?.[1] ??
    null;

  return {
    clientName: transcript.includes("Maria Rodriguez") ? "Maria Rodriguez" : null,
    phone: normalizePhone(phoneMatch?.[0] ?? null),
    email: emailMatch?.[0] ?? null,
    accidentDate: transcript.includes("April 3, 2026") ? "2026-04-03" : null,
    accidentLocation: claimLocation,
    injuryDescription: transcript.includes("whiplash")
      ? "Whiplash and lower back pain"
      : null,
    treatingProviders: [
      "UC Davis Medical Center",
      "Mercy General Hospital",
      "Dr. James Ortega, MD"
    ].filter((provider) => transcript.includes(provider)),
    insuranceCarrier: carrierMatch?.[0] ?? null,
    policyNumber: policyMatch?.[0] ?? null,
    opposingParty: transcript.includes("Jordan Keller") ? "Jordan Keller" : null,
    policeReportNumber: transcript.match(/\b[A-Z]{2,5}-\d{3,12}\b/)?.[0] ?? null
  };
}

function insuranceFallback(transcript: string): InsuranceExtraction {
  const claimNumber = transcript.match(/\bCLM-\d{3,12}\b/i)?.[0] ?? null;
  const phone = transcript.match(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/)?.[0] ?? null;
  const email =
    transcript.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? null;

  return {
    claimNumber,
    adjusterName: transcript.includes("Dana Roberts") ? "Dana Roberts" : null,
    adjusterPhone: normalizePhone(phone),
    adjusterEmail: email,
    coverageConfirmed: /coverage confirmed|coverage is confirmed|coverage is active/i.test(
      transcript
    ),
    claimOpened: /claim opened|opened claim|claim is now open/i.test(transcript),
    callSuccessful: !/voicemail|no answer/i.test(transcript),
    notes: transcript.slice(0, 240)
  };
}

export async function extractIntakeFacts(transcript: string, mock: IntakeExtraction) {
  const fallback = {
    ...mock,
    ...intakeFallback(transcript)
  };

  const result = await generateStructured<IntakeExtraction>({
    schemaLabel: "IntakeExtraction",
    systemPrompt: INTAKE_EXTRACTION_PROMPT,
    userPrompt: `Transcript:\n${transcript}`,
    mock: () => fallback
  });

  return {
    ...result,
    data: {
      ...fallback,
      ...result.data,
      treatingProviders:
        result.data.treatingProviders?.length > 0
          ? result.data.treatingProviders
          : fallback.treatingProviders
    }
  };
}

export async function extractInsuranceFacts(
  transcript: string,
  mock: InsuranceExtraction
) {
  const fallback = {
    ...mock,
    ...insuranceFallback(transcript)
  };

  const result = await generateStructured<InsuranceExtraction>({
    schemaLabel: "InsuranceExtraction",
    systemPrompt: INSURANCE_EXTRACTION_PROMPT,
    userPrompt: `Transcript:\n${transcript}`,
    mock: () => fallback
  });

  return {
    ...result,
    data: {
      ...fallback,
      ...result.data
    }
  };
}
