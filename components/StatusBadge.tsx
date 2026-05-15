import clsx from "clsx";

const styles: Record<string, string> = {
  INTAKE_PENDING: "bg-slate-500/10 text-slate-300 border-slate-500/30",
  INTAKE_COMPLETE: "bg-sky-500/10 text-sky-300 border-sky-500/30",
  INTAKE_REVIEW_NEEDED: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  RETAINER_SENT: "bg-sky-500/10 text-sky-300 border-sky-500/30",
  RETAINER_SIGNED: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  AGENTS_DISPATCHED: "bg-violet-500/10 text-violet-300 border-violet-500/30",
  RECORDS_PENDING: "bg-violet-500/10 text-violet-300 border-violet-500/30",
  REVIEW_READY: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  DEMAND_SENT: "bg-indigo-500/10 text-indigo-300 border-indigo-500/30",
  SETTLED: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  PENDING: "bg-slate-500/10 text-slate-300 border-slate-500/30",
  RUNNING: "bg-violet-500/10 text-violet-300 border-violet-500/30",
  COMPLETED: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  FAILED: "bg-red-500/10 text-red-300 border-red-500/30",
  RETRY_PENDING: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  MANUAL_NEEDED: "bg-orange-500/10 text-orange-300 border-orange-500/30"
};

export function StatusBadge({
  status,
  pulse = false
}: {
  status: string;
  pulse?: boolean;
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium tracking-wide",
        styles[status] ?? styles.PENDING,
        pulse && "animate-pulse"
      )}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}
