"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Activity, PhoneCall } from "lucide-react";
import type { DashboardCase, DashboardStats } from "@/lib/types";
import { StatusBadge } from "@/components/StatusBadge";

type CasesPayload = {
  cases: DashboardCase[];
  stats: DashboardStats;
};

export function CaseList({
  initialCases,
  initialStats
}: {
  initialCases: DashboardCase[];
  initialStats: DashboardStats;
}) {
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

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="text-xs uppercase tracking-[0.22em] text-[var(--text-faint)]">
            ClaimRunner
          </div>
          <div className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">
            One intake call. Agent swarm. Demand packet.
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-muted)]">
            <Activity className="h-4 w-4 animate-pulse text-[var(--running)]" />
            Live agents online
          </div>
          <Link
            href="/demo"
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <PhoneCall className="h-4 w-4" />
            Demo call
          </Link>
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-4">
        {[
          ["Total cases", stats.totalCases],
          ["Active agents", stats.activeAgents],
          ["Avg. time to demand", stats.avgTimeToDemand],
          ["Settled MTD", stats.settledMtd]
        ].map(([label, value]) => (
          <section
            key={label}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4"
          >
            <div className="text-xs uppercase tracking-[0.18em] text-[var(--text-faint)]">
              {label}
            </div>
            <div className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">
              {String(value)}
            </div>
          </section>
        ))}
      </div>

      <section className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-[var(--border-subtle)]">
            <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase tracking-[0.18em] text-[var(--text-faint)]">
              <tr>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Accident</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Active</th>
                <th className="px-4 py-3 font-medium">Insurance</th>
                <th className="px-4 py-3 font-medium">Last updated</th>
                <th className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {cases.map((caseItem) => {
                const running = caseItem.tasks.some((task) => task.status === "RUNNING");
                return (
                  <tr
                    key={caseItem.id}
                    className={running ? "bg-violet-500/5 transition-colors" : undefined}
                  >
                    <td className="px-4 py-4">
                      <div className="font-medium text-[var(--text-primary)]">
                        {caseItem.clientName}
                      </div>
                      <div className="text-sm text-[var(--text-muted)]">{caseItem.email}</div>
                    </td>
                    <td className="px-4 py-4 text-sm text-[var(--text-muted)]">
                      <div>{caseItem.accidentDate ? new Date(caseItem.accidentDate).toLocaleDateString() : "Unknown"}</div>
                      <div>{caseItem.accidentLocation ?? "Location pending"}</div>
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge status={caseItem.status} pulse={running} />
                    </td>
                    <td className="px-4 py-4 text-sm text-[var(--text-primary)]">
                      {caseItem.activeAgents}
                    </td>
                    <td className="px-4 py-4 text-sm text-[var(--text-muted)]">
                      <div>{caseItem.insuranceCarrier ?? "Pending"}</div>
                      <div className="text-[var(--text-primary)]">
                        {caseItem.insuranceClaim?.claimNumber ?? "No claim number yet"}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-sm text-[var(--text-muted)]">
                      {new Date(caseItem.updatedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-4">
                      <Link
                        href={`/cases/${caseItem.id}`}
                        className="inline-flex rounded-md border border-[var(--border)] px-3 py-2 text-sm text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        Open case
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
