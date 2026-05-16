"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, PhoneCall, Play, RefreshCcw, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import type { DashboardCase, ReadinessResponse } from "@/lib/types";
import { formatDate } from "@/lib/ui";
import { StatusBadge } from "@/components/StatusBadge";
import { getAuthHeaders } from "@/lib/utils";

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

export function DemoCallPanel({
  initialCases,
  inboundNumber
}: {
  initialCases: DashboardCase[];
  inboundNumber: string;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cases, setCases] = useState(initialCases);
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);

  const refreshReadiness = useCallback(() => {
    fetch("/api/readiness", { cache: "no-store" })
      .then((response) => response.json() as Promise<ReadinessResponse>)
      .then(setReadiness)
      .catch(() => {});
  }, []);

  async function refreshCases() {
    try {
      const response = await fetch("/api/cases", { cache: "no-store", headers: getAuthHeaders() });
      if (!response.ok) {
        return;
      }

      const payload = (await response.json()) as CasesPayload;
      setCases(payload.cases);
    } catch {
      return;
    }
  }

  useEffect(() => {
    refreshReadiness();
  }, [refreshReadiness]);

  useEffect(() => {
    const timer = setInterval(() => void refreshCases(), 5000);
    return () => clearInterval(timer);
  }, []);

  async function run(action: "simulate-intake" | "run-full-flow") {
    setBusy(action);
    setError(null);
    try {
      const path = action === "simulate-intake" ? "/api/demo/simulate-intake" : "/api/demo/run-full-flow";
      const response = await fetch(path, { method: "POST", headers: getAuthHeaders() });
      const payload = (await response.json()) as DemoResponse;
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? `Request failed (HTTP ${response.status})`);
        return;
      }

      await refreshCases();
      refreshReadiness();
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Network error");
    } finally {
      setBusy(null);
    }
  }

  const latestCase = cases[0] ?? null;

  const activitySteps = useMemo(
    () => [
      {
        label: "Retainer confirmed",
        complete: Boolean(latestCase && latestCase.status !== "INTAKE_PENDING")
      },
      {
        label: "Carrier call started",
        complete: Boolean(latestCase?.tasks.some((task) => task.type === "INSURANCE_CARRIER"))
      },
      {
        label: "Transcript received",
        complete: Boolean(latestCase?.tasks.some((task) => task.type === "INSURANCE_CARRIER" && task.callId))
      },
      {
        label: "Claim number extracted",
        complete: Boolean(latestCase?.insuranceClaim?.claimNumber)
      },
      {
        label: "Attorney review ready",
        complete: latestCase?.status === "REVIEW_READY"
      }
    ],
    [latestCase]
  );

  const providers = readiness
    ? [
        { name: "AgentPhone", status: readiness.providers.agentphone.status, detail: readiness.providers.agentphone.detail },
        { name: "Gemini", status: readiness.providers.gemini.status, detail: readiness.providers.gemini.detail },
        { name: "AgentMail", status: readiness.providers.agentmail.status, detail: readiness.providers.agentmail.detail },
        { name: "Stripe", status: readiness.providers.stripe.status, detail: readiness.providers.stripe.detail },
        { name: "Supermemory", status: readiness.providers.supermemory.status, detail: readiness.providers.supermemory.detail },
        { name: "Voice bridge", status: readiness.providers.voiceBridge.status, detail: readiness.providers.voiceBridge.detail }
      ]
    : [];

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-8">
        <section className="panel-card px-8 py-8">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="space-y-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-text-subtle">
                  Demo walkthrough
                </p>
                <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-tight text-text">
                  Get the claim number and adjuster after retainer.
                </h1>
                <p className="mt-4 max-w-2xl text-base leading-7 text-text-muted">
                  ClaimRunner calls the carrier, captures the transcript, extracts the claim facts, and stops at attorney review.
                </p>
              </div>

              <div className="rounded-lg border border-border bg-surface-muted/55 px-5 py-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                  Demo intake number
                </p>
                <p className="mt-3 font-mono text-3xl font-semibold tracking-tight text-text">{inboundNumber}</p>
              </div>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => void run("run-full-flow")}
                disabled={busy !== null}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 py-4 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <Play className="h-4 w-4 fill-current" />
                {busy === "run-full-flow" ? "Starting lookup..." : "Start claim lookup"}
              </button>
              <button
                type="button"
                onClick={() => void run("simulate-intake")}
                disabled={busy !== null}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-white px-5 py-3 text-sm font-semibold text-text transition hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-55"
              >
                <Sparkles className="h-4 w-4" />
                {busy === "simulate-intake" ? "Simulating intake..." : "Simulate intake"}
              </button>
              <button
                type="button"
                onClick={refreshReadiness}
                disabled={busy !== null}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-white px-5 py-3 text-sm font-semibold text-text transition hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-55"
              >
                <RefreshCcw className="h-4 w-4" />
                Check integrations
              </button>
            </div>
          </div>
        </section>

        {error ? (
          <div className="rounded-lg border border-danger/15 bg-danger-soft px-5 py-4 text-sm text-danger">
            {error}
          </div>
        ) : null}

        <section className="panel-card overflow-hidden">
          <div className="border-b border-border bg-surface-muted/55 px-6 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                  Recent lookups
                </p>
                <h2 className="mt-1 text-xl font-semibold text-text">Claim lookup output</h2>
              </div>
              <span className="rounded-full border border-border bg-white px-3 py-1 text-xs text-text-muted">
                {cases.length} cases
              </span>
            </div>
          </div>

          {cases.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-base font-semibold text-text">No claim lookups yet.</p>
              <p className="mt-2 text-sm leading-6 text-text-muted">
                Start a demo run and ClaimRunner will show the claim number, adjuster, and attorney review state here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {cases.map((caseItem, index) => (
                <motion.article
                  key={caseItem.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.03 }}
                  className="px-6 py-5"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <p className="text-lg font-semibold text-text">{caseItem.clientName}</p>
                        <StatusBadge status={caseItem.status} />
                      </div>
                      <p className="text-sm text-text-muted">
                        {caseItem.insuranceCarrier ?? "Carrier pending"} | {formatDate(caseItem.accidentDate)}
                      </p>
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
                      <div className="flex items-end justify-start lg:justify-end">
                        <Link
                          href={`/cases/${caseItem.id}`}
                          className="inline-flex items-center gap-2 text-sm font-medium text-accent transition hover:opacity-80"
                        >
                          Open case
                          <ChevronRight className="h-4 w-4" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </motion.article>
              ))}
            </div>
          )}
        </section>
      </div>

      <aside className="space-y-6">
        <section className="panel-card px-6 py-6">
          <div className="flex items-center gap-3">
            <PhoneCall className="h-4 w-4 text-accent" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                Activity
              </p>
              <h2 className="mt-1 text-lg font-semibold text-text">Current walkthrough state</h2>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            {activitySteps.map((step, index) => (
              <div key={step.label} className="grid grid-cols-[18px_minmax(0,1fr)] gap-3">
                <div className="flex flex-col items-center">
                  <div className={step.complete ? "h-3 w-3 rounded-full bg-success" : "h-3 w-3 rounded-full bg-border-strong"} />
                  {index < activitySteps.length - 1 ? <div className="mt-2 h-full w-px bg-border" /> : null}
                </div>
                <p className={step.complete ? "text-sm font-medium text-text" : "text-sm text-text-muted"}>{step.label}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="panel-card px-6 py-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
            Integration status
          </p>
          <div className="mt-5 space-y-3">
            {providers.map((provider) => (
              <div key={provider.name} className="rounded-lg border border-border bg-surface-muted/35 px-4 py-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-text">{provider.name}</p>
                  <StatusBadge status={provider.status} />
                </div>
                {provider.detail ? <p className="mt-2 text-sm leading-6 text-text-muted">{provider.detail}</p> : null}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-info/15 bg-info-soft px-6 py-5 text-sm text-info">
          <p className="font-semibold">Attorney review</p>
          <p className="mt-2 leading-6 text-info/85">
            ClaimRunner stops after claim number and adjuster proof. Review packet approval happens on the case page.
          </p>
        </section>
      </aside>
    </div>
  );
}
