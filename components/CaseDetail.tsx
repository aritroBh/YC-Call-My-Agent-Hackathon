"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Circle, Send, ShieldCheck } from "lucide-react";
import type { CaseTask, CaseDetail as CaseDetailType, ReadinessResponse } from "@/lib/types";
import { useCaseStream } from "@/hooks/useCaseStream";
import { formatDate, getInitials } from "@/lib/ui";
import { StatusBadge } from "@/components/StatusBadge";
import { AgentCard } from "@/components/AgentCard";
import { AttorneyGate } from "@/components/AttorneyGate";
import { FactsPanel } from "@/components/FactsPanel";
import { Timeline } from "@/components/Timeline";
import { TranscriptViewer } from "@/components/TranscriptViewer";
import { cn, getAuthHeaders } from "@/lib/utils";

type CasePayload = {
  case: CaseDetailType;
};

function agentRouteForTask(task: CaseTask) {
  if (task.type === "INSURANCE_CARRIER") return "/api/agents/insurance";
  if (task.type === "MEDICAL_RECORDS") return "/api/agents/records";
  if (task.type === "CLIENT_COMMS") return "/api/agents/comms";
  return null;
}

function serviceRows(readiness: ReadinessResponse | null) {
  if (!readiness) {
    return [
      { name: "Stripe", status: "LOADING" },
      { name: "AgentPhone", status: "LOADING" },
      { name: "Gemini", status: "LOADING" },
      { name: "AgentMail", status: "LOADING" },
      { name: "Supermemory", status: "LOADING" },
      { name: "Browser Use", status: "LOADING" }
    ];
  }

  return [
    { name: "Stripe", status: readiness.providers.stripe.status },
    { name: "AgentPhone", status: readiness.providers.agentphone.status },
    { name: "Gemini", status: readiness.providers.gemini.status },
    { name: "AgentMail", status: readiness.providers.agentmail.status },
    { name: "Supermemory", status: readiness.providers.supermemory.status },
    { name: "Browser Use", status: readiness.providers.browserUse.status }
  ];
}

