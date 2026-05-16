"use client";

import { useEffect, useMemo, useState } from "react";
import { BellRing, ClipboardList, Radio } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { CaseEvent } from "@/lib/events";
import type { CaseTask } from "@/lib/types";
import { formatDateTime } from "@/lib/ui";
import { AgentCard } from "@/components/AgentCard";
import { cn } from "@/lib/utils";

function eventSummary(event: CaseEvent) {
  if (!event.payload || Object.keys(event.payload).length === 0) {
    return "System event";
  }

  return Object.entries(event.payload)
    .slice(0, 4)
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(" | ");
}

export function LiveActivityFeed({
  tasks,
  events,
  connected,
  reconnecting,
  transcriptPreviewByType,
  onRetry,
  onOpenTranscript
}: {
  tasks: CaseTask[];
  events: CaseEvent[];
  connected: boolean;
  reconnecting: boolean;
  transcriptPreviewByType: Record<string, string>;
  onRetry?: (task: CaseTask) => void;
  onOpenTranscript?: (task: CaseTask) => void;
}) {
  const [showBanner, setShowBanner] = useState(false);
  const latestDispatchId = useMemo(
    () => [...events].reverse().find((event) => event.type === "agents_dispatched")?.id ?? null,
    [events]
  );

  useEffect(() => {
    if (!latestDispatchId) {
      return;
    }

    setShowBanner(true);
    const timer = setTimeout(() => setShowBanner(false), 3500);
    return () => clearTimeout(timer);
  }, [latestDispatchId]);

  return (
    <div className="space-y-5">
      <AnimatePresence>
        {showBanner ? (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-lg border border-accent/18 bg-accent-soft px-4 py-3 text-sm text-accent"
          >
            Claim lookup started. New proof is arriving in the case activity feed.
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {tasks.map((task) => (
            <AgentCard
              key={task.id}
              task={task}
              transcriptPreview={transcriptPreviewByType[task.type] ?? null}
              onRetry={onRetry ? () => onRetry(task) : undefined}
              onOpenTranscript={onOpenTranscript ? () => onOpenTranscript(task) : undefined}
            />
          ))}
        </div>

        <aside className="panel-card overflow-hidden">
          <div className="border-b border-border bg-surface-muted/55 px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-accent" />
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                    Case activity
                  </p>
                  <h3 className="mt-1 text-base font-semibold text-text">Recent proof events</h3>
                </div>
              </div>
              <div
                className={cn(
                  "rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em]",
                  connected ? "bg-success-soft text-success" : reconnecting ? "bg-warning-soft text-warning" : "bg-surface text-text-subtle"
                )}
              >
                {connected ? "Live" : reconnecting ? "Reconnecting" : "Idle"}
              </div>
            </div>
          </div>

          <div className="max-h-[720px] space-y-4 overflow-y-auto px-5 py-5">
            {events.length === 0 ? (
              <div className="rounded-lg border border-border bg-surface-muted/45 px-4 py-8 text-center">
                <ClipboardList className="mx-auto h-5 w-5 text-text-subtle" />
                <p className="mt-3 text-sm font-medium text-text">Waiting for case activity.</p>
                <p className="mt-1 text-sm text-text-muted">Webhook proof and workflow events will appear here.</p>
              </div>
            ) : (
              [...events]
                .reverse()
                .slice(0, 12)
                .map((event) => (
                  <article key={event.id} className="rounded-lg border border-border bg-white px-4 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-text">{event.type.replaceAll("_", " ")}</p>
                        <p className="mt-2 break-words text-sm leading-6 text-text-muted">{eventSummary(event)}</p>
                      </div>
                      <Radio className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" />
                    </div>
                    <p className="mt-3 text-xs text-text-subtle">{formatDateTime(event.createdAt)}</p>
                  </article>
                ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
