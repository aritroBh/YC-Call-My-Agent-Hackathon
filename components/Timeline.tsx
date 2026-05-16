import {
  BellRing,
  ClipboardCheck,
  FileClock,
  Mail,
  PhoneCall,
  ShieldCheck
} from "lucide-react";
import type { CaseEvent } from "@/lib/events";
import type { CaseDetail } from "@/lib/types";
import { formatDateTime, getAgentTypeLabel, getCommUpdateType } from "@/lib/ui";

type TimelineItem = {
  id: string;
  title: string;
  detail: string;
  at: string;
  icon: JSX.Element;
};

function humanizeEventType(type: string) {
  return type.replaceAll("_", " ");
}

function fromEvents(events: CaseEvent[]): TimelineItem[] {
  return events.map((event) => ({
    id: `event-${event.id}`,
    title: humanizeEventType(event.type),
    detail:
      event.payload && Object.keys(event.payload).length > 0
        ? Object.entries(event.payload)
            .map(([key, value]) => `${key}: ${String(value)}`)
            .join(" | ")
        : "System event",
    at: event.createdAt,
    icon: <BellRing className="h-4 w-4 text-info" />
  }));
}

export function Timeline({
  caseItem,
  events = []
}: {
  caseItem: CaseDetail;
  events?: CaseEvent[];
}) {
  const items: TimelineItem[] = [];

  items.push({
    id: `case-${caseItem.id}`,
    title: "Matter opened",
    detail: `${caseItem.clientName} entered the claims desk`,
    at: caseItem.createdAt,
    icon: <ClipboardCheck className="h-4 w-4 text-accent" />
  });

  if (caseItem.retainerSentAt) {
    items.push({
      id: `retainer-sent-${caseItem.id}`,
      title: "Retainer sent",
      detail: "Engagement packet and payment request issued",
      at: caseItem.retainerSentAt,
      icon: <FileClock className="h-4 w-4 text-warning" />
    });
  }

  if (caseItem.retainerSignedAt || caseItem.paymentConfirmedAt) {
    items.push({
      id: `retainer-confirmed-${caseItem.id}`,
      title: "Retainer confirmed",
      detail: "Client retained and claim lookup may proceed",
      at: caseItem.paymentConfirmedAt ?? caseItem.retainerSignedAt ?? caseItem.createdAt,
      icon: <ShieldCheck className="h-4 w-4 text-success" />
    });
  }

  caseItem.tasks.forEach((task) => {
    if (task.startedAt) {
      items.push({
        id: `task-start-${task.id}`,
        title: `${getAgentTypeLabel(task.type)} started`,
        detail: task.title,
        at: task.startedAt,
        icon: <PhoneCall className="h-4 w-4 text-info" />
      });
    }

    if (task.completedAt) {
      items.push({
        id: `task-finish-${task.id}`,
        title: `${getAgentTypeLabel(task.type)} completed`,
        detail:
          task.type === "INSURANCE_CARRIER" && typeof task.extractedFacts?.claimNumber === "string"
            ? `Claim number ${task.extractedFacts.claimNumber}`
            : task.type === "MEDICAL_RECORDS" && typeof task.extractedFacts?.providerName === "string"
              ? `${task.extractedFacts.providerName} updated`
              : task.title,
        at: task.completedAt,
        icon: <ClipboardCheck className="h-4 w-4 text-success" />
      });
    }
  });

  caseItem.comms.forEach((comm) => {
    items.push({
      id: `comm-${comm.id}`,
      title: "Client update sent",
      detail: `${comm.channel} | ${getCommUpdateType(comm.metadata)}`,
      at: comm.createdAt,
      icon: <Mail className="h-4 w-4 text-info" />
    });
  });

  if (caseItem.reviewApprovedAt) {
    items.push({
      id: `review-${caseItem.id}`,
      title: "Attorney review approved",
      detail: "Review packet cleared for the next legal step",
      at: caseItem.reviewApprovedAt,
      icon: <ShieldCheck className="h-4 w-4 text-success" />
    });
  }

  const merged = [...items, ...fromEvents(events)]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .filter((item, index, array) => array.findIndex((candidate) => candidate.id === item.id) === index);

  return (
    <section className="panel-card px-6 py-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-text-subtle">
          Case activity
        </p>
        <h2 className="mt-2 text-xl font-semibold text-text">Visible chain of proof</h2>
        <p className="mt-2 text-sm leading-6 text-text-muted">
          Intake, carrier proof, records requests, client updates, and attorney approval.
        </p>
      </div>

      <div className="mt-6 space-y-4">
        {merged.map((item, index) => (
          <article key={item.id} className="grid grid-cols-[40px_minmax(0,1fr)] gap-4">
            <div className="flex flex-col items-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface-muted">
                {item.icon}
              </div>
              {index < merged.length - 1 ? <div className="mt-2 h-full w-px bg-border" /> : null}
            </div>
            <div className="panel-elevated px-4 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-text">{item.title}</h3>
                <p className="text-xs text-text-subtle">{formatDateTime(item.at)}</p>
              </div>
              <p className="mt-2 break-words text-sm leading-6 text-text-muted">{item.detail}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
