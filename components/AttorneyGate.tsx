"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { CaseDetail } from "@/lib/types";

export function AttorneyGate({
  caseItem,
  onApproved
}: {
  caseItem: CaseDetail;
  onApproved?: () => void;
}) {
  const approved = Boolean(caseItem.reviewApprovedAt);
  const [busy, setBusy] = useState(false);

  async function approve() {
    setBusy(true);
    try {
      const response = await fetch(`/api/cases/${caseItem.id}`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({
          action: "approve-review"
        })
      });

      if (response.ok) {
        onApproved?.();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel-card border-emerald-500/18 bg-emerald-500/6 p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10">
          <ShieldCheck className="h-5 w-5 text-emerald-200" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-200/70">
            Attorney gate
          </p>
          <h3 className="mt-2 text-base font-semibold text-emerald-50">
            Review required before demand leaves system
          </h3>
          <p className="mt-2 text-sm leading-6 text-emerald-100/78">
            Automation stops here. Attorney approval is required before ClaimRunner promotes any packet to demand send.
          </p>
          <button
            type="button"
            onClick={approve}
            disabled={approved || busy}
            className="mt-4 inline-flex items-center rounded-full bg-emerald-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-emerald-500/40"
          >
            {approved ? "Approved" : busy ? "Approving..." : "Approve demand review"}
          </button>
        </div>
      </div>
    </section>
  );
}
