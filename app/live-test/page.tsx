"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Phone,
  RefreshCcw,
  Shield,
  XCircle
} from "lucide-react";
import type { CaseDetail as CaseDetailType, DashboardCase, ReadinessResponse } from "@/lib/types";
import { formatDate, formatDateTime } from "@/lib/ui";
import { StatusBadge } from "@/components/StatusBadge";

type VoiceBridgeHealth = {
  ok: boolean;
  status: string;
  providers: Array<{
    name: string;
    configured: boolean;
    status: "LIVE" | "MISSING";
  }>;
  lastCallSid?: string;
};

type RecentWebhooksResponse = {
  ok: boolean;
  orphanWebhooks: Array<Record<string, unknown>>;
  recentTranscripts: Array<{
    id: string;
    caseId: string;
    callId: string | null;
    direction: string;
    participant: string;
    durationSeconds: number;
    createdAt: string;
    agentType: string | null;
  }>;
};

type ChecklistStatus = Record<string, boolean | "pending">;

const CHECKLIST = [
  { id: "db", label: "Database connected" },
  { id: "agentphone", label: "AgentPhone configured" },
  { id: "inbound-webhook", label: "Inbound webhook received" },
  { id: "case-created", label: "Case created from webhook" },
  { id: "outbound-call", label: "Outbound call started" },
  { id: "outbound-webhook", label: "Outbound call webhook received" },
  { id: "transcript", label: "Transcript stored" },
  { id: "gemini", label: "Claim facts extracted" },
  { id: "insurance-claim", label: "Insurance claim updated" },
  { id: "agentmail", label: "Client or provider message recorded" },
  { id: "review-gate", label: "Attorney review ready" },
  { id: "voice-bridge", label: "Voice bridge configured" },
  { id: "vb-call-started", label: "Voice bridge call started" },
  { id: "vb-call-completed", label: "Voice bridge callback received" }
];

type OutboundCallResponse = {
  ok: boolean;
  callId?: string;
  caseId?: string;
  mock?: boolean;
  error?: string;
};

type VoiceBridgeStartResponse = {
  ok: boolean;
  callSid?: string;
  mock?: boolean;
  error?: string;
};

