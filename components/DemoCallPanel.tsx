"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, PhoneCall, RefreshCcw, Shield, Sparkles, Zap } from "lucide-react";
import type { DashboardCase } from "@/lib/types";
import { DEMO_BANNER } from "@/lib/demo-content";
import { formatDate, formatShortDateTime } from "@/lib/ui";
import { StatusBadge } from "@/components/StatusBadge";
import { AgentCard } from "@/components/AgentCard";

type DemoResponse = {
  ok: boolean;
  caseId?: string;
  status?: string;
  claimNumber?: string;
  error?: string;
};

type CasesPayload = {
  cases: DashboardCase[];
};

type HealthPayload = {
  ok: boolean;
  buildSha: string;
  demoMode: boolean;
  providers: Record<string, { name: string; configured: boolean; mockFallback: boolean }>;
  warnings: string[];
};

export function DemoCallPanel({
  initialCases,
  inboundNumber
}: {
  initialCases: DashboardCase[];
  inboundNumber: string;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [latestCaseId, setLatestCaseId] = useState<string | null>(initialCases[0]?.id ?? null);
  const [cases, setCases] = useState(initialCases);
  const [animatedIds, setAnimatedIds] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/health", { cache: "no-store" })
      .then((r) => r.json() as Promise<HealthPayload>)
      .then((h) => {
        if (h.warnings.length > 0) {
          setWarnings(h.warnings);
        }
      })
      .catch(() => {});
  }, []);

  async function refreshCases() {
    try {
      const response = await fetch("/api/cases", { cache: "no-store" });
      if (!response.ok) {
        return;
      }

      const payload = (await response.json()) as CasesPayload;
      setCases((current) => {
        const currentIds = new Set(current.map((item) => item.id));
        const newIds = payload.cases
          .map((item) => item.id)
          .filter((id) => !currentIds.has(id));

        if (newIds.length > 0) {
          setAnimatedIds(newIds);
          setLatestCaseId(newIds[0]);
          setTimeout(() => {
            setAnimatedIds((existing) => existing.filter((id) => !newIds.includes(id)));
          }, 320);
        }

        return payload.cases;
      });
    } catch {
      // ignore refresh errors - no white screens
    }
  }

  useEffect(() => {
    const timer = setInterval(() => {
      void refreshCases();
    }, 5000);

    return () => clearInterval(timer);
  }, []);

  async function run(action: string) {
    setBusy(action);
    setError(null);
    try {
      const path =
        action === "reset"
          ? "/api/demo/reset"
          : action === "simulate-intake"
            ? "/api/demo/simulate-intake"
            : action === "run-full-flow"
              ? "/api/demo/run-full-flow"
              : "/api/demo/simulate-agent-complete";

      const response = await fetch(path, { method: "POST" });
      const payload = (await response.json()) as DemoResponse;
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? `Request failed (HTTP ${response.status})`);
        return;
      }
      if (payload.caseId) {
        setLatestCaseId(payload.caseId);
      }
      await refreshCases();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error");
    } finally {
      setBusy(null);
    }
  }

  const liveCount = useMemo(
    () => cases.filter((caseItem) => caseItem.tasks.some((task) => task.status === "RUNNING")).length,
    [cases]
  );

  return (
    <div className="space-y-6">
      {warnings.length > 0 ? (
        <div className="panel-card border-amber-500/20 bg-amber-500/6 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-amber-100">Provider fallback active</p>
              <ul className="mt-2 space-y-1">
                {warnings.map((w, i) => (
                  <li key={i} className="text-sm text-amber-200/80">{w}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      <section className="panel-card p-6 lg:p-8">
        <div className="flex flex-col gap-8 xl:flex-row xl:items-center xl:justify-between">
          <div className="max-w-3xl">
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 items-center justify-center rounded-[28px] border border-white/8 bg-[var(--bg-elevated)]">
                <PhoneCall className="h-10 w-10 text-[var(--accent)]" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[var(--text-faint)]">
                  Live demo
                </p>
                <h1 className="mt-2 text-4xl font-semibold tracking-tight text-[var(--text-primary)] text-balance">
                  Call this number to start a PI case
                </h1>
              </div>
            </div>

            <div className="mt-6 rounded-[24px] border border-white/8 bg-black/15 px-5 py-4">
              <p className="font-mono text-2xl text-[var(--text-primary)]">{inboundNumber}</p>
              <p className="mt-2 text-sm text-[var(--text-muted)]">{DEMO_BANNER}</p>
            </div>
          </div>

          <div className="w-full max-w-[420px] space-y-3">
            <button
              type="button"
              onClick={() => void run("run-full-flow")}
              disabled={busy !== null}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              <Zap className="h-4 w-4" />
              {busy === "run-full-flow" ? "Running full flow..." : "Run Full Flow"}
            </button>
            <button
              type="button"
              onClick={() => void run("simulate-intake")}
              disabled={busy !== null}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/3 px-5 py-3 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-white/6 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {busy === "simulate-intake" ? "Simulating..." : "Simulate intake"}
            </button>
            <button
              type="button"
              onClick={() => void run("simulate-agent-complete")}
              disabled={busy !== null}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/3 px-5 py-3 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-white/6 disabled:opacity-60"
            >
              <Shield className="h-4 w-4" />
              {busy === "simulate-agent-complete" ? "Completing..." : "Complete agents"}
            </button>
            <button
              type="button"
              onClick={() => void run("reset")}
              disabled={busy !== null}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/20 px-5 py-3 text-sm font-semibold text-red-100 transition hover:bg-red-500/10 disabled:opacity-60"
            >
              <RefreshCcw className="h-4 w-4" />
              {busy === "reset" ? "Resetting..." : "Reset demo"}
            </button>
          </div>
        </div>
      </section>

      {error ? (
        <div className="panel-card border-red-500/20 bg-red-500/6 p-4">
          <p className="text-sm font-semibold text-red-200">Error</p>
          <p className="mt-1 text-sm text-red-100/80">{error}</p>
        </div>
      ) : null}

      <section className="panel-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
              Live cases feed
            </p>
            <h2 className="mt-2 text-lg font-semibold text-[var(--text-primary)]">
              Demo case activity
            </h2>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-white/8 bg-black/15 px-3 py-1.5 text-xs text-[var(--text-muted)]">
            <span className={`h-2 w-2 rounded-full ${liveCount > 0 ? "bg-emerald-400 pulse-dot" : "bg-[var(--text-faint)]"}`} />
            {liveCount > 0 ? "Agents running" : "No active swarm"}
          </div>
        </div>

        <div className="mt-5 space-y-4">
          {cases.length === 0 ? (
            <div className="panel-elevated px-4 py-6 text-sm text-[var(--text-muted)]">
              No demo cases yet. Use &quot;Run Full Flow&quot; to see the complete pipeline or &quot;Simulate intake&quot; to create a case.
            </div>
          ) : (
            cases.map((caseItem) => (
              <article
                key={caseItem.id}
                className={`panel-elevated overflow-hidden p-5 ${animatedIds.includes(caseItem.id) ? "animate-case-enter" : ""}`}
              >
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="truncate text-xl font-semibold text-[var(--text-primary)]">
                        {caseItem.clientName}
                      </h3>
                      <StatusBadge
                        status={caseItem.status}
                        pulse={caseItem.tasks.some((task) => task.status === "RUNNING")}
                      />
                    </div>
                    <p className="mt-2 text-sm text-[var(--text-muted)]">
                      {formatDate(caseItem.accidentDate)} | {caseItem.accidentLocation ?? "Location pending"}
                    </p>
                    <p className="mt-2 text-sm text-[var(--text-muted)]">
                      Claim {caseItem.insuranceClaim?.claimNumber ?? "pending"} | Last touch {formatShortDateTime(caseItem.updatedAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    {latestCaseId === caseItem.id ? (
                      <span className="rounded-full border border-violet-500/20 bg-violet-500/10 px-3 py-1.5 text-xs uppercase tracking-[0.18em] text-violet-100">
                        Focus case
                      </span>
                    ) : null}
                    <Link
                      href={`/cases/${caseItem.id}`}
                      className="rounded-full border border-white/10 px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-white/6"
                    >
                      Open case
                    </Link>
                  </div>
                </div>

                <div className="mt-5 space-y-3">
                  {caseItem.tasks.map((task) => (
                    <AgentCard key={task.id} task={task} />
                  ))}
                </div>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
