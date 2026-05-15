import { env } from "@/lib/env";

export type BrowserUsePortalTask = {
  caseId: string;
  carrier: string;
  purpose: "claim_form";
};

const isStub = !env.BROWSER_USE_API_KEY;

export async function queueBrowserUseTask(task: BrowserUsePortalTask) {
  if (isStub) {
    return {
      status: "stub",
      source: "stub",
      message: "Browser Use API key not configured. Portal automation not available.",
      _note: "This is a STUB — no real Browser Use API was called. Remove this stub and wire a real endpoint before claiming live Browser Use integration.",
      task
    };
  }

  try {
    const response = await fetch(`${env.BROWSER_USE_BASE_URL || "https://api.browseruse.ai"}/v1/automations`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${env.BROWSER_USE_API_KEY}`
      },
      body: JSON.stringify({
        task: `Open insurance claim form for carrier ${task.carrier} using case ${task.caseId}`,
        caseId: task.caseId,
        carrier: task.carrier
      }),
      cache: "no-store"
    });

    if (!response.ok) {
      return {
        status: "error",
        source: "browseruse",
        error: `Browser Use API returned HTTP ${response.status}`
      };
    }

    return {
      status: "queued",
      source: "browseruse",
      data: await response.json()
    };
  } catch (error) {
    return {
      status: "error",
      source: "browseruse",
      error: error instanceof Error ? error.message : "Unknown error calling Browser Use API"
    };
  }
}

export function getBrowserUseStatus() {
  return {
    configured: !isStub,
    live: !isStub,
    source: isStub ? "stub" : "live"
  };
}

