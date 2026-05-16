"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus, RefreshCcw } from "lucide-react";
import { motion } from "framer-motion";
import type { DashboardCase, DashboardStats } from "@/lib/types";
import { formatShortDateTime } from "@/lib/ui";
import { StatusBadge } from "@/components/StatusBadge";
import { cn, getAuthHeaders } from "@/lib/utils";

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

  return { cases, stats, setCases, setStats };
}

function getNextAction(caseItem: DashboardCase) {
  if (caseItem.status === "REVIEW_READY") {
    return "Approve review packet";
  }

  if (!caseItem.insuranceClaim?.claimNumber) {
    return "Call carrier";
  }

  if (caseItem.tasks.some((task) => task.status === "MANUAL_NEEDED")) {
    return "Resolve blocked proof";
  }

  if (caseItem.tasks.some((task) => task.status === "RUNNING")) {
    return "Wait for proof";
  }

  return "Open case";
}

export function CaseList({
  initialCases,
  initialStats
}: {
  initialCases: DashboardCase[];
  initialStats: DashboardStats;
}) {
  const router = useRouter();
  const { cases, stats, setCases, setStats } = useDashboardPolling(initialCases, initialStats);
  const [creating, setCreating] = useState(false);

  async function refreshSnapshot() {
    const refresh = await fetch("/api/cases", { cache: "no-store" });
    if (!refresh.ok) {
      return;
    }

    const payload = (await refresh.json()) as CasesPayload;
    setCases(payload.cases);
    setStats(payload.stats);
  }

  async function createNewCase() {
    setCreating(true);
    try {
      const response = await fetch("/api/demo/simulate-intake", { method: "POST", headers: getAuthHeaders() });
      if (!response.ok) {
        return;
      }

      const payload = (await response.json()) as { caseId?: string };
      await refreshSnapshot();
      if (payload.caseId) {
        router.push(`/cases/${payload.caseId}`);
      }
    } finally {
      setCreating(false);
    }
  }

  const metricCards = useMemo(
    () => [
      {
        label: "Claims opened",
        value: cases.length,
        note: "Retained matters in queue"
      },
      {
        label: "Adjusters found",
        value: cases.filter((caseItem) => Boolean(caseItem.insuranceClaim?.adjusterName)).length,
        note: "Carrier contacts with proof"
      },
      {
        label: "Avg. time to claim #",
        value: stats.avgTimeToDemand,
        note: "Demo operating target"
      },
      {
        label: "Needs attorney review",
        value: cases.filter((caseItem) => caseItem.status === "REVIEW_READY").length,
        note: "Packets waiting on approval"
      }
    ],
    [cases, stats.avgTimeToDemand]
  );

  return (
    <div className="space-y-8">
      <header className="panel-card px-6 py-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-text-subtle">
              Claims Desk
            </p>
            <div>
              <h1 className="text-3xl font-semibold text-text">ClaimRunner</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-text-muted">
                Post-retainer claim lookup for PI firms.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/demo"
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-text-muted transition hover:border-border-strong hover:text-text"
            >
              Demo walkthrough
            </Link>
            <Link
              href="/live-test"
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-text-muted transition hover:border-border-strong hover:text-text"
            >
              Integration status
            </Link>
            <button
              type="button"
              onClick={() => void createNewCase()}
              disabled={creating}
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55"
            >
              {creating ? <RefreshCcw className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {creating ? "Starting lookup..." : "Start claim lookup"}
            </button>
          </div>
        </div>
      </header>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {metricCards.map((item) => (
          <article key={item.label} className="panel-card px-5 py-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
              {item.label}
            </p>
            <p className="mt-3 text-3xl font-semibold tracking-tight text-text">{String(item.value)}</p>
            <p className="mt-2 text-sm text-text-muted">{item.note}</p>
          </article>
        ))}
      </section>

      <section className="panel-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-collapse text-left">
            <thead>
              <tr className="border-b border-border bg-surface-muted/55 text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                <th className="px-6 py-4">Client</th>
                <th className="px-6 py-4">Carrier</th>
                <th className="px-6 py-4">Claim #</th>
                <th className="px-6 py-4">Adjuster</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Last proof</th>
                <th className="px-6 py-4 text-right">Next action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {cases.map((caseItem, index) => (
                <motion.tr
                  key={caseItem.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.03 }}
                  onClick={() => router.push(`/cases/${caseItem.id}`)}
                  className="group cursor-pointer bg-white/0 transition hover:bg-surface-muted/35"
                >
                  <td className="px-6 py-5">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-text">{caseItem.clientName}</p>
                      <p className="text-sm text-text-muted">{caseItem.phone ?? caseItem.email ?? "No contact on file"}</p>
                    </div>
                  </td>
                  <td className="px-6 py-5 text-sm text-text-muted">
                    {caseItem.insuranceCarrier ?? "Pending carrier"}
                  </td>
                  <td className="px-6 py-5 text-sm font-medium text-text">
                    {caseItem.insuranceClaim?.claimNumber ?? "Pending"}
                  </td>
                  <td className="px-6 py-5 text-sm text-text-muted">
                    {caseItem.insuranceClaim?.adjusterName ?? "Pending"}
                  </td>
                  <td className="px-6 py-5">
                    <StatusBadge status={caseItem.status} pulse={caseItem.tasks.some((task) => task.status === "RUNNING")} />
                  </td>
                  <td className="px-6 py-5 text-sm text-text-muted">
                    {formatShortDateTime(caseItem.lastEventAt || caseItem.updatedAt)}
                  </td>
                  <td className="px-6 py-5">
                    <div className="flex justify-end">
                      <span
                        className={cn(
                          "inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text transition",
                          "group-hover:border-border-strong"
                        )}
                      >
                        {getNextAction(caseItem)}
                        <ArrowRight className="h-4 w-4 text-text-subtle" />
                      </span>
                    </div>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>

        {cases.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-base font-semibold text-text">No claim lookups yet.</p>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-text-muted">
              Start with a retained client and ClaimRunner will call the carrier for claim number and adjuster.
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
