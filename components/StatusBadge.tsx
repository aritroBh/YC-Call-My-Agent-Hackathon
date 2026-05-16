import { cn } from "@/lib/utils";
import { getStatusPresentation } from "@/lib/ui";

const toneClasses = {
  gray: "border-border bg-surface-muted text-text-muted",
  blue: "border-info/20 bg-info-soft text-info",
  "blue-gray": "border-slate-300 bg-slate-100 text-slate-600",
  amber: "border-warning/20 bg-warning-soft text-warning",
  purple: "border-accent/20 bg-accent-soft text-accent",
  green: "border-success/20 bg-success-soft text-success",
  white: "border-border bg-surface text-text",
  red: "border-danger/20 bg-danger-soft text-danger"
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
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest",
        toneClasses[presentation.tone as keyof typeof toneClasses],
        className
      )}
    >
      <span
        className={cn(
          "h-1 w-1 rounded-full",
          presentation.tone === "green" && "bg-success",
          presentation.tone === "purple" && "bg-accent",
          presentation.tone === "amber" && "bg-warning",
          presentation.tone === "red" && "bg-danger",
          presentation.tone === "blue" && "bg-info",
          presentation.tone === "blue-gray" && "bg-slate-400",
          presentation.tone === "gray" && "bg-text-subtle",
          presentation.tone === "white" && "bg-text",
          pulse && "animate-pulse"
        )}
      />
      <span>{presentation.label}</span>
    </span>
  );
}
