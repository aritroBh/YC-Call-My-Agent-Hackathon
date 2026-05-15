import { env } from "@/lib/env";
import { recordProviderEvent } from "@/lib/provider-status";
import { sanitizeCaseFactsForMemory } from "@/lib/sanitize";

function getSupermemoryBaseUrl() {
  const base = (env.SUPERMEMORY_BASE_URL || "https://api.supermemory.ai").replace(/\/+$/, "");
  return /\/v\d+$/i.test(base) ? base : `${base}/v3`;
}

export function buildCaseFactsMemoryContent(
  caseId: string,
  facts: Record<string, unknown>
) {
  const sanitized = sanitizeCaseFactsForMemory(facts);
  const lines = Object.entries(sanitized)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`);

  return {
    sanitized,
    content: [
      "ClaimRunner sanitized case facts",
      `caseId: ${caseId}`,
      ...lines
    ].join("\n")
  };
}

export async function storeCaseFactsMemory(
  caseId: string,
  facts: Record<string, unknown>,
  demoMode = false
) {
  const { sanitized, content } = buildCaseFactsMemoryContent(caseId, facts);

  if (demoMode || !env.SUPERMEMORY_API_KEY || !env.SUPERMEMORY_BASE_URL) {
    return {
      status: "mock",
      caseId,
      sanitized
    };
  }

  const response = await fetch(`${getSupermemoryBaseUrl()}/memories`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.SUPERMEMORY_API_KEY}`
    },
    body: JSON.stringify({
      customId: caseId,
      content,
      metadata: {
        caseId,
        source: "claimrunner",
        sanitized: true
      },
      containerTags: ["claimrunner", "sanitized", `case:${caseId}`]
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Supermemory HTTP ${response.status}`);
  }

  const payload = await response.json().catch(() => ({} as Record<string, unknown>));

  await recordProviderEvent({
    provider: "supermemory",
    eventType: "memory.synced",
    status: "processed",
    caseId,
    payload: {
      customId: caseId,
      memoryId: payload.id ?? payload.memoryId ?? null
    }
  });

  return {
    status: "synced",
    caseId,
    sanitized
  };
}

export async function readCaseFactsMemory(caseId: string, query: string) {
  if (!env.SUPERMEMORY_API_KEY || !env.SUPERMEMORY_BASE_URL) {
    return {
      status: "skipped" as const,
      results: [] as Array<Record<string, unknown>>
    };
  }

  const response = await fetch(`${getSupermemoryBaseUrl()}/search`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.SUPERMEMORY_API_KEY}`
    },
    body: JSON.stringify({
      q: query
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Supermemory HTTP ${response.status}`);
  }

  const payload = await response.json() as Record<string, unknown>;
  const results = Array.isArray(payload.results)
    ? payload.results as Array<Record<string, unknown>>
    : Array.isArray(payload.items)
      ? payload.items as Array<Record<string, unknown>>
      : [];

  await recordProviderEvent({
    provider: "supermemory",
    eventType: "memory.read_back",
    status: "processed",
    caseId,
    payload: {
      query,
      resultCount: results.length,
      topResult: results[0] ?? null
    }
  });

  return {
    status: "live" as const,
    results
  };
}
