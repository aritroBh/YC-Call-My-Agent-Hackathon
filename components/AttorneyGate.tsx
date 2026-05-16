"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, ChevronRight, FileCheck, Lock, ShieldCheck } from "lucide-react";
import type { CaseDetail, ReadinessResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

type ChecklistItem = {
  label: string;
  verified: boolean;
  provider?: string;
};

export function AttorneyGate({
  caseItem,
  readiness,
  onApproved
}: {
  caseItem: CaseDetail;
  readiness?: ReadinessResponse | null;
  onApproved?: () => void;
}) {
  const approved = Boolean(caseItem.reviewApprovedAt);
  const [busy, setBusy] = useState(false);

  const evidenceChecklist = useMemo<ChecklistItem[]>(
    () => [
      {
        label: "Retainer confirmed",
        verified: Boolean(caseItem.paymentConfirmedAt || caseItem.retainerSignedAt),
        provider: readiness?.providers.stripe.status
      },
      {
        label: "Carrier call transcript received",
        verified: caseItem.transcripts.some((transcript) => transcript.agentType === "INSURANCE_CARRIER"),
        provider: readiness?.providers.agentphone.status
      },
      {
        label: "Claim facts extracted",
        verified: Boolean(caseItem.insuranceClaim?.claimNumber && caseItem.insuranceClaim?.adjusterName),
        provider: readiness?.providers.gemini.status
      },
      {
        label: "Client update logged",
        verified: caseItem.comms.length > 0,
        provider: readiness?.providers.agentmail.status
      }
    ],
    [caseItem, readiness]
  );

  const blockedItems = evidenceChecklist.filter((item) => !item.verified).map((item) => item.label);
  const readyForApproval = blockedItems.length === 0;

  async function approve() {
    setBusy(true);
    try {
      const response = await fetch(`/api/cases/${caseItem.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "approve-review" })
      });
      if (response.ok) {
        onApproved?.();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel-card overflow-hidden">
      <div
        className={cn(
          "border-b px-5 py-4",
          approved
            ? "border-success/18 bg-success-soft/65"
            : readyForApproval
              ? "border-accent/18 bg-accent-soft/65"
              : "border-border bg-surface-muted/55"
        )}
      >
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-lg border",
              approved
                ? "border-success/20 bg-white text-success"
                : readyForApproval
                  ? "border-accent/20 bg-white text-accent"
                  : "border-border bg-white text-text-muted"
            )}
          >
            {approved ? <ShieldCheck className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
              Attorney review
            </p>
            <h3 className="mt-1 text-base font-semibold text-text">
              {approved ? "Review packet approved" : readyForApproval ? "Review packet ready" : "Waiting on proof"}
            </h3>
          </div>
        </div>
      </div>

      <div className="space-y-6 px-5 py-5">
        <div>
          <p className="text-sm font-semibold text-text">Evidence checklist</p>
          <p className="mt-1 text-sm leading-6 text-text-muted">
            ClaimRunner stops here until a lawyer signs off on the packet.
          </p>
        </div>

        <div className="space-y-3">
          {evidenceChecklist.map((item) => (
            <div
              key={item.label}
              className={cn(
                "flex items-start justify-between gap-3 rounded-lg border px-4 py-3",
                item.verified ? "border-success/14 bg-success-soft/45" : "border-border bg-surface-muted/45"
              )}
            >
              <div className="flex items-start gap-3">
                {item.verified ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                ) : (
                  <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-border-strong" />
                )}
                <div>
                  <p className="text-sm font-medium text-text">{item.label}</p>
                  {item.provider ? (
                    <p className="mt-1 text-xs uppercase tracking-[0.14em] text-text-subtle">
                      Provider status: {item.provider.replaceAll("_", " ")}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-border bg-surface-muted/45 px-4 py-4">
          <p className="text-sm font-semibold text-text">What is blocked</p>
          {blockedItems.length === 0 ? (
            <p className="mt-2 text-sm leading-6 text-text-muted">
              Nothing blocked. Packet is ready for attorney sign-off.
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              {blockedItems.map((item) => (
                <p key={item} className="text-sm leading-6 text-text-muted">
                  {item}
                </p>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void approve()}
          disabled={approved || busy || !readyForApproval}
          className={cn(
            "inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition",
            approved
              ? "bg-success text-white"
              : readyForApproval
                ? "bg-accent text-white hover:opacity-90"
                : "cursor-not-allowed border border-border bg-surface text-text-subtle"
          )}
        >
          {approved ? (
            <>
              <FileCheck className="h-4 w-4" />
              Review certified
            </>
          ) : busy ? (
            "Approving review packet..."
          ) : (
            <>
              Approve review packet
              <ChevronRight className="h-4 w-4" />
            </>
          )}
        </button>
      </div>
    </section>
  );
}
