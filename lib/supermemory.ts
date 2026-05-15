import { env } from "@/lib/env";
import { sanitizeCaseFactsForMemory } from "@/lib/sanitize";

export async function storeCaseFactsMemory(
  caseId: string,
  facts: Record<string, unknown>,
  demoMode = false
) {
  const sanitized = sanitizeCaseFactsForMemory(facts);

  if (demoMode || !env.SUPERMEMORY_API_KEY || !env.SUPERMEMORY_BASE_URL) {
    return {
      status: "mock",
      caseId,
      sanitized
    };
  }

  const response = await fetch(`${env.SUPERMEMORY_BASE_URL}/memories`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.SUPERMEMORY_API_KEY}`
    },
    body: JSON.stringify({
      namespace: "claimrunner-case-facts",
      externalId: caseId,
      content: sanitized
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Supermemory HTTP ${response.status}`);
  }

  return {
    status: "synced",
    caseId,
    sanitized
  };
}
