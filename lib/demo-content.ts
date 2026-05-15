export const DEMO_BANNER = "Live demo mode — no real legal matter.";

export const demoAttorney = {
  name: "Davis Law Firm",
  email: "demo@claimrunner.ai",
  barNumber: "DEMO-12345"
};

export const demoClient = {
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
  opposingParty: "James Wilson",
  policeReportNumber: "SPD-2026-0418"
};

export const demoClaim = {
  claimNumber: "CLM-48291",
  adjusterName: "Dana Roberts",
  adjusterPhone: "(916) 555-0847",
  adjusterEmail: "dana.roberts@statefarm.example",
  coverageConfirmed: true,
  claimOpened: true,
  callSuccessful: true,
  failureReason: null,
  confidence: 95,
  needsReview: false,
  notes: "Coverage confirmed and claim opened."
};

export const demoProviders = [
  {
    providerName: "UC Davis Medical Center",
    eta: "7 business days",
    requestStatus: "REQUEST_CONFIRMED",
    needsManualFollowup: false
  },
  {
    providerName: "Mercy General Hospital",
    eta: "10 business days",
    requestStatus: "REQUEST_CONFIRMED",
    needsManualFollowup: false
  },
  {
    providerName: "Dr. James Ortega, MD",
    eta: null,
    requestStatus: "MANUAL_FOLLOW_UP",
    needsManualFollowup: true
  }
] as const;

export function buildDemoIntakeTranscript() {
  return [
    "Hello, this is Maria Rodriguez.",
    "My phone is (916) 555-0142 and my email is m.rodriguez@email.com.",
    "I was rear-ended on Highway 50 in Sacramento, California on April 3, 2026.",
    "I have whiplash and lower back pain.",
    "I treated at UC Davis Medical Center, Mercy General Hospital, and with Dr. James Ortega, MD.",
    "My insurance is State Farm and the policy number is CAL-8847291.",
    "The other driver was James Wilson and the police report number is SPD-2026-0418."
  ].join(" ");
}

export function buildDemoInsuranceTranscript() {
  return [
    "Your claim number will be CLM-48291. Your adjuster will be Dana Roberts, her direct line is (916) 555-0847. Coverage was in effect."
  ].join(" ");
}

export function buildDemoUcDavisTranscript() {
  return "We received the HIPAA authorization. Records and itemized bills will be ready in 7 business days by email.";
}

export function buildDemoMercyTranscript() {
  return "We received the authorization. Turnaround is about 10 business days. We can send by fax.";
}

export function buildDemoOrtegaTranscript() {
  return "No answer after two attempts. Manual follow-up needed.";
}
