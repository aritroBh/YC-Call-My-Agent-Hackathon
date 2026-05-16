const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC"
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "UTC"
});

export function formatDate(value?: string | null) {
  if (!value) {
    return "Pending";
  }

  return dateFormatter.format(new Date(value));
}

export function formatDateTime(value?: string | null) {
  if (!value) {
    return "Pending";
  }

  return `${dateTimeFormatter.format(new Date(value))} UTC`;
}

export function formatShortDateTime(value?: string | null) {
  if (!value) {
    return "--";
  }

  const date = new Date(value);
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${month}/${day} ${hours}:${minutes} UTC`;
}

export function formatElapsed(start?: string | null, end?: string | null) {
  if (!start) {
    return "00:00";
  }

  const startMs = new Date(start).getTime();
  const endMs = end ? new Date(end).getTime() : Date.now();
  const totalSeconds = Math.max(0, Math.floor((endMs - startMs) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function getInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function getStatusPresentation(status: string) {
  const map: Record<
    string,
    {
      label: string;
      tone: "gray" | "blue" | "amber" | "purple" | "green" | "white" | "red" | "blue-gray";
    }
  > = {
    INTAKE_PENDING: { label: "Intake pending", tone: "gray" },
    INTAKE_COMPLETE: { label: "Intake confirmed", tone: "blue-gray" },
    INTAKE_REVIEW_NEEDED: { label: "Review needed", tone: "amber" },
    RETAINER_SENT: { label: "Retainer sent", tone: "amber" },
    RETAINER_SIGNED: { label: "Claim lookup started", tone: "blue-gray" },
    AGENTS_DISPATCHED: { label: "Claim lookup active", tone: "blue" },
    RECORDS_PENDING: { label: "Records pending", tone: "amber" },
    REVIEW_READY: { label: "Attorney review ready", tone: "blue" },
    DEMAND_SENT: { label: "Review packet sent", tone: "green" },
    SETTLED: { label: "Settled", tone: "white" },

    PENDING: { label: "Queued", tone: "gray" },
    RUNNING: { label: "In progress", tone: "blue" },
    COMPLETED: { label: "Completed", tone: "green" },
    FAILED: { label: "Failed", tone: "red" },
    RETRY_PENDING: { label: "Retry pending", tone: "amber" },
    MANUAL_NEEDED: { label: "Attorney review", tone: "amber" },

    LIVE: { label: "Live", tone: "green" },
    CONFIGURED: { label: "Configured", tone: "blue-gray" },
    MOCK: { label: "Mock", tone: "amber" },
    STUB: { label: "Stub", tone: "amber" },
    MISSING: { label: "Missing", tone: "red" },
    ERROR: { label: "Error", tone: "red" },
    DB_FALLBACK: { label: "DB fallback", tone: "gray" },
    SKIPPED: { label: "Skipped", tone: "gray" },
    LOADING: { label: "Loading", tone: "gray" },
    PLANNED: { label: "Planned", tone: "amber" }
  };

  return map[status] ?? { label: status.replaceAll("_", " ").toLowerCase(), tone: "gray" as const };
}

export function getAgentTypeLabel(type: string) {
  const map: Record<string, string> = {
    INSURANCE_CARRIER: "Carrier call",
    MEDICAL_RECORDS: "Records request",
    POLICE_REPORT: "Police Report",
    CLIENT_COMMS: "Client update"
  };

  return map[type] ?? type.replaceAll("_", " ");
}

export function getAgentStepLabel(type: string) {
  const map: Record<string, string> = {
    INSURANCE_CARRIER: "Calling carrier and extracting claim facts",
    MEDICAL_RECORDS: "Sending authorization and logging provider response",
    POLICE_REPORT: "Requesting collision report",
    CLIENT_COMMS: "Drafting and sending client update"
  };

  return map[type] ?? "Processing";
}

export function summarizeFactValue(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "Pending";
  }

  if (Array.isArray(value)) {
    return value.join(", ");
  }

  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => `${key}: ${summarizeFactValue(item)}`)
      .join(" | ");
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  return String(value);
}

export function highlightFactKeys(facts?: Record<string, unknown> | null) {
  if (!facts) {
    return [];
  }

  const preferredKeys = ["claimNumber", "adjusterName", "adjusterPhone", "coverageConfirmed", "eta"];
  return preferredKeys
    .filter((key) => key in facts)
    .map((key) => ({
      key,
      value: summarizeFactValue(facts[key])
    }));
}

export function getCommUpdateType(metadata?: Record<string, unknown> | null) {
  const reason = metadata?.reason;
  return typeof reason === "string"
    ? reason.replaceAll("_", " ")
    : "status update";
}
