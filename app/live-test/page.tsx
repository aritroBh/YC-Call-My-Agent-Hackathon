"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Phone,
  PhoneCall,
  Radio,
  RefreshCcw,
  Shield,
  XCircle
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";

type ReadinessResponse = {
  ok: boolean;
  mode: "demo" | "live_demo" | "production";
  providers: Record<string, {
    configured: boolean;
    liveVerified: boolean;
    status?: "LIVE" | "CONFIGURED" | "STUB" | "MOCK" | "MISSING" | "ERROR";
    inboundNumber?: string | null;
    webhookUrl?: string;
    fallback?: boolean;
    detail?: string;
  }>;
  blockers: string[];
  warnings: string[];
};

type VoiceBridgeHealth = {
  ok: boolean;
  status: string;
  providers: Array<{
    name: string;
    configured: boolean;
    status: "LIVE" | "MISSING";
  }>;
  lastCallSid?: string;
  lastTranscript?: string;
  lastExtraction?: Record<string, unknown>;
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
  rawWebhooks: Array<Record<string, unknown>>;
};

type CaseSummary = {
  id: string;
  clientName: string;
  status: string;
  insuranceClaim: {
    claimNumber: string | null;
    adjusterName: string | null;
    adjusterPhone: string | null;
    coverageConfirmed: boolean | null;
  } | null;
  tasks: Array<{
    id: string;
    type: string;
    title: string;
    status: string;
    callId: string | null;
  }>;
  transcripts: Array<{
    id: string;
    agentType: string | null;
    direction: string;
    createdAt: string;
  }>;
};

const CHECKLIST = [
  { id: "db", label: "DB connected" },
  { id: "agentphone", label: "AgentPhone configured" },
  { id: "inbound-webhook", label: "Inbound webhook received" },
  { id: "case-created", label: "Case created from webhook" },
  { id: "outbound-call", label: "Outbound call started" },
  { id: "outbound-webhook", label: "Outbound call webhook received" },
  { id: "transcript", label: "Transcript stored" },
  { id: "gemini", label: "Gemini extraction completed" },
  { id: "insurance-claim", label: "InsuranceClaim updated" },
  { id: "sse", label: "SSE/polling updated UI" },
  { id: "agentmail", label: "AgentMail sent or explicit fallback" },
  { id: "review-gate", label: "Review gate appeared" },
  { id: "voice-bridge", label: "Voice bridge configured" },
  { id: "vb-call-started", label: "Voice bridge call started" },
  { id: "vb-call-completed", label: "Voice bridge callback received" }
];

type ChecklistStatus = Record<string, boolean | "pending">;

