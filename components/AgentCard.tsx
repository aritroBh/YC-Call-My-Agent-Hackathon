"use client";

import { CheckCircle2, Circle, Clock3, RotateCcw, XCircle } from "lucide-react";
import { useMemo } from "react";
import { formatDistanceToNow } from "date-fns";
import { StatusBadge } from "@/components/StatusBadge";

type AgentTaskCard = {
  id: string;
  title: string;
  type: string;
  status: string;
  startedAt: string | null;
  completedAt: string | null;
  extractedFacts: Record<string, unknown> | null;
  lastError?: string | null;
};

function iconForStatus(status: string) {
  if (status === "COMPLETED") {
    return <CheckCircle2 className="h-5 w-5 text-[var(--completed)]" />;
  }
  if (status === "RUNNING") {
    return <Circle className="h-5 w-5 animate-pulse text-[var(--running)]" fill="currentColor" />;
  }
  if (status === "FAILED" || status === "MANUAL_NEEDED") {
    return <XCircle className="h-5 w-5 text-[var(--failed)]" />;
  }
  if (status === "RETRY_PENDING") {
    return <RotateCcw className="h-5 w-5 text-[var(--warning)]" />;
  }
  return <Clock3 className="h-5 w-5 text-[var(--pending)]" />;
}

export function AgentCard({ task }: { task: AgentTaskCard }) {
  const elapsed = useMemo(() => {
    if (!task.startedAt) {
      return "Queued";
    }

    const end = task.completedAt ? new Date(task.completedAt) : new Date();
    return formatDistanceToNow(end, { addSuffix: false });
  }, [task.completedAt, task.startedAt]);

  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5">{iconForStatus(task.status)}</div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-[var(--text-primary)]">{task.title}</div>
            <div className="text-xs uppercase tracking-[0.18em] text-[var(--text-faint)]">
              {task.type.replaceAll("_", " ")}
            </div>
          </div>
        </div>
        <StatusBadge status={task.status} pulse={task.status === "RUNNING"} />
      </div>

      <div className="mt-4 flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span>{task.status === "RUNNING" ? `Elapsed ${elapsed}` : elapsed}</span>
        {task.status === "FAILED" || task.status === "MANUAL_NEEDED" ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
        ) : null}
      </div>

      {task.extractedFacts ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {Object.entries(task.extractedFacts).map(([key, value]) => (
            <div
              key={key}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2"
            >
              <div className="text-[10px] uppercase tracking-[0.18em] text-[var(--text-faint)]">
                {key}
              </div>
              <div className="mt-1 text-sm text-[var(--text-primary)]">
                {typeof value === "object" ? JSON.stringify(value) : String(value)}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
