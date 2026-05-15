"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BellRing,
  FileText,
  Phone,
  Radio,
  Send,
  Waves
} from "lucide-react";
import type { CaseTask, CaseDetail as CaseDetailType } from "@/lib/types";
import { useCaseStream } from "@/hooks/useCaseStream";
import {
  formatDate,
  formatDateTime,
  getCommUpdateType,
  getInitials
} from "@/lib/ui";
import { StatusBadge } from "@/components/StatusBadge";
import { FactsPanel } from "@/components/FactsPanel";
import { TranscriptViewer } from "@/components/TranscriptViewer";
import { AttorneyGate } from "@/components/AttorneyGate";
import { LiveActivityFeed } from "@/components/LiveActivityFeed";
import { Timeline } from "@/components/Timeline";

const tabs = [
  { id: "activity", label: "Live Activity", icon: Waves },
  { id: "file", label: "Case File", icon: FileText },
  { id: "timeline", label: "Timeline", icon: BellRing },
  { id: "transcripts", label: "Transcripts", icon: Radio }
] as const;

type TabId = (typeof tabs)[number]["id"];

type CasePayload = {
  case: CaseDetailType;
};

function agentRouteForTask(task: CaseTask) {
  if (task.type === "INSURANCE_CARRIER") {
    return "/api/agents/insurance";
  }

  if (task.type === "MEDICAL_RECORDS") {
    return "/api/agents/records";
  }

  if (task.type === "CLIENT_COMMS") {
    return "/api/agents/comms";
  }

  return null;
}

