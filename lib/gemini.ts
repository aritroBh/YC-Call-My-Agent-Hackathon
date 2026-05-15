import { env, getMode } from "@/lib/env";
import { LEGAL_SAFETY_GUARDRAILS } from "@/lib/prompts";

type StructuredOptions<T> = {
  schemaLabel: string;
  systemPrompt: string;
  userPrompt: string;
  mock: () => T;
  timeoutMs?: number;
};

export type StructuredResult<T> = {
  data: T;
  partial: boolean;
  source: "gemini" | "mock";
  error?: string;
};

function extractJsonBlock(text: string) {
  const match = text.match(/\{[\s\S]*\}/);
  return match?.[0] ?? text;
}

export async function generateStructured<T>({
  schemaLabel,
  systemPrompt,
  userPrompt,
  mock,
  timeoutMs = 15000
}: StructuredOptions<T>): Promise<StructuredResult<T>> {
  const mode = getMode();
  if (!env.GEMINI_API_KEY) {
    if (mode === "live_demo" || mode === "production") {
      throw new Error(`Gemini API key not configured. Cannot generate structured data in ${mode} mode.`);
    }
    return { data: mock(), partial: false, source: "mock" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent?key=${env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json"
          },
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: [
                    LEGAL_SAFETY_GUARDRAILS,
                    systemPrompt,
                    `Schema: ${schemaLabel}`,
                    userPrompt
                  ].join("\n\n")
                }
              ]
            }
          ]
        }),
        signal: controller.signal,
        cache: "no-store"
      }
    );

    if (!response.ok) {
      const errMsg = `Gemini HTTP ${response.status}`;
      if (mode === "live_demo" || mode === "production") {
        throw new Error(errMsg);
      }
      return {
        data: mock(),
        partial: true,
        source: "mock",
        error: errMsg
      };
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
          }>;
        };
      }>;
    };

    const text =
      payload.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("") ?? "";

    const jsonText = extractJsonBlock(text);
    return {
      data: JSON.parse(jsonText) as T,
      partial: false,
      source: "gemini"
    };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Unknown Gemini error";
    if (mode === "live_demo" || mode === "production") {
      throw new Error(`Gemini call failed: ${errMsg}`);
    }
    return {
      data: mock(),
      partial: true,
      source: "mock",
      error: errMsg
    };
  } finally {
    clearTimeout(timer);
  }
}
