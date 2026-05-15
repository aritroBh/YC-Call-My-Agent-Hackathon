import { db } from "@/lib/db";
import type { AttorneyContext } from "@/lib/auth";
import { env } from "@/lib/env";
import { recordProviderEvent } from "@/lib/provider-status";

export type TranscriptSearchResult = {
  transcriptId: string;
  snippet: string;
  highlightedSnippet: string;
  participant: string;
  createdAt: string;
  score: number;
};

export function highlightSnippet(text: string, query: string) {
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(escaped, "ig");
  return text.replace(pattern, (match) => `<mark>${match}</mark>`);
}

function buildSnippet(transcript: string, query: string) {
  const lowered = transcript.toLowerCase();
  const index = lowered.indexOf(query.toLowerCase());
  if (index === -1) {
    return transcript.slice(0, 180);
  }

  const start = Math.max(0, index - 40);
  const end = Math.min(transcript.length, index + query.length + 80);
  return transcript.slice(start, end);
}

export async function indexTranscriptInMoss(input: {
  caseId: string;
  transcriptId: string;
  transcript: string;
  metadata?: Record<string, unknown>;
}) {
  if (!env.MOSS_API_KEY || !env.MOSS_BASE_URL) {
    return { status: "mock" as const };
  }

  const response = await fetch(`${env.MOSS_BASE_URL}/index`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.MOSS_API_KEY}`
    },
    body: JSON.stringify(input),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Moss HTTP ${response.status}`);
  }

  await recordProviderEvent({
    provider: "moss",
    eventType: "transcript.indexed",
    status: "processed",
    caseId: input.caseId,
    payload: {
      transcriptId: input.transcriptId,
      metadata: input.metadata ?? null
    }
  });

  return { status: "indexed" as const };
}

export async function searchCaseTranscripts(
  caseId: string,
  query: string,
  attorney: AttorneyContext
): Promise<TranscriptSearchResult[]> {
  if (env.MOSS_API_KEY && env.MOSS_BASE_URL) {
    const response = await fetch(`${env.MOSS_BASE_URL}/search`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${env.MOSS_API_KEY}`
      },
      body: JSON.stringify({
        caseId,
        query,
        tenantId: attorney.tenantId,
        attorneyId: attorney.attorneyId
      }),
      cache: "no-store"
    });

    if (response.ok) {
      const results = (await response.json()) as Array<Record<string, unknown>>;
      const mapped = results.map((result) => {
        const snippet = String(result.snippet ?? "");
        return {
          transcriptId: String(result.transcriptId ?? result.id ?? ""),
          snippet,
          highlightedSnippet:
            typeof result.highlightedSnippet === "string"
              ? result.highlightedSnippet
              : highlightSnippet(snippet, query),
          participant: String(result.participant ?? "Unknown"),
          createdAt: String(result.createdAt ?? new Date().toISOString()),
          score: Number(result.score ?? 1)
        };
      });

      await recordProviderEvent({
        provider: "moss",
        eventType: "transcript.searched",
        status: "processed",
        caseId,
        payload: {
          query,
          resultCount: mapped.length,
          topSnippet: mapped[0]?.snippet.slice(0, 180) ?? null
        }
      });

      return mapped;
    }
  }

  const transcripts = await db.callTranscript.findMany({
    where: {
      caseId,
      case: {
        tenantId: attorney.tenantId,
        attorneyId: attorney.attorneyId
      }
    },
    orderBy: {
      createdAt: "desc"
    }
  });

  return transcripts
    .map((transcript) => {
      const snippet = buildSnippet(transcript.transcript, query);
      return {
        transcriptId: transcript.id,
        snippet,
        highlightedSnippet: highlightSnippet(snippet, query),
        participant: transcript.participant,
        createdAt: transcript.createdAt.toISOString(),
        score: transcript.transcript.toLowerCase().includes(query.toLowerCase()) ? 1 : 0
      };
    })
    .filter((result) => result.score > 0);
}
