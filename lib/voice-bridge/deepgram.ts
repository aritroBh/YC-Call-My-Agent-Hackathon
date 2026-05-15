import { env } from "@/lib/env";

export type DeepgramTranscriptionResult = {
  transcript: string;
  confidence: number;
  duration: number;
  utterances: Array<{
    speaker: number;
    transcript: string;
    start: number;
    end: number;
  }>;
};

export async function transcribeAudio(
  audioUrl: string,
  options?: { model?: string; language?: string }
): Promise<DeepgramTranscriptionResult> {
  const apiKey = env.DEEPGRAM_API_KEY;
  if (!apiKey) {
    throw new Error("Deepgram API key not configured");
  }

  const model = options?.model ?? "nova-2";
  const language = options?.language ?? "en";

  const response = await fetch(
    `https://api.deepgram.com/v1/listen?model=${model}&language=${language}&utterances=true&diarize=true&punctuate=true`,
    {
      method: "POST",
      headers: {
        authorization: `Token ${apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({ url: audioUrl }),
      cache: "no-store"
    }
  );

  if (!response.ok) {
    const text = await response.text().catch(() => "unknown");
    throw new Error(`Deepgram transcription failed HTTP ${response.status}: ${text}`);
  }

  const payload = (await response.json()) as {
    results?: {
      channels?: Array<{
        alternatives?: Array<{
          transcript: string;
          confidence: number;
          utterances?: Array<{
            speaker: number;
            transcript: string;
            start: number;
            end: number;
          }>;
        }>;
      }>;
    };
    metadata?: { duration: number };
  };

  const channel = payload.results?.channels?.[0];
  const alternative = channel?.alternatives?.[0];

  return {
    transcript: alternative?.transcript ?? "",
    confidence: alternative?.confidence ?? 0,
    duration: payload.metadata?.duration ?? 0,
    utterances: alternative?.utterances ?? []
  };
}

export function validateDeepgramConfig(): string | null {
  if (!env.DEEPGRAM_API_KEY) return "DEEPGRAM_API_KEY not set";
  return null;
}
