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

function buildJsonSchema(schemaLabel: string): Record<string, unknown> {
  const schemas: Record<string, Record<string, unknown>> = {
    IntakeExtraction: {
      type: "object",
      properties: {
        clientName: { type: "string" },
        phone: { type: "string" },
        email: { type: "string" },
        accidentDate: { type: "string" },
        accidentLocation: { type: "string" },
        injuryDescription: { type: "string" },
        treatingProviders: { type: "array", items: { type: "string" } },
        insuranceCarrier: { type: "string" },
        policyNumber: { type: "string" },
        opposingParty: { type: "string" },
        policeReportNumber: { type: "string" }
      },
      required: [
        "clientName", "phone", "email", "accidentDate", "accidentLocation",
        "injuryDescription", "treatingProviders", "insuranceCarrier",
        "policyNumber", "opposingParty", "policeReportNumber"
      ]
    },
    InsuranceExtraction: {
      type: "object",
      properties: {
        claimNumber: { type: "string" },
        adjusterName: { type: "string" },
        adjusterPhone: { type: "string" },
        adjusterEmail: { type: "string" },
        coverageConfirmed: { type: "boolean" },
        claimOpened: { type: "boolean" },
        callSuccessful: { type: "boolean" },
        failureReason: { type: "string" },
        confidence: { type: "number" },
        needsReview: { type: "boolean" },
        notes: { type: "string" }
      },
      required: [
        "claimNumber", "adjusterName", "adjusterPhone", "adjusterEmail",
        "coverageConfirmed", "claimOpened", "callSuccessful",
        "failureReason", "confidence", "needsReview", "notes"
      ]
    },
    RecordsExtraction: {
      type: "object",
      properties: {
        providerName: { type: "string" },
        hipaaConfirmed: { type: "boolean" },
        eta: { type: "string" },
        recordsReady: { type: "boolean" },
        callSuccessful: { type: "boolean" },
        notes: { type: "string" }
      },
      required: ["providerName", "hipaaConfirmed", "eta", "recordsReady", "callSuccessful", "notes"]
    },
    ClientComms: {
      type: "object",
      properties: {
        sms: { type: "string" },
        emailBody: { type: "string" }
      },
      required: ["sms", "emailBody"]
    }
  };
  return schemas[schemaLabel] ?? {};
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
    const jsonSchema = buildJsonSchema(schemaLabel);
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
            responseFormat: {
              text: {
                mimeType: "application/json",
                schema: jsonSchema
              }
            }
          },
          systemInstruction: {
            parts: [{ text: [LEGAL_SAFETY_GUARDRAILS, systemPrompt].join("\n\n") }]
          },
          contents: [
            {
              role: "user",
              parts: [{ text: userPrompt }]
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
