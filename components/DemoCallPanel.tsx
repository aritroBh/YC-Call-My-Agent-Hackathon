"use client";

import { useState } from "react";
import Link from "next/link";
import { DEMO_BANNER } from "@/lib/demo-content";

type DemoResponse = {
  ok: boolean;
  caseId?: string;
  message?: string;
};

export function DemoCallPanel() {
  const [busy, setBusy] = useState<string | null>(null);
  const [latestCaseId, setLatestCaseId] = useState<string | null>(null);

  async function run(action: "seed" | "reset" | "simulate-intake" | "simulate-agent-complete") {
    setBusy(action);
    try {
      const path =
        action === "seed"
          ? "/api/demo/seed"
          : action === "reset"
            ? "/api/demo/reset"
            : action === "simulate-intake"
              ? "/api/demo/simulate-intake"
              : "/api/demo/simulate-agent-complete";

      const response = await fetch(path, { method: "POST" });
      const payload = (await response.json()) as DemoResponse;
      if (payload.caseId) {
        setLatestCaseId(payload.caseId);
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
        <div className="text-xs uppercase tracking-[0.18em] text-amber-300">Demo safety</div>
        <div className="mt-2 text-lg font-semibold text-amber-100">{DEMO_BANNER}</div>
        <div className="mt-2 text-sm text-amber-100/80">
          Inbound demo number: (888) 555-0199
        </div>
      </section>

      <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4">
        <div className="text-sm font-semibold text-[var(--text-primary)]">Demo controls</div>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => run("seed")}
            className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            {busy === "seed" ? "Seeding..." : "Seed demo case"}
          </button>
          <button
            type="button"
            onClick={() => run("simulate-intake")}
            className="rounded-md border border-[var(--border)] px-4 py-2.5 text-sm text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            {busy === "simulate-intake" ? "Running..." : "Simulate intake"}
          </button>
          <button
            type="button"
            onClick={() => run("simulate-agent-complete")}
            className="rounded-md border border-[var(--border)] px-4 py-2.5 text-sm text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            {busy === "simulate-agent-complete" ? "Running..." : "Run full swarm"}
          </button>
          <button
            type="button"
            onClick={() => run("reset")}
            className="rounded-md border border-red-500/30 px-4 py-2.5 text-sm text-red-200 hover:bg-red-500/10"
          >
            {busy === "reset" ? "Resetting..." : "Reset demo"}
          </button>
        </div>

        {latestCaseId ? (
          <div className="mt-4 text-sm text-[var(--text-muted)]">
            Latest case:
            {" "}
            <Link className="text-[var(--accent)]" href={`/cases/${latestCaseId}`}>
              open case
            </Link>
          </div>
        ) : null}
      </section>
    </div>
  );
}