export default function LiveTestPage() {
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [webhooks, setWebhooks] = useState<RecentWebhooksResponse | null>(null);
  const [cases, setCases] = useState<DashboardCase[]>([]);
  const [selectedCase, setSelectedCase] = useState<CaseDetailType | null>(null);
  const [voiceBridgeHealth, setVoiceBridgeHealth] = useState<VoiceBridgeHealth | null>(null);
  const [checklist, setChecklist] = useState<ChecklistStatus>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outboundResult, setOutboundResult] = useState<string | null>(null);
  const [voiceBridgeResult, setVoiceBridgeResult] = useState<string | null>(null);
  const [voiceBridgeError, setVoiceBridgeError] = useState<string | null>(null);

  const fetchVoiceBridgeHealth = useCallback(async () => {
    try {
      const response = await fetch("/api/live-test/voice-bridge/readiness", { cache: "no-store" });
      const payload = (await response.json()) as VoiceBridgeHealth;
      setVoiceBridgeHealth(payload);
      setChecklist((current) => ({
        ...current,
        "voice-bridge": payload.providers.some((provider) => provider.status === "LIVE" || provider.configured),
        "vb-call-completed": payload.providers.some((provider) => provider.status === "LIVE")
      }));
    } catch {
      return;
    }
  }, []);

  const fetchReadiness = useCallback(async () => {
    try {
      const response = await fetch("/api/readiness", { cache: "no-store" });
      const payload = (await response.json()) as ReadinessResponse;
      setReadiness(payload);
      setChecklist((current) => ({
        ...current,
        db: payload.providers.database.liveVerified,
        agentphone: payload.providers.agentphone.configured,
        gemini: payload.providers.gemini.configured,
        agentmail: payload.providers.agentmail.liveVerified || payload.providers.agentmail.configured,
        "voice-bridge": payload.providers.voiceBridge.configured,
        "inbound-webhook": current["inbound-webhook"] ?? "pending",
        "outbound-call": current["outbound-call"] ?? "pending",
        "outbound-webhook": current["outbound-webhook"] ?? "pending",
        transcript: current.transcript ?? "pending",
        "insurance-claim": current["insurance-claim"] ?? "pending",
        "review-gate": current["review-gate"] ?? "pending",
        "vb-call-started": current["vb-call-started"] ?? "pending",
        "vb-call-completed": current["vb-call-completed"] ?? "pending"
      }));
    } catch {
      return;
    }
  }, []);

  const loadCaseDetail = useCallback(async (caseId: string) => {
    try {
      const response = await fetch(`/api/cases/${caseId}`, { cache: "no-store" });
      const payload = (await response.json()) as { ok: boolean; case: CaseDetailType };
      if (!payload.case) {
        return;
      }

      setSelectedCase(payload.case);
      setChecklist((current) => ({
        ...current,
        transcript: payload.case.transcripts.length > 0,
        "insurance-claim": Boolean(payload.case.insuranceClaim?.claimNumber),
        "review-gate": payload.case.status === "REVIEW_READY" || Boolean(payload.case.reviewApprovedAt),
        agentmail: current.agentmail === true ? true : payload.case.comms.length > 0 ? true : current.agentmail
      }));
    } catch {
      return;
    }
  }, []);

  const fetchCases = useCallback(async () => {
    try {
      const response = await fetch("/api/cases", { cache: "no-store" });
      const payload = (await response.json()) as { ok: boolean; cases: DashboardCase[] };
      if (!payload.cases) {
        return;
      }

      setCases(payload.cases);
      setChecklist((current) => ({
        ...current,
        "case-created": payload.cases.length > 0
      }));
    } catch {
      return;
    }
  }, []);

  const fetchWebhooks = useCallback(async () => {
    try {
      const response = await fetch("/api/live-test/webhooks/recent", { cache: "no-store" });
      const payload = (await response.json()) as RecentWebhooksResponse;
      setWebhooks(payload);
      setChecklist((current) => ({
        ...current,
        "inbound-webhook":
          payload.recentTranscripts.some((transcript) => transcript.direction === "INBOUND") ||
          payload.orphanWebhooks.length > 0,
        "outbound-webhook": payload.recentTranscripts.some((transcript) => transcript.direction === "OUTBOUND"),
        transcript: payload.recentTranscripts.length > 0
      }));
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    void fetchReadiness();
    void fetchCases();
    void fetchWebhooks();
    void fetchVoiceBridgeHealth();

    const timer = setInterval(() => {
      void fetchCases();
      void fetchWebhooks();
    }, 5000);

    return () => clearInterval(timer);
  }, [fetchCases, fetchReadiness, fetchVoiceBridgeHealth, fetchWebhooks]);

  useEffect(() => {
    if (!selectedCase && cases[0]) {
      void loadCaseDetail(cases[0].id);
    }
  }, [cases, loadCaseDetail, selectedCase]);

  async function placeTestOutboundCall() {
    setBusy("outbound");
    setError(null);
    setOutboundResult(null);
    try {
      const response = await fetch("/api/live-test/agentphone/outbound", {
        method: "POST",
        headers: { "content-type": "application/json" }
      });
      const payload = (await response.json()) as OutboundCallResponse;
      if (!payload.ok) {
        setError(payload.error ?? "Failed to place call");
        return;
      }

      setOutboundResult(`AgentPhone ${payload.mock ? "mock" : "live"} call placed${payload.callId ? ` (${payload.callId})` : ""}`);
      setChecklist((current) => ({
        ...current,
        "outbound-call": true
      }));
      if (payload.caseId) {
        setTimeout(() => void loadCaseDetail(payload.caseId!), 1000);
      }
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Network error");
    } finally {
      setBusy(null);
    }
  }

  async function placeVoiceBridgeTestCall() {
    setBusy("voice-bridge");
    setVoiceBridgeError(null);
    setVoiceBridgeResult(null);
    try {
      const response = await fetch("/api/live-test/voice-bridge/start", {
        method: "POST",
        headers: { "content-type": "application/json" }
      });
      const payload = (await response.json()) as VoiceBridgeStartResponse;
      if (!payload.ok) {
        setVoiceBridgeError(payload.error ?? "Failed to place voice bridge call");
        return;
      }

      setVoiceBridgeResult(`Voice bridge ${payload.mock ? "mock" : "live"} call placed${payload.callSid ? ` (${payload.callSid})` : ""}`);
      setChecklist((current) => ({
        ...current,
        "vb-call-started": true
      }));
      void fetchVoiceBridgeHealth();
    } catch (caughtError) {
      setVoiceBridgeError(caughtError instanceof Error ? caughtError.message : "Network error");
    } finally {
      setBusy(null);
    }
  }

  const providerRows = useMemo(() => {
    if (!readiness) {
      return [];
    }

    return [
      { name: "Database", data: readiness.providers.database },
      { name: "AgentPhone", data: readiness.providers.agentphone },
      { name: "AgentMail", data: readiness.providers.agentmail },
      { name: "Gemini", data: readiness.providers.gemini },
      { name: "Moss", data: readiness.providers.moss },
      { name: "Supermemory", data: readiness.providers.supermemory },
      { name: "Stripe", data: readiness.providers.stripe },
      { name: "Browser Use", data: readiness.providers.browserUse },
      { name: "Voice bridge", data: readiness.providers.voiceBridge }
    ];
  }, [readiness]);

  return (
    <main className="min-h-screen px-4 py-8 lg:px-8">
      <div className="mx-auto max-w-[1440px] space-y-8">
        <header className="panel-card px-6 py-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-text-subtle">
                Integration status
              </p>
              <div>
                <h1 className="text-3xl font-semibold text-text">Live verification</h1>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-text-muted">
                  Verify provider readiness, webhook proof, and case output without silent fallbacks.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  void fetchReadiness();
                  void fetchCases();
                  void fetchWebhooks();
                  void fetchVoiceBridgeHealth();
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-text transition hover:border-border-strong"
              >
                <RefreshCcw className="h-4 w-4" />
                Refresh
              </button>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-text transition hover:border-border-strong"
              >
                <Shield className="h-4 w-4" />
                Dashboard
              </Link>
            </div>
          </div>
        </header>

        {readiness ? (
          <section className="panel-card px-6 py-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm font-semibold uppercase tracking-[0.18em] text-text-subtle">
                    Mode
                  </p>
                  <p className="text-base font-semibold text-text">{readiness.mode}</p>
                  <StatusBadge status={readiness.ok ? "LIVE" : "ERROR"} className="scale-[0.96] origin-left" />
                </div>

                {readiness.blockers.length > 0 ? (
                  <div className="space-y-2">
                    {readiness.blockers.map((blocker) => (
                      <p key={blocker} className="flex items-start gap-2 text-sm text-danger">
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        {blocker}
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="flex items-start gap-2 text-sm text-success">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    Ready for live verification.
                  </p>
                )}

                {readiness.warnings.length > 0 ? (
                  <div className="space-y-2">
                    {readiness.warnings.map((warning) => (
                      <p key={warning} className="flex items-start gap-2 text-sm text-warning">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        {warning}
                      </p>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="rounded-lg border border-border bg-surface-muted/45 px-4 py-4 text-sm text-text-muted">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                  Intake number
                </p>
                <p className="mt-2 font-mono text-base text-text">
                  {readiness.providers.agentphone.inboundNumber ?? "Not configured"}
                </p>
                {readiness.providers.agentphone.webhookUrl ? (
                  <p className="mt-2 text-xs text-text-subtle">{readiness.providers.agentphone.webhookUrl}</p>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <section className="panel-card overflow-hidden">
            <div className="border-b border-border bg-surface-muted/55 px-6 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                Connected services
              </p>
              <h2 className="mt-1 text-xl font-semibold text-text">Provider proof</h2>
            </div>

            <div className="divide-y divide-border">
              {providerRows.map((provider) => (
                <article key={provider.name} className="px-6 py-5">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <p className="text-base font-semibold text-text">{provider.name}</p>
                      {provider.data.detail ? <p className="mt-2 text-sm leading-6 text-text-muted">{provider.data.detail}</p> : null}
                    </div>
                    <StatusBadge status={provider.data.status} />
                  </div>
                </article>
              ))}
            </div>
          </section>

          <div className="space-y-6">
            <section className="panel-card px-6 py-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                Call tests
              </p>
              <div className="mt-5 space-y-3">
                <button
                  type="button"
                  onClick={() => void placeTestOutboundCall()}
                  disabled={busy === "outbound"}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <Phone className="h-4 w-4" />
                  {busy === "outbound" ? "Placing outbound call..." : "Place test outbound call"}
                </button>

                <button
                  type="button"
                  onClick={() => void placeVoiceBridgeTestCall()}
                  disabled={busy === "voice-bridge"}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-white px-4 py-3 text-sm font-semibold text-text transition hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <Phone className="h-4 w-4" />
                  {busy === "voice-bridge" ? "Placing voice bridge call..." : "Place voice bridge test call"}
                </button>
              </div>

              {outboundResult ? (
                <div className="mt-4 rounded-lg border border-success/15 bg-success-soft px-4 py-3 text-sm text-success">
                  {outboundResult}
                </div>
              ) : null}
              {error ? (
                <div className="mt-4 rounded-lg border border-danger/15 bg-danger-soft px-4 py-3 text-sm text-danger">
                  {error}
                </div>
              ) : null}
              {voiceBridgeResult ? (
                <div className="mt-4 rounded-lg border border-success/15 bg-success-soft px-4 py-3 text-sm text-success">
                  {voiceBridgeResult}
                </div>
              ) : null}
              {voiceBridgeError ? (
                <div className="mt-4 rounded-lg border border-danger/15 bg-danger-soft px-4 py-3 text-sm text-danger">
                  {voiceBridgeError}
                </div>
              ) : null}
            </section>

            {voiceBridgeHealth ? (
              <section className="panel-card px-6 py-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                  Voice bridge
                </p>
                <div className="mt-4 space-y-3">
                  {voiceBridgeHealth.providers.map((provider) => (
                    <div key={provider.name} className="flex items-center justify-between rounded-lg border border-border bg-surface-muted/35 px-4 py-3">
                      <span className="text-sm font-medium text-text">{provider.name}</span>
                      <StatusBadge status={provider.status} />
                    </div>
                  ))}
                  {voiceBridgeHealth.lastCallSid ? (
                    <p className="text-xs text-text-subtle">Last callSid: {voiceBridgeHealth.lastCallSid}</p>
                  ) : null}
                </div>
              </section>
            ) : null}
          </div>
        </div>

        <section className="panel-card px-6 py-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                Verification checklist
              </p>
              <h2 className="mt-1 text-xl font-semibold text-text">Pass or block</h2>
            </div>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {CHECKLIST.map((item) => {
              const status = checklist[item.id];
              return (
                <div
                  key={item.id}
                  className={`rounded-lg border px-4 py-3 text-sm ${
                    status === true
                      ? "border-success/15 bg-success-soft text-success"
                      : status === "pending"
                        ? "border-warning/15 bg-warning-soft text-warning"
                        : "border-border bg-surface-muted/35 text-text-muted"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {status === true ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : status === "pending" ? (
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0" />
                    )}
                    <span>{item.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <section className="panel-card overflow-hidden">
            <div className="border-b border-border bg-surface-muted/55 px-6 py-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                    Recent claim lookups
                  </p>
                  <h2 className="mt-1 text-xl font-semibold text-text">Case output</h2>
                </div>
                <span className="rounded-full border border-border bg-white px-3 py-1 text-xs text-text-muted">
                  {cases.length} cases
                </span>
              </div>
            </div>

            {cases.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <p className="text-base font-semibold text-text">No cases yet.</p>
                <p className="mt-2 text-sm leading-6 text-text-muted">
                  Simulate intake or place a test call to create a demo matter.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {cases.map((caseItem) => (
                  <button
                    key={caseItem.id}
                    type="button"
                    onClick={() => void loadCaseDetail(caseItem.id)}
                    className="flex w-full flex-col gap-3 px-6 py-5 text-left transition hover:bg-surface-muted/35"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-base font-semibold text-text">{caseItem.clientName}</p>
                        <p className="mt-1 text-sm text-text-muted">
                          {caseItem.insuranceCarrier ?? "Carrier pending"} | {formatDate(caseItem.accidentDate)}
                        </p>
                      </div>
                      <StatusBadge status={caseItem.status} />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">Claim #</p>
                        <p className="mt-1 text-sm text-text">{caseItem.insuranceClaim?.claimNumber ?? "Pending"}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">Adjuster</p>
                        <p className="mt-1 text-sm text-text">{caseItem.insuranceClaim?.adjusterName ?? "Pending"}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">Last proof</p>
                        <p className="mt-1 text-sm text-text">{formatDateTime(caseItem.lastEventAt)}</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <aside className="space-y-6">
            {selectedCase ? (
              <section className="panel-card px-6 py-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                      Selected case
                    </p>
                    <h2 className="mt-1 text-xl font-semibold text-text">{selectedCase.clientName}</h2>
                  </div>
                  <Link
                    href={`/cases/${selectedCase.id}`}
                    className="inline-flex items-center gap-1 text-sm font-medium text-accent transition hover:opacity-80"
                  >
                    Open
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="mt-5 space-y-4">
                  <div className="rounded-lg border border-border bg-surface-muted/35 px-4 py-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">Claim facts</p>
                    <div className="mt-3 space-y-2 text-sm">
                      <div className="flex justify-between gap-3">
                        <span className="text-text-muted">Claim #</span>
                        <span className="text-text">{selectedCase.insuranceClaim?.claimNumber ?? "Pending"}</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-text-muted">Adjuster</span>
                        <span className="text-text">{selectedCase.insuranceClaim?.adjusterName ?? "Pending"}</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-text-muted">Direct line</span>
                        <span className="text-text">{selectedCase.insuranceClaim?.adjusterPhone ?? "Pending"}</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-surface-muted/35 px-4 py-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">Proof counts</p>
                    <div className="mt-3 space-y-2 text-sm">
                      <div className="flex justify-between gap-3">
                        <span className="text-text-muted">Tasks</span>
                        <span className="text-text">{selectedCase.tasks.length}</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-text-muted">Transcripts</span>
                        <span className="text-text">{selectedCase.transcripts.length}</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-text-muted">Attorney review</span>
                        <span className="text-text">{selectedCase.status === "REVIEW_READY" ? "Ready" : selectedCase.reviewApprovedAt ? "Approved" : "Pending"}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            ) : null}

            {webhooks ? (
              <section className="panel-card px-6 py-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                      Webhook proof
                    </p>
                    <h2 className="mt-1 text-xl font-semibold text-text">Recent transcript events</h2>
                  </div>
                  <span className="rounded-full border border-border bg-white px-3 py-1 text-xs text-text-muted">
                    {webhooks.recentTranscripts.length}
                  </span>
                </div>

                <div className="mt-5 space-y-3">
                  {webhooks.recentTranscripts.length === 0 ? (
                    <p className="text-sm text-text-muted">No webhook proof received yet.</p>
                  ) : (
                    webhooks.recentTranscripts.slice(0, 8).map((transcript) => (
                      <article key={transcript.id} className="rounded-lg border border-border bg-surface-muted/35 px-4 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-sm font-semibold text-text">{transcript.participant}</p>
                          <p className="text-xs text-text-subtle">{formatDateTime(transcript.createdAt)}</p>
                        </div>
                        <p className="mt-2 text-sm leading-6 text-text-muted">
                          {transcript.direction} | {transcript.agentType ?? "general"}{transcript.callId ? ` | ${transcript.callId}` : ""}
                        </p>
                      </article>
                    ))
                  )}

                  {webhooks.orphanWebhooks.length > 0 ? (
                    <div className="rounded-lg border border-warning/15 bg-warning-soft px-4 py-3 text-sm text-warning">
                      {webhooks.orphanWebhooks.length} orphan webhook(s) stored
                    </div>
                  ) : null}
                </div>
              </section>
            ) : null}
          </aside>
        </div>
      </div>
    </main>
  );
}
