const EMAIL_REGEX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_REGEX = /\(?\b\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;
const POLICY_REGEX = /\b[A-Z]{2,5}[- ]?\d{4,12}\b/g;
const CLAIM_REGEX = /\bCLM[- ]?\d{3,12}\b/gi;

const FORBIDDEN_CLIENT_COMMS = [
  "liability",
  "fault",
  "settlement",
  "value",
  "diagnosis",
  "treatment plan",
  "legal strategy"
];

export function sanitizeTextForMemory(input: string) {
  return input
    .replace(EMAIL_REGEX, "[redacted-email]")
    .replace(PHONE_REGEX, "[redacted-phone]")
    .replace(CLAIM_REGEX, "[redacted-claim]")
    .replace(POLICY_REGEX, "[redacted-policy]");
}

export function sanitizeCaseFactsForMemory(facts: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(facts).map(([key, value]) => {
      if (typeof value === "string") {
        return [key, sanitizeTextForMemory(value)];
      }

      if (Array.isArray(value)) {
        return [
          key,
          value.map((item) =>
            typeof item === "string" ? sanitizeTextForMemory(item) : item
          )
        ];
      }

      return [key, value];
    })
  );
}

export function enforceSafeClientMessage(message: string) {
  const lowered = message.toLowerCase();
  if (FORBIDDEN_CLIENT_COMMS.some((term) => lowered.includes(term))) {
    return "ClaimRunner update: claim intake processed, records requests are in flight, and attorney review stays required before any packet leaves system.";
  }

  return message;
}
