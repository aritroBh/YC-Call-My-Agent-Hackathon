"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  ArrowUpRight,
  CheckCircle2,
  CircleDashed,
  LoaderCircle,
  RotateCcw
} from "lucide-react";
import type { CaseTask } from "@/lib/types";
import {
  formatDateTime,
  formatElapsed,
  getAgentStepLabel,
  getAgentTypeLabel,
  summarizeFactValue
} from "@/lib/ui";
import { StatusBadge } from "@/components/StatusBadge";

function iconForStatus(status: string) {
  if (status === "COMPLETED") {
    return <CheckCircle2 className="h-5 w-5 text-[var(--completed)]" />;
  }

  if (status === "RUNNING") {
    return <LoaderCircle className="h-5 w-5 animate-spin text-[var(--running)]" />;
  }

  if (status === "FAILED" || status === "MANUAL_NEEDED") {
    return <AlertOctagon className="h-5 w-5 text-[var(--failed)]" />;
  }

  return <CircleDashed className="h-5 w-5 text-[var(--pending)]" />;
}

function factEntries(facts: Record<string, unknown> | null) {
  if (!facts) {
    return [];
  }

  return Object.entries(facts).slice(0, 6);
}

export function AgentCard({
  task,
  transcriptPreview,
  onRetry,
  onOpenTranscript
}: {
  task: CaseTask;
  transcriptPreview?: string | null;
  onRetry?: () => void;
  onOpenTranscript?: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const previousStatus = useRef(task.status);
  const [showFlash, setShowFlash] = useState(false);

  useEffect(() => {
    if (task.status !== "RUNNING") {
      return;
    }

    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [task.status]);

  useEffect(() => {
    if (previousStatus.current === "RUNNING" && task.status === "COMPLETED") {
      setShowFlash(true);
      const timer = setTimeout(() => setShowFlash(false), 320);
      previousStatus.current = task.status;
      return () => clearTimeout(timer);
    }

    previousStatus.current = task.status;
    return undefined;
  }, [task.status]);

  const elapsed = useMemo(() => {
    if (!task.startedAt) {
      return "Queued";
    }

    return formatElapsed(task.startedAt, task.completedAt ?? new Date(now).toISOString());
  }, [now, task.completedAt, task.startedAt]);

  const entries = factEntries(task.extractedFacts);
  const failed = task.status === "FAILED" || task.status === "MANUAL_NEEDED";
  const running = task.status === "RUNNING";
  const completed = task.status === "COMPLETED";

  return (
    <article
      className={[
        "panel-card animate-agent-enter overflow-hidden p-5",
        running ? "border-violet-500/35 shadow-[0_0_0_1px_rgba(124,58,237,0.22)]" : "",
        failed ? "border-red-500/28" : "",
        completed ? "border-emerald-500/28" : "",
        showFlash ? "animate-complete-flash" : ""
      ].join(" ")}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-2xl border border-white/8 bg-black/20">
            {iconForStatus(task.status)}
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[var(--text-faint)]">
              {getAgentTypeLabel(task.type)}
            </p>
            <h3 className="truncate text-base font-semibold text-[var(--text-primary)]">
              {task.title}
            </h3>
            <p className="max-w-2xl text-sm text-[var(--text-muted)]">
              {running ? getAgentStepLabel(task.type) : completed ? "Artifact captured and logged." : "Waiting for dispatch or follow-up."}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-end gap-3">
          <StatusBadge status={task.status} pulse={running} />
          <div className="text-right text-xs text-[var(--text-faint)]">
            {running ? "Elapsed" : completed ? "Finished" : failed ? "Attention" : "Queue"}
            <div className="mt-1 font-mono text-sm text-[var(--text-primary)]">{elapsed}</div>
          </div>
        </div>
      </div>

      {running ? (
        <div className="mt-4 panel-elevated p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs uppercase tracking-[0.18em] text-[var(--text-faint)]">
              Live step
            </span>
            <span className="text-xs text-violet-200">streaming</span>
          </div>
          <div className="mt-2 text-sm text-[var(--text-primary)]">{getAgentStepLabel(task.type)}</div>
          {transcriptPreview ? (
            <div className="mt-3 rounded-2xl border border-violet-500/18 bg-black/15 px-3 py-3 text-sm text-violet-100/88 animate-transcript-line">
              {transcriptPreview}
            </div>
          ) : null}
        </div>
      ) : null}

      {entries.length > 0 ? (
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {entries.map(([key, value]) => (
            <div key={key} className="panel-elevated min-w-0 px-4 py-3">
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-faint)]">
                {key.replace(/([A-Z])/g, " $1").trim()}
              </p>
              <p className="mt-2 break-words text-sm text-[var(--text-primary)]">
                {summarizeFactValue(value)}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      {completed ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/6 pt-4 text-xs text-[var(--text-muted)]">
          <span>Completed {formatDateTime(task.completedAt)}</span>
          {onOpenTranscript ? (
            <button
              type="button"
              onClick={onOpenTranscript}
              className="inline-flex items-center gap-2 text-[var(--text-primary)] hover:text-white"
            >
              Transcript
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}

      {failed ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-red-500/12 pt-4">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.18em] text-red-200">Issue</p>
            <p className="mt-1 break-words text-sm text-red-100/88">
              {task.lastError ?? "Manual review required before next attempt."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-2 rounded-full border border-red-500/25 px-4 py-2 text-sm text-red-100 hover:bg-red-500/10"
              >
                <RotateCcw className="h-4 w-4" />
                Retry
              </button>
            ) : null}
            {onOpenTranscript ? (
              <button
                type="button"
                onClick={onOpenTranscript}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-sm text-[var(--text-primary)] hover:bg-white/5"
              >
                Transcript
                <ArrowUpRight className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}
