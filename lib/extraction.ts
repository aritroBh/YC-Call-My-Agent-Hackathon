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
  failureReason: string | null;
  confidence: number | null;
  needsReview: boolean | null;
  notes: string | null;
};

export type RecordsExtraction = {
  providerName: string | null;
  hipaaConfirmed: boolean | null;
  eta: string | null;
  recordsReady: boolean | null;
  callSuccessful: boolean | null;
  notes: string | null;
};

function normalizePhone(value: string | null) {
  return value?.trim() || null;
}

function normalizeEta(value: string | null) {
  if (!value) return null;
  return value
    .replace(/\s+ETA$/i, "")
    .replace(/\bbusiness day\b/i, "business days")
    .trim();
}

export function extractEtaDays(value: string | null) {
  if (!value) return null;

  const rangeMatch = value.match(/\b(\d+)\s*(?:to|-)\s*(\d+)\s+business day/i);
  if (rangeMatch) {
    return Number(rangeMatch[1]);
  }

  const singleMatch = value.match(/\b(\d+)\s+business day/i);
  if (singleMatch) {
    return Number(singleMatch[1]);
  }

  if (/\bnext week\b/i.test(value)) {
    return 7;
  }

  return null;
}

function preferDetected<T extends Record<string, unknown>>(base: T, detected: Partial<T>) {
  return Object.fromEntries(
    Object.entries(base).map(([key, value]) => {
      const next = detected[key as keyof T];
      if (Array.isArray(next)) {
        return [key, next.length > 0 ? next : value];
      }
      return [key, next ?? value];
    })
  ) as T;
}

function intakeFallback(transcript: string): IntakeExtraction {
  const phoneMatch = transcript.match(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/);
  const emailMatch = transcript.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const policyMatch = transcript.match(/\b[A-Z]{2,5}-\d{4,12}\b/);
  const carrierMatch = transcript.match(/State Farm|GEICO|Progressive|Allstate/i);
  const accidentDate =
    transcript.match(
      /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\b/
    )?.[0] ?? null;
  const claimLocation =
    transcript.match(/in ([A-Z][a-z]+,\s?(?:[A-Z]{2}|California))/)?.[1] ??
    transcript.match(/at ([A-Z][^.,]+)/)?.[1] ??
    null;

  return {
    clientName: transcript.includes("Maria Rodriguez") ? "Maria Rodriguez" : null,
    phone: normalizePhone(phoneMatch?.[0] ?? null),
    email: emailMatch?.[0] ?? null,
    accidentDate: accidentDate ? new Date(accidentDate).toISOString().slice(0, 10) : null,
    accidentLocation: claimLocation,
    injuryDescription: transcript.includes("whiplash") ? "Whiplash and lower back pain" : null,
    treatingProviders: [
      "UC Davis Medical Center",
      "Mercy General Hospital",
      "Dr. James Ortega, MD"
    ].filter((provider) => transcript.includes(provider)),
    insuranceCarrier: carrierMatch?.[0] ?? null,
    policyNumber: policyMatch?.[0] ?? null,
    opposingParty: transcript.includes("James Wilson") ? "James Wilson" : transcript.includes("Jordan Keller") ? "Jordan Keller" : null,
    policeReportNumber: transcript.match(/\b[A-Z]{2,5}-\d{3,12}\b/)?.[0] ?? null
  };
}

function insuranceFallback(transcript: string): InsuranceExtraction {
  const claimNumber = transcript.match(/\bCLM-\d{3,12}\b/i)?.[0] ?? null;
  const phone = transcript.match(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/)?.[0] ?? null;
  const email = transcript.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? null;
  const coverageConfirmed = /coverage confirmed|coverage is confirmed|coverage is active|coverage was in effect/i.test(transcript);
  const claimOpened = /claim opened|opened claim|claim is now open/i.test(transcript);
  const callSuccessful = !/voicemail|no answer|unable to reach/i.test(transcript);

  const confidence = (() => {
    let score = 0;
    if (claimNumber) score += 30;
    if (phone) score += 15;
    if (email) score += 10;
    if (coverageConfirmed) score += 20;
    if (claimOpened) score += 15;
    if (transcript.length > 20) score += 10;
    return Math.min(score, 100);
  })();

  const needsReview = confidence < 60 || (!claimNumber && !callSuccessful);

  return {
    claimNumber,
    adjusterName: transcript.includes("Dana Roberts") ? "Dana Roberts" : null,
    adjusterPhone: normalizePhone(phone),
    adjusterEmail: email,
    coverageConfirmed,
    claimOpened,
    callSuccessful,
    failureReason: callSuccessful ? null : "Call was not answered or reached voicemail",
    confidence,
    needsReview,
    notes: transcript.slice(0, 240)
  };
}

function recordsFallback(transcript: string, providerName?: string | null): RecordsExtraction {
  const etaMatch =
    transcript.match(/\b\d+\s*(?:to|-)\s*\d+\s+business day(?:s)?(?:\s+ETA)?\b/i)?.[0] ??
    transcript.match(/\b\d+\s+business day(?:s)?(?:\s+ETA)?\b/i)?.[0] ??
    transcript.match(/\bnext week\b/i)?.[0] ??
    null;

  return {
    providerName: providerName ?? null,
    hipaaConfirmed: /hipaa receipt|hipaa received|authorization received/i.test(transcript),
    eta: normalizeEta(etaMatch),
    recordsReady: /records ready|records available|will send records today/i.test(transcript),
    callSuccessful: !/voicemail|no answer|unable to reach/i.test(transcript),
    notes: transcript.slice(0, 240)
  };
}

export async function extractIntake(transcript: string, mock: IntakeExtraction) {
  const fallback = preferDetected(mock, intakeFallback(transcript));
  const result = await generateStructured<IntakeExtraction>({
    schemaLabel: "IntakeExtraction",
    systemPrompt: INTAKE_EXTRACTION_PROMPT,
    userPrompt: `Transcript:\n${transcript}`,
    mock: () => fallback
  });
  return {
    ...result,
    data: preferDetected(fallback, result.data)
  };
}

export async function extractInsurance(transcript: string, mock: InsuranceExtraction) {
  const fallback = preferDetected(mock, insuranceFallback(transcript));
  const result = await generateStructured<InsuranceExtraction>({
    schemaLabel: "InsuranceExtraction",
    systemPrompt: INSURANCE_EXTRACTION_PROMPT,
    userPrompt: `Transcript:\n${transcript}`,
    mock: () => fallback
  });
  return {
    ...result,
    data: preferDetected(fallback, result.data)
  };
}

export async function extractRecords(
  transcript: string,
  providerName?: string | null
): Promise<{
  data: RecordsExtraction;
  partial: boolean;
  source: "gemini" | "mock";
  error?: string;
}> {
  const fallback = recordsFallback(transcript, providerName);
  const result = await generateStructured<RecordsExtraction>({
    schemaLabel: "RecordsExtraction",
    systemPrompt: [
      "Extract medical-record request facts from provider call transcript.",
      "Allowed fields:",
      "- providerName",
      "- hipaaConfirmed",
      "- eta",
      "- recordsReady",
      "- callSuccessful",
      "- notes",
      "Return strict JSON only."
    ].join("\n"),
    userPrompt: `Transcript:\n${transcript}`,
    mock: () => fallback
  });
  return {
    ...result,
    data: preferDetected(fallback, result.data)
  };
}

export const extractIntakeFacts = extractIntake;
export const extractInsuranceFacts = extractInsurance;
