import { formatDistanceToNow } from "date-fns";
import type { CaseEvent } from "@/lib/events";

export function LiveActivityFeed({ events }: { events: CaseEvent[] }) {
  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <div className="text-sm font-semibold text-[var(--text-primary)]">Live activity</div>
      <div className="mt-4 space-y-3">
        {events.length === 0 ? (
          <div className="text-sm text-[var(--text-muted)]">No streamed events yet.</div>
        ) : (
          events.map((event) => (
            <div
              key={event.id}
              className="flex items-start justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-3"
            >
              <div>
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  {event.type.replaceAll("_", " ")}
                </div>
                <div className="mt-1 text-xs text-[var(--text-muted)]">
                  {event.payload ? JSON.stringify(event.payload) : "System event"}
                </div>
              </div>
              <div className="text-xs text-[var(--text-faint)]">
                {formatDistanceToNow(new Date(event.createdAt), { addSuffix: true })}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
