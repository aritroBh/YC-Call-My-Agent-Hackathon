import {
  BadgeCheck,
  BellRing,
  Bot,
  FileClock,
  FilePlus2,
  Mail,
  PhoneIncoming,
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

function fromEvents(events: CaseEvent[]): TimelineItem[] {
  return events.map((event) => ({
    id: `event-${event.id}`,
    title: event.type.replaceAll("_", " "),
    detail:
      event.payload && Object.keys(event.payload).length > 0
        ? Object.entries(event.payload)
            .map(([key, value]) => `${key}: ${String(value)}`)
            .join(" | ")
        : "System event",
    at: event.createdAt,
    icon: <BellRing className="h-4 w-4 text-violet-200" />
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

  const inbound = caseItem.transcripts.find((transcript) => transcript.direction === "INBOUND");
  if (inbound) {
    items.push({
      id: `inbound-${inbound.id}`,
      title: "Client called inbound line",
      detail: inbound.summary ?? inbound.participant,
      at: inbound.createdAt,
      icon: <PhoneIncoming className="h-4 w-4 text-indigo-200" />
    });
  }

  items.push({
    id: `case-${caseItem.id}`,
    title: "Case created",
    detail: `${caseItem.clientName} case opened in mission control`,
    at: caseItem.createdAt,
    icon: <FilePlus2 className="h-4 w-4 text-white" />
  });

  items.push({
    id: `intake-${caseItem.id}`,
    title: "Intake completed",
    detail: `${caseItem.accidentLocation ?? "Location pending"} | ${caseItem.injuryDescription ?? "Injury detail pending"}`,
    at: caseItem.createdAt,
    icon: <BadgeCheck className="h-4 w-4 text-sky-200" />
  });

  if (caseItem.retainerSentAt) {
    items.push({
      id: `retainer-sent-${caseItem.id}`,
      title: "Retainer sent",
      detail: "Engagement packet created and payment link issued",
      at: caseItem.retainerSentAt,
      icon: <FileClock className="h-4 w-4 text-amber-200" />
    });
  }

  if (caseItem.retainerSignedAt || caseItem.paymentConfirmedAt) {
    items.push({
      id: `retainer-signed-${caseItem.id}`,
      title: "Retainer signed",
      detail: "Payment confirmed and client engagement activated",
      at: caseItem.paymentConfirmedAt ?? caseItem.retainerSignedAt ?? caseItem.createdAt,
      icon: <ShieldCheck className="h-4 w-4 text-violet-200" />
    });
  }

  if (caseItem.dispatchStartedAt) {
    items.push({
      id: `dispatch-${caseItem.id}`,
      title: "Agents dispatched",
      detail: "Insurance, records, and client comms moved into active queue",
      at: caseItem.dispatchStartedAt,
      icon: <Bot className="h-4 w-4 text-violet-200" />
    });
  }

  caseItem.tasks.forEach((task) => {
    if (task.startedAt) {
      items.push({
        id: `task-start-${task.id}`,
        title: `${getAgentTypeLabel(task.type)} agent started`,
        detail: task.title,
        at: task.startedAt,
        icon: <Bot className="h-4 w-4 text-violet-200" />
      });
    }

    if (task.completedAt && task.type === "INSURANCE_CARRIER") {
      items.push({
        id: `claim-${task.id}`,
        title: "Claim extracted",
        detail:
          typeof task.extractedFacts?.claimNumber === "string"
            ? `Claim number ${task.extractedFacts.claimNumber}`
            : "Insurance facts captured",
        at: task.completedAt,
        icon: <BadgeCheck className="h-4 w-4 text-emerald-200" />
      });
    }
  });

  caseItem.medicalRecords.forEach((record) => {
    if (record.hipaaSentAt) {
      items.push({
        id: `hipaa-${record.id}`,
        title: "HIPAA sent",
        detail: `${record.providerName} received authorization packet`,
        at: record.hipaaSentAt,
        icon: <Mail className="h-4 w-4 text-amber-200" />
      });
    }

    if (record.eta) {
      items.push({
        id: `eta-${record.id}`,
        title: "Records ETA logged",
        detail: `${record.providerName} | ${record.eta}`,
        at: record.updatedAt,
        icon: <FileClock className="h-4 w-4 text-amber-200" />
      });
    }
  });

  caseItem.comms.forEach((comm) => {
    items.push({
      id: `comm-${comm.id}`,
      title: "Client update sent",
      detail: `${comm.channel} | ${getCommUpdateType(comm.metadata)}`,
      at: comm.createdAt,
      icon: <Mail className="h-4 w-4 text-indigo-200" />
    });
  });

  if (caseItem.reviewApprovedAt) {
    items.push({
      id: `review-${caseItem.id}`,
      title: "Attorney review approved",
      detail: "Demand promotion gate cleared",
      at: caseItem.reviewApprovedAt,
      icon: <ShieldCheck className="h-4 w-4 text-emerald-200" />
    });
  }

  const merged = [...items, ...fromEvents(events)]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .filter((item, index, array) => array.findIndex((candidate) => candidate.id === item.id) === index);

  return (
    <section className="panel-card p-5">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
          Timeline
        </p>
        <h2 className="mt-2 text-lg font-semibold text-[var(--text-primary)]">
          Visible chain of custody
        </h2>
      </div>

      <div className="mt-5 space-y-4">
        {merged.map((item) => (
          <article key={item.id} className="grid grid-cols-[20px_minmax(0,1fr)] gap-4">
            <div className="flex flex-col items-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/8 bg-black/18">
                {item.icon}
              </div>
              <div className="mt-2 h-full w-px bg-white/8" />
            </div>
            <div className="panel-elevated p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</h3>
                <p className="text-xs text-[var(--text-faint)]">{formatDateTime(item.at)}</p>
              </div>
              <p className="mt-2 break-words text-sm leading-6 text-[var(--text-muted)]">
                {item.detail}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
