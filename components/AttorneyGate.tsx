"use client";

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

  async function approve() {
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
  }

  return (
    <section className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-300" />
        <div className="flex-1">
          <div className="text-sm font-semibold text-emerald-100">Attorney review gate</div>
          <div className="mt-1 text-sm text-emerald-200/80">
            No demand packet leaves system before attorney approval.
          </div>
        </div>
        <button
          type="button"
          onClick={approve}
          disabled={approved}
          className="rounded-md bg-emerald-500 px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {approved ? "Approved" : "Approve"}
        </button>
      </div>
    </section>
  );
}
