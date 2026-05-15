"use client";

import { useEffect, useMemo, useState } from "react";
import { Bot, Radio, Sparkles } from "lucide-react";
import type { CaseEvent } from "@/lib/events";
import type { CaseTask } from "@/lib/types";
import { formatDateTime } from "@/lib/ui";
import { AgentCard } from "@/components/AgentCard";

function eventSummary(event: CaseEvent) {
  if (!event.payload) {
    return "System event";
  }

  return Object.entries(event.payload)
    .slice(0, 3)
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
    const timer = setTimeout(() => setShowBanner(false), 3000);
    return () => clearTimeout(timer);
  }, [latestDispatchId]);

  return (
    <section className="space-y-4">
      {showBanner ? (
        <div className="panel-elevated animate-swarm-banner flex items-center gap-3 border-violet-500/25 px-4 py-3 text-sm text-violet-100">
          <Sparkles className="h-4 w-4 text-violet-300" />
          Swarm dispatched. Every artifact now lands in the timeline.
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_360px]">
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

        <aside className="panel-card h-fit p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
                Activity log
              </p>
              <h3 className="mt-2 text-base font-semibold text-[var(--text-primary)]">
                Live control channel
              </h3>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-white/8 bg-black/15 px-3 py-1.5 text-xs text-[var(--text-muted)]">
              <span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-400 pulse-dot" : reconnecting ? "bg-amber-300 pulse-dot" : "bg-[var(--text-faint)]"}`} />
              {connected ? "Live" : reconnecting ? "Reconnecting" : "Idle"}
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {events.length === 0 ? (
              <div className="panel-elevated flex items-center gap-3 px-4 py-4 text-sm text-[var(--text-muted)]">
                <Bot className="h-4 w-4 text-[var(--text-faint)]" />
                Waiting for visible agent artifacts.
              </div>
            ) : (
              [...events]
                .reverse()
                .slice(0, 8)
                .map((event, index) => (
                  <article
                    key={event.id}
                    className="panel-elevated px-4 py-4 animate-transcript-line"
                    style={{ animationDelay: `${index * 30}ms` }}
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-2xl border border-white/8 bg-black/15">
                        <Radio className="h-4 w-4 text-violet-200" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[var(--text-primary)]">
                          {event.type.replaceAll("_", " ")}
                        </p>
                        <p className="mt-1 break-words text-sm text-[var(--text-muted)]">
                          {eventSummary(event)}
                        </p>
                        <p className="mt-2 text-xs text-[var(--text-faint)]">
                          {formatDateTime(event.createdAt)}
                        </p>
                      </div>
                    </div>
                  </article>
                ))
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