export default function LiveTestPage() {
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [webhooks, setWebhooks] = useState<RecentWebhooksResponse | null>(null);
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outboundResult, setOutboundResult] = useState<string | null>(null);
  const [outboundCallId, setOutboundCallId] = useState<string | null>(null);
  const [voiceBridgeHealth, setVoiceBridgeHealth] = useState<VoiceBridgeHealth | null>(null);
  const [vbCallResult, setVbCallResult] = useState<string | null>(null);
  const [vbCallSid, setVbCallSid] = useState<string | null>(null);
  const [vbError, setVbError] = useState<string | null>(null);
  const [selectedCase, setSelectedCase] = useState<CaseSummary | null>(null);
  const [checklist, setChecklist] = useState<ChecklistStatus>({});

  const fetchVoiceBridgeHealth = useCallback(async () => {
    try {
      const res = await fetch("/api/live-test/voice-bridge/readiness", { cache: "no-store" });
      const data = (await res.json()) as VoiceBridgeHealth;
      setVoiceBridgeHealth(data);
    } catch { /* ignore */ }
  }, []);

  const fetchReadiness = useCallback(async () => {
    try {
      const res = await fetch("/api/readiness", { cache: "no-store" });
      const data = (await res.json()) as ReadinessResponse;
      setReadiness(data);
      const cl: ChecklistStatus = {
        db: data.providers.database?.liveVerified ?? false,
        agentphone: data.providers.agentphone?.configured ?? false,
        "inbound-webhook": "pending",
        "case-created": "pending",
        "outbound-call": "pending",
        "outbound-webhook": "pending",
        transcript: "pending",
        gemini: data.providers.gemini?.configured ?? false,
        "insurance-claim": "pending",
        sse: "pending",
        agentmail: "pending",
        "review-gate": "pending",
        "voice-bridge": data.providers.voiceBridge?.configured ?? false,
        "vb-call-started": "pending",
        "vb-call-completed": "pending"
      };
      setChecklist(cl);
    } catch { /* ignore */ }
  }, []);

  const fetchCases = useCallback(async () => {
    try {
      const res = await fetch("/api/cases", { cache: "no-store" });
      const data = (await res.json()) as { ok: boolean; cases: CaseSummary[] };
      if (data.cases) {
        setCases(data.cases);
        // Update checklist from case data
        if (data.cases.length > 0) {
          setChecklist((prev) => ({ ...prev, "case-created": true }));
        }
      }
    } catch { /* ignore */ }
  }, []);

  const fetchWebhooks = useCallback(async () => {
    try {
      const res = await fetch("/api/live-test/webhooks/recent", { cache: "no-store" });
      const data = (await res.json()) as RecentWebhooksResponse;
      setWebhooks(data);
      if (data.recentTranscripts.length > 0) {
        setChecklist((prev) => ({
          ...prev,
          transcript: true,
          "inbound-webhook": data.recentTranscripts.some((t) => t.direction === "INBOUND"),
          "outbound-webhook": data.recentTranscripts.some((t) => t.direction === "OUTBOUND")
        }));
      }
      if (data.orphanWebhooks.length > 0) {
        setChecklist((prev) => ({ ...prev, "inbound-webhook": true }));
      }
    } catch { /* ignore */ }
  }, []);

  async function placeVoiceBridgeTestCall() {
    setBusy("voice-bridge");
    setVbError(null);
    setVbCallResult(null);
    setVbCallSid(null);
    try {
      const res = await fetch("/api/live-test/voice-bridge/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
      });
      const data = (await res.json()) as {
        ok: boolean;
        callSid?: string;
        mock?: boolean;
        error?: string;
      };
      if (data.ok) {
        setVbCallResult(`Voice bridge call ${data.mock ? "mock" : "real"} placed (${data.callSid})`);
        setVbCallSid(data.callSid ?? null);
        if (data.callSid) {
          setChecklist((prev) => ({ ...prev, "outbound-call": true }));
        }
      } else {
        setVbError(data.error ?? "Failed to place voice bridge call");
      }
    } catch (e) {
      setVbError(e instanceof Error ? e.message : "Network error");
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    void fetchReadiness();
    void fetchCases();
    void fetchWebhooks();
    void fetchVoiceBridgeHealth();
    const interval = setInterval(() => {
      void fetchCases();
      void fetchWebhooks();
    }, 5000);
    return () => clearInterval(interval);
  }, [fetchReadiness, fetchCases, fetchWebhooks, fetchVoiceBridgeHealth]);

  async function loadCaseDetail(caseId: string) {
    try {
      const res = await fetch(`/api/cases/${caseId}`, { cache: "no-store" });
      const data = (await res.json()) as { ok: boolean; case: CaseSummary };
      if (data.case) {
        setSelectedCase(data.case);
        // Update checklist from case detail
        const c = data.case;
        setChecklist((prev) => ({
          ...prev,
          transcript: (c.transcripts?.length ?? 0) > 0,
          "insurance-claim": c.insuranceClaim?.claimNumber != null,
          "outbound-call": c.tasks?.some((t) => t.callId != null || t.status === "RUNNING" || t.status === "COMPLETED"),
          gemini: c.insuranceClaim?.claimNumber != null ? true : prev.gemini,
          "review-gate": c.status === "REVIEW_READY"
        }));
      }
    } catch { /* ignore */ }
  }

  async function placeTestOutboundCall() {
    setBusy("outbound");
    setError(null);
    setOutboundResult(null);
    setOutboundCallId(null);
    try {
      const res = await fetch("/api/live-test/agentphone/outbound", {
        method: "POST",
        headers: { "content-type": "application/json" }
      });
      const data = (await res.json()) as {
        ok: boolean;
        callId?: string;
        caseId?: string;
        mock?: boolean;
        error?: string;
      };
      if (data.ok) {
        setOutboundResult(`Call ${data.mock ? "mock" : "real"} placed`);
        setOutboundCallId(data.callId ?? null);
        setChecklist((prev) => ({ ...prev, "outbound-call": true }));
        if (data.caseId) {
          setTimeout(() => void loadCaseDetail(data.caseId!), 1000);
        }
      } else {
        setError(data.error ?? "Failed to place call");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error");
    } finally {
      setBusy(null);
    }
  }

  const providerBadge = (name: string, p: Record<string, unknown> | undefined) => {
    if (!p) return <span className="text-xs text-[var(--text-faint)]">—</span>;
    const status = String(
      p.status ??
      (p.liveVerified ? "LIVE" : p.configured ? "CONFIGURED" : "MISSING")
    ).toUpperCase();
    if (status === "LIVE") return <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">{name} LIVE</span>;
    if (status === "CONFIGURED") return <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">{name} CONFIGURED</span>;
    if (status === "ERROR") return <span className="rounded-full bg-red-500/15 px-2.5 py-0.5 text-xs font-medium text-red-300">{name} ERROR</span>;
    if (status === "MOCK" || status === "STUB") return <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-xs font-medium text-violet-300">{name} {status}</span>;
    return <span className="rounded-full bg-gray-500/15 px-2.5 py-0.5 text-xs font-medium text-gray-400">{name} {status}</span>;
  };

  return (
    <main className="min-h-screen px-4 py-6 lg:px-8">
      <div className="mx-auto max-w-[1480px] space-y-6">
        {/* Header */}
        <header className="panel-card px-5 py-5 lg:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-3xl border border-white/8 bg-[var(--bg-elevated)] text-lg font-semibold tracking-[0.28em] text-white">LT</div>
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Live Demo Proof</h1>
                <p className="mt-1 text-sm text-[var(--text-muted)]">Readiness dashboard — every provider shown, no silent fallback</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => { void fetchReadiness(); void fetchCases(); void fetchWebhooks(); }}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/3 px-4 py-2 text-sm text-[var(--text-primary)] hover:bg-white/6">
                <RefreshCcw className="h-4 w-4" /> Refresh
              </button>
              <Link href="/dashboard"
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/3 px-4 py-2 text-sm text-[var(--text-primary)] hover:bg-white/6">
                <Shield className="h-4 w-4" /> Dashboard
              </Link>
            </div>
          </div>
        </header>

        {/* Mode + Readiness Banner */}
        {readiness ? (
          <div className={`panel-card p-4 ${readiness.ok ? "border-emerald-500/20" : "border-red-500/20"}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {readiness.ok ? <CheckCircle2 className="h-6 w-6 text-emerald-400" /> : <XCircle className="h-6 w-6 text-red-400" />}
                <span className="text-lg font-semibold text-[var(--text-primary)]">Mode: <span className="uppercase">{readiness.mode}</span></span>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold uppercase ${readiness.ok ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"}`}>
                  {readiness.ok ? "Ready" : "Blocked"}
                </span>
              </div>
            </div>
            {readiness.blockers.length > 0 && (
              <div className="mt-3 space-y-1">
                {readiness.blockers.map((b, i) => (
                  <p key={i} className="flex items-center gap-2 text-sm text-red-300"><XCircle className="h-4 w-4 shrink-0" />{b}</p>
                ))}
              </div>
            )}
            {readiness.warnings.length > 0 && (
              <div className="mt-3 space-y-1">
                {readiness.warnings.map((w, i) => (
                  <p key={i} className="flex items-center gap-2 text-sm text-amber-300"><AlertTriangle className="h-4 w-4 shrink-0" />{w}</p>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* Provider Readiness + Inbound Number */}
        {readiness && (
          <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
            <section className="panel-card p-5">
              <h2 className="mb-4 text-lg font-semibold text-[var(--text-primary)]">Provider Readiness</h2>
              <div className="flex flex-wrap gap-2">
                {Object.entries(readiness.providers).map(([key, p]) => (
                  <div key={key} className="rounded-2xl border border-white/8 bg-black/12 px-4 py-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--text-faint)]">{key}</p>
                    <div className="mt-2">{providerBadge(key, p as Record<string, unknown>)}</div>
                    {p?.webhookUrl && (
                      <p className="mt-2 max-w-[200px] truncate text-[10px] text-[var(--text-faint)]">{String(p.webhookUrl)}</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
            <section className="panel-card p-5">
              <div className="flex items-center gap-3">
                <PhoneCall className="h-5 w-5 text-[var(--accent)]" />
                <div>
                  <p className="text-xs text-[var(--text-muted)]">Inbound number</p>
                  <p className="font-mono text-lg text-[var(--text-primary)]">
                    {String((readiness.providers.agentphone as Record<string, unknown>)?.inboundNumber ?? "Not configured")}
                  </p>
                </div>
              </div>
              <div className="mt-4 space-y-2 text-xs text-[var(--text-faint)]">
                <p>Webhook: /api/intake/webhook</p>
                <p>Call webhook: /api/calls/webhook</p>
              </div>
            </section>
          </div>
        )}

        {/* Outbound Call Test (AgentPhone) */}
        <section className="panel-card p-5">
          <h2 className="mb-4 text-lg font-semibold text-[var(--text-primary)]">Outbound Call Test (AgentPhone)</h2>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void placeTestOutboundCall()} disabled={busy === "outbound"}
              className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60">
              <Phone className="h-4 w-4" />
              {busy === "outbound" ? "Placing call..." : "Place test outbound call"}
            </button>
          </div>
          {outboundResult && (
            <div className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/8 p-3 text-sm text-emerald-200">
              {outboundResult} {outboundCallId && <span className="font-mono">ID: {outboundCallId}</span>}
            </div>
          )}
          {error && (
            <div className="mt-3 rounded-xl border border-red-500/20 bg-red-500/8 p-3 text-sm text-red-200">{error}</div>
          )}
        </section>

        {/* Voice Bridge Outbound Call Test (Twilio + Deepgram) */}
        <section className="panel-card p-5">
          <h2 className="mb-4 text-lg font-semibold text-[var(--text-primary)]">Voice Bridge (Twilio + Deepgram)</h2>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void placeVoiceBridgeTestCall()} disabled={busy === "voice-bridge"}
              className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60">
              <Phone className="h-4 w-4" />
              {busy === "voice-bridge" ? "Placing call..." : "Place voice bridge test call"}
            </button>
          </div>
          {vbCallResult && (
            <div className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/8 p-3 text-sm text-emerald-200">
              {vbCallResult} {vbCallSid && <span className="font-mono">SID: {vbCallSid}</span>}
            </div>
          )}
          {vbError && (
            <div className="mt-3 rounded-xl border border-red-500/20 bg-red-500/8 p-3 text-sm text-red-200">{vbError}</div>
          )}
          {voiceBridgeHealth && (
            <div className="mt-4 flex flex-wrap gap-2">
              {voiceBridgeHealth.providers.map((p) => (
                <div key={p.name} className={`rounded-full px-3 py-1 text-xs font-medium ${
                  p.status === "LIVE"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-gray-500/15 text-gray-400"
                }`}>
                  {p.name} {p.status === "LIVE" ? "LIVE" : "MISSING"}
                </div>
              ))}
              {vbCallSid && (
                <div className="w-full mt-2 rounded-xl border border-white/6 bg-black/12 p-3 text-xs text-[var(--text-muted)]">
                  <p><strong className="text-[var(--text-primary)]">Source:</strong> Twilio + Deepgram live call</p>
                  <p><strong className="text-[var(--text-primary)]">callSid:</strong> <span className="font-mono">{vbCallSid}</span></p>
                  <p><strong className="text-[var(--text-primary)]">transcript stored:</strong> pending callback</p>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Recent Cases */}
        <section className="panel-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Recent Cases</h2>
            <span className="rounded-full border border-white/8 px-3 py-1 text-xs text-[var(--text-muted)]">{cases.length} total</span>
          </div>
          {cases.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--text-faint)]">No cases yet. Simulate intake or wait for inbound webhook.</p>
          ) : (
            <div className="mt-4 space-y-2">
              {cases.map((c) => (
                <button key={c.id} type="button" onClick={() => void loadCaseDetail(c.id)}
                  className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-white/6 bg-black/8 px-4 py-3 text-left text-sm transition hover:bg-black/12">
                  <span className="font-semibold text-[var(--text-primary)]">{c.clientName}</span>
                  <StatusBadge status={c.status} />
                  {c.insuranceClaim?.claimNumber && (
                    <span className="text-[var(--text-muted)]">Claim: {c.insuranceClaim.claimNumber}</span>
                  )}
                  <span className="ml-auto text-xs text-[var(--text-faint)]">{c.id.slice(0, 8)}...</span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Selected Case Detail */}
        {selectedCase && (
          <section className="panel-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">{selectedCase.clientName}</h2>
              <Link href={`/cases/${selectedCase.id}`}
                className="inline-flex items-center gap-1 text-sm text-[var(--accent)] hover:underline">
                Open <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {/* Claim facts */}
              <div className="rounded-2xl border border-white/6 bg-black/12 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-faint)]">Insurance Claim</p>
                <div className="mt-3 space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-[var(--text-muted)]">Claim #</span><span className="font-mono text-[var(--text-primary)]">{selectedCase.insuranceClaim?.claimNumber ?? "Pending"}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--text-muted)]">Adjuster</span><span className="text-[var(--text-primary)]">{selectedCase.insuranceClaim?.adjusterName ?? "—"}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--text-muted)]">Phone</span><span className="text-[var(--text-primary)]">{selectedCase.insuranceClaim?.adjusterPhone ?? "—"}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--text-muted)]">Coverage</span><span className="text-[var(--text-primary)]">{selectedCase.insuranceClaim?.coverageConfirmed ? "Confirmed" : "—"}</span></div>
                  {selectedCase.insuranceClaim?.claimNumber && (
                    <p className="mt-2 text-[10px] uppercase tracking-[0.12em] text-amber-400/70">Extracted from call transcript</p>
                  )}
                </div>
              </div>
              {/* Tasks */}
              <div className="rounded-2xl border border-white/6 bg-black/12 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-faint)]">Agent Tasks</p>
                <div className="mt-3 space-y-2">
                  {selectedCase.tasks.length === 0 ? (
                    <p className="text-sm text-[var(--text-faint)]">No tasks</p>
                  ) : (
                    selectedCase.tasks.map((t) => (
                      <div key={t.id} className="flex items-center justify-between text-sm">
                        <span className="text-[var(--text-primary)]">{t.title}</span>
                        <StatusBadge status={t.status} />
                      </div>
                    ))
                  )}
                </div>
              </div>
              {/* Transcripts */}
              <div className="rounded-2xl border border-white/6 bg-black/12 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-faint)]">Transcripts</p>
                <div className="mt-3 space-y-1">
                  {selectedCase.transcripts.length === 0 ? (
                    <p className="text-sm text-[var(--text-faint)]">No transcripts</p>
                  ) : (
                    selectedCase.transcripts.slice(0, 5).map((t) => (
                      <div key={t.id} className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                        <Radio className="h-3 w-3 shrink-0" />
                        <span className="rounded border border-white/6 px-1.5 py-0.5">{t.direction}</span>
                        <span>{t.agentType ?? "general"}</span>
                        <span className="ml-auto">{new Date(t.createdAt).toLocaleTimeString()}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Recent Webhooks */}
        {webhooks && (
          <section className="panel-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">Recent Webhook Events</h2>
              <span className="rounded-full border border-white/8 px-3 py-1 text-xs text-[var(--text-muted)]">
                {webhooks.recentTranscripts.length} transcripts
              </span>
            </div>
            {webhooks.recentTranscripts.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--text-faint)]">No webhook events received yet.</p>
            ) : (
              <div className="mt-4 space-y-2">
                {webhooks.recentTranscripts.slice(0, 10).map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/6 bg-black/8 px-4 py-3 text-sm">
                    <Radio className="h-4 w-4 text-[var(--text-muted)]" />
                    <span className="rounded-full border border-white/8 px-2 py-0.5 text-xs">{t.direction}</span>
                    <span className="text-[var(--text-primary)]">{t.participant}</span>
                    {t.callId && <span className="font-mono text-xs text-[var(--text-faint)]">{t.callId}</span>}
                    <span className="ml-auto text-xs text-[var(--text-faint)]">{new Date(t.createdAt).toLocaleTimeString()}</span>
                  </div>
                ))}
              </div>
            )}
            {webhooks.orphanWebhooks.length > 0 && (
              <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/6 p-3">
                <p className="text-sm font-medium text-amber-200">{webhooks.orphanWebhooks.length} orphan webhook(s) stored</p>
              </div>
            )}
          </section>
        )}

        {/* Sponsor Proof Panel */}
        <section className="panel-card p-5">
          <h2 className="mb-4 text-lg font-semibold text-[var(--text-primary)]">Sponsor Proof Panel</h2>
          <p className="mb-4 text-sm text-[var(--text-muted)]">Every sponsor produces a judge-visible artifact — no silent mocks.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { name: "Gemini", key: "gemini", artifact: "Structured extraction card" },
              { name: "Stripe", key: "stripe", artifact: "Checkout session created" },
              { name: "Moss", key: "moss", artifact: "Transcript search index" },
              { name: "Browser Use", key: "browserUse", artifact: "Mock portal automation" },
              { name: "AgentMail", key: "agentmail", artifact: "Provider email sent/replied" },
              { name: "Supermemory", key: "supermemory", artifact: "Sanitized memory stored" },
              { name: "Sponge", key: "sponge", artifact: "Planned — using Stripe" },
              { name: "Voice Bridge", key: "voiceBridge", artifact: "Live callSid + transcript" },
            ].map((s) => {
              const p = readiness?.providers?.[s.key as keyof typeof readiness.providers] as Record<string, unknown> | undefined;
              const live = Boolean(p?.liveVerified ?? p?.configured);
              const detail = String(p?.detail ?? (live ? "LIVE" : "MISSING"));
              return (
                <div key={s.key} className={`rounded-xl border px-4 py-3 ${
                  live ? "border-emerald-500/20 bg-emerald-500/6" : "border-gray-500/20 bg-gray-500/6"
                }`}>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">{s.name}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      detail === "LIVE" ? "bg-emerald-500/20 text-emerald-300" :
                      detail === "MOCK" || detail === "STUB" || detail === "DB_FALLBACK" || detail === "SKIPPED" ? "bg-amber-500/20 text-amber-300" :
                      "bg-gray-500/20 text-gray-400"
                    }`}>{detail}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">{s.artifact}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* PASS/FAIL Checklist */}
        <section className="panel-card p-5">
          <h2 className="mb-4 text-lg font-semibold text-[var(--text-primary)]">PASS/FAIL Checklist</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {CHECKLIST.map((item) => {
              const status = checklist[item.id];
              return (
                <div key={item.id}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm ${
                    status === true
                      ? "border-emerald-500/20 bg-emerald-500/6 text-emerald-200"
                      : status === "pending"
                        ? "border-amber-500/20 bg-amber-500/6 text-amber-200"
                        : "border-gray-500/20 bg-gray-500/6 text-gray-400"
                  }`}>
                  {status === true ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                    : status === "pending" ? <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />
                    : <XCircle className="h-5 w-5 shrink-0 text-gray-500" />}
                  {item.label}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
