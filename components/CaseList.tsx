"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus, Radio, Rows3, Shield } from "lucide-react";
import type { DashboardCase, DashboardStats } from "@/lib/types";
import { formatDate, formatShortDateTime } from "@/lib/ui";
import { StatusBadge } from "@/components/StatusBadge";

type CasesPayload = {
  cases: DashboardCase[];
  stats: DashboardStats;
};

function useDashboardPolling(initialCases: DashboardCase[], initialStats: DashboardStats) {
  const [cases, setCases] = useState(initialCases);
  const [stats, setStats] = useState(initialStats);

  useEffect(() => {
    const timer = setInterval(async () => {
      const response = await fetch("/api/cases", { cache: "no-store" });
      if (!response.ok) {
        return;
      }

      const payload = (await response.json()) as CasesPayload;
      setCases(payload.cases);
      setStats(payload.stats);
    }, 5000);

    return () => clearInterval(timer);
  }, []);

  return { cases, stats, setCases };
}

export function CaseList({
  initialCases,
  initialStats
}: {
  initialCases: DashboardCase[];
  initialStats: DashboardStats;
}) {
  const router = useRouter();
  const { cases, stats, setCases } = useDashboardPolling(initialCases, initialStats);
  const [creating, setCreating] = useState(false);

  const liveAgents = useMemo(
    () => cases.reduce((sum, caseItem) => sum + caseItem.activeAgents, 0),
    [cases]
  );

  async function createNewCase() {
    setCreating(true);
    try {
      const response = await fetch("/api/demo/simulate-intake", { method: "POST" });
      if (!response.ok) {
        return;
      }

      const payload = (await response.json()) as { caseId?: string };
      if (payload.caseId) {
        const refresh = await fetch("/api/cases", { cache: "no-store" });
        if (refresh.ok) {
          const nextPayload = (await refresh.json()) as CasesPayload;
          setCases(nextPayload.cases);
        }
        router.push(`/cases/${payload.caseId}`);
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="panel-card px-5 py-5 lg:px-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-3xl border border-white/8 bg-[var(--bg-elevated)] text-lg font-semibold tracking-[0.28em] text-white">
              CR
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                  ClaimRunner
                </h1>
                <div className="inline-flex items-center gap-2 rounded-full border border-white/8 bg-black/20 px-3 py-1.5 text-xs uppercase tracking-[0.22em] text-[var(--text-muted)]">
                  <span className={`h-2 w-2 rounded-full ${liveAgents > 0 ? "bg-emerald-400 pulse-dot" : "bg-[var(--text-faint)]"}`} />
                  {liveAgents > 0 ? "Live" : "Standby"}
                </div>
              </div>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--text-muted)]">
                Legal operations mission control. Every automated step lands as a visible artifact, from intake to review-ready demand.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void createNewCase()}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110"
            >
              <Plus className="h-4 w-4" />
              {creating ? "Creating..." : "New Case"}
            </button>
            <Link
              href="/demo"
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/3 px-5 py-3 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-white/6"
            >
              <Shield className="h-4 w-4" />
              Demo
            </Link>
          </div>
        </div>
      </header>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total cases", value: stats.totalCases },
          { label: "Active agents", value: stats.activeAgents },
          { label: "Avg. time to demand", value: stats.avgTimeToDemand },
          { label: "Settled MTD", value: stats.settledMtd }
        ].map((item) => (
          <article key={item.label} className="panel-card p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
              {item.label}
            </p>
            <p className="mt-4 text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              {String(item.value)}
            </p>
          </article>
        ))}
      </section>

      <section className="panel-card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-white/6 px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
              Case table
            </p>
            <h2 className="mt-1 text-lg font-semibold text-[var(--text-primary)]">
              Active matters
            </h2>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-white/8 bg-black/15 px-3 py-1.5 text-xs text-[var(--text-muted)]">
            <Rows3 className="h-3.5 w-3.5" />
            {cases.length} visible
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[1120px]">
            <div className="grid grid-cols-[1.5fr_1.2fr_180px_110px_1.15fr_150px_120px] gap-4 border-b border-white/6 px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
              <span>Client</span>
              <span>Accident</span>
              <span>Status</span>
              <span>Active</span>
              <span>Insurance</span>
              <span>Last updated</span>
              <span>Actions</span>
            </div>

            <div className="divide-y divide-white/6">
              {cases.map((caseItem) => {
                const running = caseItem.tasks.some((task) => task.status === "RUNNING");
                return (
                  <button
                    key={caseItem.id}
                    type="button"
                    onClick={() => router.push(`/cases/${caseItem.id}`)}
                    className="group relative grid w-full grid-cols-[1.5fr_1.2fr_180px_110px_1.15fr_150px_120px] gap-4 px-5 py-4 text-left transition hover:bg-[var(--bg-elevated)]"
                  >
                    <span
                      className={`absolute left-0 top-3 bottom-3 w-1 rounded-r-full ${running ? "bg-violet-400 pulse-dot" : "bg-transparent"}`}
                    />

                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {caseItem.clientName}
                      </p>
                      <p className="mt-1 truncate text-sm text-[var(--text-muted)]">
                        {caseItem.email ?? caseItem.phone ?? "Contact pending"}
                      </p>
                    </div>

                    <div className="min-w-0">
                      <p className="text-sm text-[var(--text-primary)]">{formatDate(caseItem.accidentDate)}</p>
                      <p className="mt-1 truncate text-sm text-[var(--text-muted)]">
                        {caseItem.accidentLocation ?? "Location pending"}
                      </p>
                    </div>

                    <div className="flex items-center">
                      <StatusBadge status={caseItem.status} pulse={running} />
                    </div>

                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${running ? "bg-violet-400 pulse-dot" : "bg-[var(--text-faint)]"}`} />
                      <span className="text-sm text-[var(--text-primary)]">{caseItem.activeAgents}</span>
                    </div>

                    <div className="min-w-0">
                      <p className="truncate text-sm text-[var(--text-primary)]">
                        {caseItem.insuranceCarrier ?? "Carrier pending"}
                      </p>
                      <p className="mt-1 truncate text-sm text-[var(--text-muted)]">
                        {caseItem.insuranceClaim?.claimNumber ?? "No claim number"}
                      </p>
                    </div>

                    <div className="text-sm text-[var(--text-muted)]">
                      {formatShortDateTime(caseItem.updatedAt)}
                    </div>

                    <div className="flex items-center">
                      <span className="inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-2 text-sm text-[var(--text-primary)] transition group-hover:border-white/20">
                        Open
                        <ArrowRight className="h-4 w-4" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