export function CaseDetail({ initialCase }: { initialCase: CaseDetailType }) {
  const [caseItem, setCaseItem] = useState(initialCase);
  const [tab, setTab] = useState<TabId>("activity");
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const refreshCase = useCallback(async () => {
    const response = await fetch(`/api/cases/${initialCase.id}`, {
      cache: "no-store"
    });
    if (!response.ok) {
      return;
    }
    const payload = (await response.json()) as CasePayload;
    setCaseItem(payload.case);
  }, [initialCase.id]);

  const streamState = useCaseStream({
    caseId: initialCase.id,
    onEvent: () => {
      void refreshCase();
    },
    onPollingFallback: () => {
      void refreshCase();
    }
  });

  const transcriptPreviewByType = useMemo(() => {
    const map: Record<string, string> = {};
    [...caseItem.transcripts]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .forEach((transcript) => {
        if (!transcript.agentType || map[transcript.agentType]) {
          return;
        }

        map[transcript.agentType] = transcript.transcript.slice(0, 180);
      });
    return map;
  }, [caseItem.transcripts]);

  const reviewReady = caseItem.status === "REVIEW_READY" || Boolean(caseItem.reviewApprovedAt);

  async function runTask(task: CaseTask) {
    const path = agentRouteForTask(task);
    if (!path) {
      return;
    }

    setBusyAction(task.id);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({
          caseId: caseItem.id,
          reason: "manual_retry"
        })
      });

      if (response.ok) {
        setActionMessage(`${task.title} re-queued.`);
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
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({
          caseId: caseItem.id,
          reason: "manual_update"
        })
      });

      const payload = (await response.json()) as {
        result?: { status?: string };
      };

      if (response.ok) {
        setActionMessage(
          payload.result?.status === "no_pending_comms_task"
            ? "Latest client update already logged."
            : "Client update dispatched."
        );
        void refreshCase();
      }
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <main className="min-h-screen px-4 py-6 lg:px-8">
      <div className="mx-auto max-w-[1480px] space-y-6">
        <header className="panel-card p-5 lg:px-6">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </Link>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
                  {caseItem.clientName}
                </h1>
                <StatusBadge
                  status={caseItem.status}
                  pulse={caseItem.tasks.some((task) => task.status === "RUNNING")}
                />
              </div>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--text-muted)]">
                Mission control view for one matter. Every call, extract, packet, and approval step should be visible here without refresh theater.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/8 bg-black/20 px-3 py-1.5 text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]">
                <span
                  className={`h-2 w-2 rounded-full ${streamState.connected ? "bg-emerald-400 pulse-dot" : streamState.reconnecting ? "bg-amber-300 pulse-dot" : "bg-[var(--text-faint)]"}`}
                />
                {streamState.connected ? "Live stream" : streamState.reconnecting ? "Reconnecting" : "Polling"}
              </div>
              {caseItem.insuranceClaim?.claimNumber ? (
                <span className="rounded-full bg-amber-500/10 px-3 py-1.5 text-[10px] uppercase tracking-[0.12em] text-amber-300">
                  extracted from call transcript
                </span>
              ) : null}
              <div className="rounded-full border border-white/8 bg-black/20 px-3 py-1.5 text-xs text-[var(--text-faint)]">
                Updated {formatDateTime(caseItem.updatedAt)}
              </div>
            </div>
          </div>
        </header>

        {actionMessage ? (
          <div className="panel-elevated px-4 py-3 text-sm text-[var(--text-primary)]">
            {actionMessage}
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="space-y-4">
            <section className="panel-card p-5">
              <div className="flex items-start gap-4">
                <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-white/8 bg-[var(--bg-elevated)] text-xl font-semibold text-white">
                  {getInitials(caseItem.clientName)}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-xl font-semibold text-[var(--text-primary)]">
                    {caseItem.clientName}
                  </h2>
                  <p className="mt-2 text-sm text-[var(--text-muted)]">
                    {caseItem.phone ?? "Phone pending"}
                  </p>
                  <p className="mt-1 break-words text-sm text-[var(--text-muted)]">
                    {caseItem.email ?? "Email pending"}
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-4 text-sm">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
                    Accident
                  </p>
                  <p className="mt-2 text-[var(--text-primary)]">
                    {formatDate(caseItem.accidentDate)}
                  </p>
                  <p className="mt-1 text-[var(--text-muted)]">
                    {caseItem.accidentLocation ?? "Location pending"}
                  </p>
                  <p className="mt-2 leading-6 text-[var(--text-muted)]">
                    {caseItem.injuryDescription ?? "Injury description pending"}
                  </p>
                </div>

                <div className="panel-elevated px-4 py-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
                    Status
                  </p>
                  <div className="mt-3">
                    <StatusBadge status={caseItem.status} />
                  </div>
                  <p className="mt-3 text-sm text-[var(--text-muted)]">
                    Active agents: {caseItem.activeAgents}
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-3">
                <button
                  type="button"
                  disabled={!reviewReady}
                  onClick={() => setTab("file")}
                  className="w-full rounded-2xl border border-white/10 bg-white/3 px-4 py-3 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-white/6 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Review demand packet
                </button>
                <a
                  href={caseItem.phone ? `tel:${caseItem.phone.replace(/[^\d+]/g, "")}` : undefined}
                  className={`flex w-full items-center justify-center gap-2 rounded-2xl border border-white/10 px-4 py-3 text-sm font-semibold transition ${caseItem.phone ? "bg-white/3 text-[var(--text-primary)] hover:bg-white/6" : "cursor-not-allowed bg-white/3 text-[var(--text-faint)] opacity-60"}`}
                >
                  <Phone className="h-4 w-4" />
                  Call client
                </a>
                <button
                  type="button"
                  onClick={() => void sendUpdate()}
                  disabled={busyAction === "send-update"}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <Send className="h-4 w-4" />
                  {busyAction === "send-update" ? "Sending..." : "Send update"}
                </button>
              </div>
            </section>

            {reviewReady ? <AttorneyGate caseItem={caseItem} onApproved={refreshCase} /> : null}
          </aside>

          <section className="space-y-4">
            <nav className="panel-card flex flex-wrap gap-2 p-2">
              {tabs.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold transition ${active ? "bg-[var(--bg-elevated)] text-white" : "text-[var(--text-muted)] hover:bg-white/5 hover:text-white"}`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {tab === "activity" ? (
              <LiveActivityFeed
                tasks={caseItem.tasks}
                events={streamState.events}
                connected={streamState.connected}
                reconnecting={streamState.reconnecting}
                transcriptPreviewByType={transcriptPreviewByType}
                onRetry={(task) => void runTask(task)}
                onOpenTranscript={() => setTab("transcripts")}
              />
            ) : null}

            {tab === "file" ? (
              <div className="space-y-4">
                <FactsPanel
                  title="Insurance Claim"
                  subtitle="Carrier-side artifact set"
                  sourceLabel={caseItem.insuranceClaim?.claimNumber ? "extracted from call transcript" : undefined}
                  items={[
                    { label: "Carrier", value: caseItem.insuranceCarrier },
                    { label: "Claim number", value: caseItem.insuranceClaim?.claimNumber },
                    { label: "Adjuster", value: caseItem.insuranceClaim?.adjusterName },
                    { label: "Direct line", value: caseItem.insuranceClaim?.adjusterPhone },
                    { label: "Email", value: caseItem.insuranceClaim?.adjusterEmail },
                    { label: "Coverage", value: caseItem.insuranceClaim?.coverageConfirmed },
                    { label: "Opened time", value: caseItem.insuranceClaim?.openedAt ? formatDateTime(caseItem.insuranceClaim.openedAt) : "Pending" }
                  ]}
                />

                <section className="panel-card p-5">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
                      Medical Records
                    </p>
                    <h2 className="mt-2 text-lg font-semibold text-[var(--text-primary)]">
                      Provider follow-up
                    </h2>
                  </div>

                  <div className="mt-5 grid gap-3">
                    {caseItem.medicalRecords.map((record) => (
                      <article key={record.id} className="panel-elevated p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                              {record.providerName}
                            </h3>
                            <p className="mt-1 text-sm text-[var(--text-muted)]">
                              {record.requestStatus}
                            </p>
                          </div>
                          <StatusBadge status={record.needsManualFollowup ? "MANUAL_NEEDED" : "COMPLETED"} />
                        </div>

                        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                          {[
                            ["HIPAA auth", record.hipaaSentAt ? "Sent" : "Pending"],
                            ["Receipt", record.receivedConfirmedAt ? formatDateTime(record.receivedConfirmedAt) : "Waiting"],
                            ["ETA", record.eta ?? "Pending"],
                            ["Delivery", String(record.metadata?.deliveryMethod ?? "Phone + email")],
                            ["Follow-up", record.needsManualFollowup ? "Manual needed" : "On track"]
                          ].map(([label, value]) => (
                            <div key={label} className="rounded-2xl border border-white/6 bg-black/12 px-3 py-3">
                              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-faint)]">
                                {label}
                              </p>
                              <p className="mt-2 break-words text-sm text-[var(--text-primary)]">{value}</p>
                            </div>
                          ))}
                        </div>

                        {record.notes ? (
                          <p className="mt-4 break-words text-sm text-amber-200">{record.notes}</p>
                        ) : null}
                      </article>
                    ))}
                  </div>
                </section>

                <section className="panel-card p-5">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
                      Client Communications
                    </p>
                    <h2 className="mt-2 text-lg font-semibold text-[var(--text-primary)]">
                      Outbound update log
                    </h2>
                  </div>

                  <div className="mt-5 space-y-3">
                    {caseItem.comms.map((comm) => (
                      <article key={comm.id} className="panel-elevated p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full border border-white/8 px-3 py-1 text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]">
                              {comm.channel}
                            </span>
                            <span className="text-xs text-[var(--text-faint)]">
                              {getCommUpdateType(comm.metadata)}
                            </span>
                          </div>
                          <span className="text-xs text-[var(--text-faint)]">
                            {formatDateTime(comm.createdAt)}
                          </span>
                        </div>
                        <p className="mt-3 line-clamp-3 break-words text-sm leading-6 text-[var(--text-primary)]">
                          {comm.subject ? `${comm.subject} - ${comm.body}` : comm.body}
                        </p>
                      </article>
                    ))}
                  </div>
                </section>
              </div>
            ) : null}

            {tab === "timeline" ? (
              <Timeline caseItem={caseItem} events={streamState.events} />
            ) : null}

            {tab === "transcripts" ? <TranscriptViewer caseItem={caseItem} /> : null}
          </section>
        </div>
      </div>
    </main>
  );
}