export function CaseDetail({ initialCase }: { initialCase: CaseDetailType }) {
  const [caseItem, setCaseItem] = useState(initialCase);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);

  const refreshCase = useCallback(async () => {
    const response = await fetch(`/api/cases/${initialCase.id}`, { cache: "no-store", headers: getAuthHeaders() });
    if (!response.ok) {
      return;
    }

    const payload = (await response.json()) as CasePayload;
    setCaseItem(payload.case);
  }, [initialCase.id]);

  useEffect(() => {
    fetch("/api/readiness", { cache: "no-store" })
      .then((response) => response.json() as Promise<ReadinessResponse>)
      .then(setReadiness)
      .catch(() => {});
  }, []);

  const streamState = useCaseStream({
    caseId: initialCase.id,
    onEvent: () => void refreshCase(),
    onPollingFallback: () => void refreshCase()
  });

  const transcriptPreviewByType = useMemo(() => {
    const previewMap: Record<string, string> = {};

    [...caseItem.transcripts]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .forEach((transcript) => {
        if (!transcript.agentType || previewMap[transcript.agentType]) {
          return;
        }

        previewMap[transcript.agentType] = transcript.summary ?? transcript.transcript.slice(0, 180);
      });

    return previewMap;
  }, [caseItem.transcripts]);

  async function runTask(task: CaseTask) {
    const path = agentRouteForTask(task);
    if (!path) {
      return;
    }

    setBusyAction(task.id);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({ caseId: caseItem.id, reason: "manual_retry" })
      });
      if (response.ok) {
        void refreshCase();
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function sendUpdate() {
    setBusyAction("send-update");
    try {
      const response = await fetch("/api/agents/comms", {
        method: "POST",
        headers: { "content-type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({ caseId: caseItem.id, reason: "manual_update" })
      });
      if (response.ok) {
        void refreshCase();
      }
    } finally {
      setBusyAction(null);
    }
  }

  function openTranscriptSection() {
    const target = document.getElementById("case-transcripts");
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const insuranceTranscript = caseItem.transcripts.find(
    (transcript) => transcript.agentType === "INSURANCE_CARRIER"
  );

  const workflowSteps = [
    {
      label: "Retainer confirmed",
      complete: Boolean(caseItem.paymentConfirmedAt || caseItem.retainerSignedAt)
    },
    {
      label: "Carrier called",
      complete: caseItem.tasks.some((task) => task.type === "INSURANCE_CARRIER" && task.callId),
      active: caseItem.tasks.some((task) => task.type === "INSURANCE_CARRIER" && task.status === "RUNNING")
    },
    {
      label: "Transcript received",
      complete: Boolean(insuranceTranscript)
    },
    {
      label: "Claim number extracted",
      complete: Boolean(caseItem.insuranceClaim?.claimNumber)
    },
    {
      label: "Adjuster found",
      complete: Boolean(caseItem.insuranceClaim?.adjusterName)
    },
    {
      label: "Attorney review ready",
      complete: caseItem.status === "REVIEW_READY" || Boolean(caseItem.reviewApprovedAt),
      active: caseItem.status === "REVIEW_READY" && !caseItem.reviewApprovedAt
    }
  ];

  const claimFactItems = [
    { label: "Claim number", value: caseItem.insuranceClaim?.claimNumber },
    { label: "Adjuster", value: caseItem.insuranceClaim?.adjusterName },
    { label: "Direct line", value: caseItem.insuranceClaim?.adjusterPhone },
    { label: "Carrier", value: caseItem.insuranceCarrier },
    { label: "Policy", value: caseItem.policyNumber },
    { label: "Coverage confirmed", value: caseItem.insuranceClaim?.coverageConfirmed }
  ].filter((item) => item.value !== null && item.value !== undefined && item.value !== "");

  const services = serviceRows(readiness);

  return (
    <main className="min-h-screen px-4 py-8 lg:px-8">
      <div className="mx-auto max-w-[1440px] space-y-8">
        <header className="panel-card px-6 py-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex items-start gap-4">
              <Link
                href="/dashboard"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-white text-text-muted transition hover:border-border-strong hover:text-text"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-text-subtle">
                  Case file
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-3xl font-semibold text-text">{caseItem.clientName}</h1>
                  <StatusBadge status={caseItem.status} pulse={caseItem.tasks.some((task) => task.status === "RUNNING")} />
                </div>
                <p className="text-sm leading-6 text-text-muted">
                  {caseItem.insuranceCarrier ?? "Carrier pending"} | {caseItem.policyNumber ?? "Policy pending"} | Opened {formatDate(caseItem.createdAt)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div
                className={cn(
                  "rounded-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em]",
                  streamState.connected
                    ? "bg-success-soft text-success"
                    : streamState.reconnecting
                      ? "bg-warning-soft text-warning"
                      : "bg-surface-muted text-text-subtle"
                )}
              >
                {streamState.connected ? "Activity live" : streamState.reconnecting ? "Reconnecting" : "Polling"}
              </div>
              <button
                type="button"
                onClick={() => void sendUpdate()}
                disabled={busyAction === "send-update"}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <Send className="h-4 w-4" />
                {busyAction === "send-update" ? "Sending update..." : "Update client"}
              </button>
            </div>
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)_320px]">
          <aside className="space-y-6">
            <section className="panel-card px-6 py-6">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-accent/16 bg-accent-soft text-base font-semibold text-accent">
                  {getInitials(caseItem.clientName)}
                </div>
                <div>
                  <p className="text-base font-semibold text-text">{caseItem.clientName}</p>
                  <p className="text-sm text-text-muted">{caseItem.phone ?? caseItem.email ?? "No contact on file"}</p>
                </div>
              </div>

              <div className="mt-6 space-y-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">Carrier</p>
                  <p className="mt-1 text-sm text-text">{caseItem.insuranceCarrier ?? "Pending carrier"}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">Policy</p>
                  <p className="mt-1 text-sm text-text">{caseItem.policyNumber ?? "Pending policy"}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">Accident date</p>
                  <p className="mt-1 text-sm text-text">{formatDate(caseItem.accidentDate)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">Status</p>
                  <p className="mt-1 text-sm text-text">{caseItem.status.replaceAll("_", " ")}</p>
                </div>
              </div>
            </section>

            <section className="panel-card px-6 py-6">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-accent" />
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-text-subtle">
                  Workflow spine
                </p>
              </div>

              <div className="mt-6 space-y-5">
                {workflowSteps.map((step, index) => (
                  <div key={step.label} className="grid grid-cols-[18px_minmax(0,1fr)] gap-3">
                    <div className="flex flex-col items-center">
                      {step.complete ? (
                        <CheckCircle2 className="h-4 w-4 text-success" />
                      ) : (
                        <Circle className={cn("h-4 w-4", step.active ? "text-accent" : "text-border-strong")} />
                      )}
                      {index < workflowSteps.length - 1 ? <div className="mt-2 h-full w-px bg-border" /> : null}
                    </div>
                    <div>
                      <p className={cn("text-sm font-medium", step.complete ? "text-text" : step.active ? "text-accent" : "text-text-muted")}>
                        {step.label}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </aside>

          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-text-subtle">Proof</p>
                <h2 className="mt-2 text-xl font-semibold text-text">Carrier calls, records requests, and client updates</h2>
              </div>
            </div>

            <div className="space-y-4">
              {caseItem.tasks.map((task) => (
                <AgentCard
                  key={task.id}
                  task={task}
                  transcriptPreview={transcriptPreviewByType[task.type] ?? null}
                  onRetry={busyAction === task.id ? undefined : () => void runTask(task)}
                  onOpenTranscript={openTranscriptSection}
                />
              ))}

              {caseItem.tasks.length === 0 ? (
                <div className="panel-card px-6 py-12 text-center">
                  <p className="text-base font-semibold text-text">No proof artifacts yet.</p>
                  <p className="mt-2 text-sm leading-6 text-text-muted">
                    Carrier proof, records outreach, and client updates will appear here.
                  </p>
                </div>
              ) : null}
            </div>
          </section>

          <aside className="space-y-6">
            <AttorneyGate caseItem={caseItem} readiness={readiness} onApproved={() => void refreshCase()} />

            <section className="panel-card px-6 py-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-text-subtle">
                Connected services
              </p>
              <div className="mt-5 space-y-3">
                {services.map((service) => (
                  <div key={service.name} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-muted/35 px-4 py-3">
                    <span className="text-sm font-medium text-text">{service.name}</span>
                    <StatusBadge status={service.status} />
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs leading-6 text-text-subtle">
                Integration status comes directly from the readiness endpoint. Nothing shows green unless it is LIVE.
              </p>
            </section>
          </aside>
        </div>

        {claimFactItems.length > 0 ? (
          <FactsPanel
            title="Claim facts extracted"
            subtitle="Structured fields pulled from carrier proof and the live case record."
            sourceLabel="Transcript-backed"
            items={claimFactItems}
          />
        ) : null}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
          <Timeline caseItem={caseItem} events={streamState.events} />
          <div id="case-transcripts">
            <TranscriptViewer caseItem={caseItem} />
          </div>
        </div>
      </div>
    </main>
  );
}
