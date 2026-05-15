"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { BellRing, FileText, Shield, Waves } from "lucide-react";
import type { CaseEvent } from "@/lib/events";
import type { CaseDetail as CaseDetailType } from "@/lib/types";
import { useCaseStream } from "@/hooks/useCaseStream";
import { StatusBadge } from "@/components/StatusBadge";
import { AgentCard } from "@/components/AgentCard";
import { FactsPanel } from "@/components/FactsPanel";
import { TranscriptViewer } from "@/components/TranscriptViewer";
import { AttorneyGate } from "@/components/AttorneyGate";
import { LiveActivityFeed } from "@/components/LiveActivityFeed";
import { Timeline } from "@/components/Timeline";

const tabs = [
  { id: "activity", label: "Live Activity", icon: Waves },
  { id: "file", label: "Case File", icon: FileText },
  { id: "timeline", label: "Timeline", icon: BellRing },
  { id: "transcripts", label: "Transcripts", icon: Shield }
] as const;

type TabId = (typeof tabs)[number]["id"];

export function CaseDetail({ initialCase }: { initialCase: CaseDetailType }) {
  const [caseItem, setCaseItem] = useState(initialCase);
  const [tab, setTab] = useState<TabId>("activity");
  const [events, setEvents] = useState<CaseEvent[]>([]);

  const refreshCase = useCallback(async () => {
    const response = await fetch(`/api/cases/${initialCase.id}`, {
      cache: "no-store"
    });
    if (!response.ok) {
      return;
    }
    const payload = (await response.json()) as { case: CaseDetailType };
    setCaseItem(payload.case);
  }, [initialCase.id]);

  const streamState = useCaseStream({
    caseId: initialCase.id,
    onEvent: (event) => {
      setEvents((current) => [event, ...current].slice(0, 10));
      void refreshCase();
    },
    onPollingFallback: () => {
      void refreshCase();
    }
  });

  const sidebarFacts = useMemo(
    () => ({
      Client: caseItem.clientName,
      Phone: caseItem.phone ?? "Pending",
      Email: caseItem.email ?? "Pending",
      Accident:
        caseItem.accidentDate && caseItem.accidentLocation
          ? `${new Date(caseItem.accidentDate).toLocaleDateString()} · ${caseItem.accidentLocation}`
          : caseItem.accidentLocation ?? "Pending",
      Insurance: caseItem.insuranceCarrier ?? "Pending"
    }),
    [caseItem]
  );

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] px-4 py-6 lg:px-8">
      <div className="mx-auto max-w-[1440px] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs uppercase tracking-[0.18em] text-[var(--text-faint)]">
              ClaimRunner Mission Control
            </div>
            <div className="mt-1 flex items-center gap-3">
              <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
                {caseItem.clientName}
              </h1>
              <StatusBadge status={caseItem.status} />
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm text-[var(--text-muted)]">
            <span
              className={
                streamState.connected
                  ? "inline-flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-200"
                  : "inline-flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2"
              }
            >
              <span
                className={
                  streamState.connected
                    ? "h-2.5 w-2.5 rounded-full bg-emerald-400"
                    : "h-2.5 w-2.5 rounded-full bg-[var(--text-faint)]"
                }
              />
              {streamState.connected ? "Live stream connected" : "Polling fallback"}
            </span>
            <Link
              href="/dashboard"
              className="rounded-md border border-[var(--border)] px-3 py-2 text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              Back to dashboard
            </Link>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="space-y-4">
            <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4">
              <div className="text-xs uppercase tracking-[0.18em] text-[var(--text-faint)]">
                Case summary
              </div>
              <div className="mt-4 space-y-3">
                {Object.entries(sidebarFacts).map(([label, value]) => (
                  <div key={label}>
                    <div className="text-[10px] uppercase tracking-[0.18em] text-[var(--text-faint)]">
                      {label}
                    </div>
                    <div className="mt-1 text-sm text-[var(--text-primary)]">{value}</div>
                  </div>
                ))}
              </div>
            </section>

            {caseItem.status === "REVIEW_READY" || caseItem.reviewApprovedAt ? (
              <AttorneyGate caseItem={caseItem} onApproved={refreshCase} />
            ) : null}
          </aside>

          <main className="space-y-4">
            <nav className="flex flex-wrap gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-2">
              {tabs.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={
                      active
                        ? "inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white"
                        : "inline-flex items-center gap-2 rounded-md px-4 py-2.5 text-sm text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    }
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {tab === "activity" ? (
              <div className="grid gap-4 xl:grid-cols-[1.3fr_0.7fr]">
                <section className="space-y-4">
                  {caseItem.tasks.map((task) => (
                    <AgentCard key={task.id} task={task} />
                  ))}
                </section>
                <LiveActivityFeed events={events} />
              </div>
            ) : null}

            {tab === "file" ? (
              <div className="space-y-4">
                <FactsPanel
                  title="Insurance claim"
                  facts={{
                    carrier: caseItem.insuranceCarrier ?? "Pending",
                    claimNumber: caseItem.insuranceClaim?.claimNumber ?? "Pending",
                    adjusterName: caseItem.insuranceClaim?.adjusterName ?? "Pending",
                    adjusterPhone: caseItem.insuranceClaim?.adjusterPhone ?? "Pending",
                    coverageConfirmed:
                      caseItem.insuranceClaim?.coverageConfirmed ?? "Pending review"
                  }}
                />

                <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4">
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    Medical records
                  </div>
                  <div className="mt-4 grid gap-3">
                    {caseItem.medicalRecords.map((record) => (
                      <div
                        key={record.id}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="text-sm font-medium text-[var(--text-primary)]">
                            {record.providerName}
                          </div>
                          <StatusBadge
                            status={record.needsManualFollowup ? "MANUAL_NEEDED" : "COMPLETED"}
                          />
                        </div>
                        <div className="mt-2 text-sm text-[var(--text-muted)]">
                          {record.requestStatus}
                          {record.eta ? ` · ETA ${record.eta}` : ""}
                        </div>
                        {record.notes ? (
                          <div className="mt-1 text-xs text-[var(--warning)]">{record.notes}</div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4">
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    Client communications
                  </div>
                  <div className="mt-4 space-y-3">
                    {caseItem.comms.map((comm) => (
                      <div
                        key={comm.id}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="text-sm font-medium text-[var(--text-primary)]">
                            {comm.channel}
                          </div>
                          <StatusBadge status={comm.status} />
                        </div>
                        {comm.subject ? (
                          <div className="mt-1 text-sm text-[var(--text-primary)]">
                            {comm.subject}
                          </div>
                        ) : null}
                        <div className="mt-2 text-sm text-[var(--text-muted)]">{comm.body}</div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            ) : null}

            {tab === "timeline" ? <Timeline caseItem={caseItem} /> : null}

            {tab === "transcripts" ? <TranscriptViewer caseItem={caseItem} /> : null}
          </main>
        </div>
      </div>
    </div>
  );
}
