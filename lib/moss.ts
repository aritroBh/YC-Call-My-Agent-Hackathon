import { db } from "@/lib/db";
import type { AttorneyContext } from "@/lib/auth";
import { env } from "@/lib/env";

export type TranscriptSearchResult = {
  transcriptId: string;
  snippet: string;
  participant: string;
  createdAt: string;
  score: number;
};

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
      return (await response.json()) as TranscriptSearchResult[];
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
    .map((transcript) => ({
      transcriptId: transcript.id,
      snippet: buildSnippet(transcript.transcript, query),
      participant: transcript.participant,
      createdAt: transcript.createdAt.toISOString(),
      score: transcript.transcript.toLowerCase().includes(query.toLowerCase()) ? 1 : 0
    }))
    .filter((result) => result.score > 0);
}
