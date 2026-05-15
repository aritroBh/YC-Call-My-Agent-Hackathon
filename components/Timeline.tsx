import { format } from "date-fns";
import type { CaseDetail } from "@/lib/types";

export function Timeline({ caseItem }: { caseItem: CaseDetail }) {
  const items = [
    ...caseItem.transcripts.map((transcript) => ({
      id: transcript.id,
      label: transcript.summary ?? transcript.participant,
      detail: transcript.participant,
      at: transcript.createdAt
    })),
    ...caseItem.comms.map((comm) => ({
      id: comm.id,
      label: `${comm.channel} ${comm.direction.toLowerCase()}`,
      detail: comm.subject ?? comm.body,
      at: comm.createdAt
    })),
    ...caseItem.payments.map((payment) => ({
      id: payment.id,
      label: `Payment ${payment.status.toLowerCase()}`,
      detail: `${payment.currency} ${(payment.amountCents / 100).toFixed(2)}`,
      at: payment.confirmedAt ?? new Date().toISOString()
    }))
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at));

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <div className="text-sm font-semibold text-[var(--text-primary)]">Timeline</div>
      <div className="mt-4 space-y-3">
        {items.map((item) => (
          <div key={item.id} className="flex gap-3">
            <div className="mt-2 h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
            <div className="flex-1 border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm font-medium text-[var(--text-primary)]">{item.label}</div>
                <div className="text-xs text-[var(--text-faint)]">
                  {format(new Date(item.at), "MMM d, yyyy h:mm a")}
                </div>
              </div>
              <div className="mt-1 text-sm text-[var(--text-muted)]">{item.detail}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
