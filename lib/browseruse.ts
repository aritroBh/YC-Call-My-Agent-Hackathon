import { env } from "@/lib/env";

export type BrowserUsePortalTask = {
  caseId: string;
  carrier: string;
  clientName?: string | null;
  claimNumber?: string | null;
  portalUrl: string;
  purpose: "claim_form";
};

type BrowserUseArtifact = {
  sessionId: string;
  liveUrl: string | null;
  screenshotUrl: string | null;
  recordingUrl: string | null;
  output: Record<string, unknown> | null;
  finalStatus: string;
};

const browserUseConfigured = Boolean(env.BROWSER_USE_API_KEY);

function getBrowserUseBaseUrl() {
  return (env.BROWSER_USE_BASE_URL || "https://api.browser-use.com/api/v3").replace(/\/+$/, "");
}

function isLocalHost(hostname: string) {
  return ["localhost", "127.0.0.1", "::1"].includes(hostname.toLowerCase());
}

async function getSession(sessionId: string) {
  const response = await fetch(`${getBrowserUseBaseUrl()}/sessions/${sessionId}`, {
    headers: {
      "x-browser-use-api-key": env.BROWSER_USE_API_KEY!
    },
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Browser Use API returned HTTP ${response.status} while fetching session`);
  }

  return await response.json() as Record<string, unknown>;
}

export async function queueBrowserUseTask(task: BrowserUsePortalTask) {
  if (!browserUseConfigured) {
    return {
      status: "stub",
      source: "stub",
      message: "Browser Use API key not configured. Portal automation not available.",
      _note: "This is a STUB - no real Browser Use API was called.",
      task
    };
  }

  const portalUrl = new URL(task.portalUrl);
  if (isLocalHost(portalUrl.hostname)) {
    return {
      status: "error",
      source: "browseruse",
      error: "Browser Use Cloud cannot access localhost. Set BROWSER_USE_PORTAL_URL to a public mock portal URL."
    };
  }

  const createResponse = await fetch(`${getBrowserUseBaseUrl()}/sessions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-browser-use-api-key": env.BROWSER_USE_API_KEY!
    },
    body: JSON.stringify({
      task: [
        `Open ${task.portalUrl}.`,
        "This is a safe mock insurance portal for sponsor verification.",
        `Fill carrier with "${task.carrier}".`,
        `Fill client name with "${task.clientName ?? "Maria Rodriguez"}".`,
        `Fill claim number with "${task.claimNumber ?? "CLM-48291"}".`,
        `Fill notes with "ClaimRunner Browser Use proof for case ${task.caseId}".`,
        "Submit form and wait until confirmation text says Mock carrier portal submission received.",
        "Return structured output with submitted, confirmationText, claimNumber, and portalUrl."
      ].join(" "),
      enableRecording: true,
      outputSchema: {
        type: "object",
        properties: {
          submitted: { type: "boolean" },
          confirmationText: { type: "string" },
          claimNumber: { type: "string" },
          portalUrl: { type: "string" }
        },
        required: ["submitted", "confirmationText", "claimNumber", "portalUrl"]
      }
    }),
    cache: "no-store"
  });

  if (!createResponse.ok) {
    return {
      status: "error",
      source: "browseruse",
      error: `Browser Use API returned HTTP ${createResponse.status}`
    };
  }

  const created = await createResponse.json() as Record<string, unknown>;
  const sessionId = String(created.id ?? created.sessionId ?? "");

  if (!sessionId) {
    return {
      status: "error",
      source: "browseruse",
      error: "Browser Use session id missing from API response"
    };
  }

  const maxPolls = 90;
  let pollCount = 0;
  let session = created;

  while (pollCount < maxPolls) {
    pollCount += 1;
    await new Promise((resolve) => setTimeout(resolve, 2000));
    session = await getSession(sessionId);

    const status = String(session.status ?? "");
    if (["finished", "completed", "stopped", "failed", "error", "timed_out", "cancelled"].includes(status)) {
      break;
    }
  }

  const finalStatus = String(session.status ?? "unknown");
  const successful = session.success === true || session.isTaskSuccessful === true || finalStatus === "completed";
  if (!successful) {
    return {
      status: "error",
      source: "browseruse",
      error: `Browser Use task finished with status=${finalStatus}`
    };
  }

  const artifact: BrowserUseArtifact = {
    sessionId,
    liveUrl: typeof session.liveUrl === "string" ? session.liveUrl : null,
    screenshotUrl: typeof session.screenshotUrl === "string" ? session.screenshotUrl : null,
    recordingUrl: typeof session.recordingUrl === "string" ? session.recordingUrl : null,
    output: typeof session.output === "object" && session.output !== null
      ? session.output as Record<string, unknown>
      : null,
    finalStatus
  };

  return {
    status: "completed",
    source: "browseruse",
    data: artifact
  };
}

export function getBrowserUseStatus() {
  return {
    configured: browserUseConfigured,
    live: false,
    source: browserUseConfigured ? "configured" : "stub"
  };
}
