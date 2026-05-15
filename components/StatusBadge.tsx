import clsx from "clsx";
import { getStatusPresentation } from "@/lib/ui";

const toneClasses = {
  gray: "border-white/8 bg-white/4 text-[var(--text-muted)]",
  blue: "border-sky-400/18 bg-sky-400/10 text-sky-200",
  amber: "border-amber-400/18 bg-amber-400/10 text-amber-200",
  purple: "border-violet-400/18 bg-violet-500/12 text-violet-200",
  green: "border-emerald-400/18 bg-emerald-500/10 text-emerald-200",
  white: "border-white/18 bg-white/6 text-white",
  red: "border-red-400/18 bg-red-500/10 text-red-200"
} as const;

export function StatusBadge({
  status,
  pulse = false,
  className
}: {
  status: string;
  pulse?: boolean;
  className?: string;
}) {
  const presentation = getStatusPresentation(status);

  return (
    <span
      className={clsx(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em]",
        toneClasses[presentation.tone],
        className
      )}
    >
      <span
        className={clsx(
          "h-1.5 w-1.5 rounded-full",
          presentation.tone === "green" && "bg-[var(--completed)]",
          presentation.tone === "purple" && "bg-[var(--running)]",
          presentation.tone === "amber" && "bg-[var(--warning)]",
          presentation.tone === "red" && "bg-[var(--failed)]",
          presentation.tone === "blue" && "bg-sky-300",
          presentation.tone === "gray" && "bg-[var(--pending)]",
          presentation.tone === "white" && "bg-white",
          pulse && "pulse-dot"
        )}
      />
      <span>{presentation.label}</span>
    </span>
  );
}
