import { summarizeFactValue } from "@/lib/ui";

export function FactsPanel({
  title,
  subtitle,
  items,
  sourceLabel
}: {
  title: string;
  subtitle?: string;
  items: Array<{
    label: string;
    value: unknown;
  }>;
  sourceLabel?: string;
}) {
  return (
    <section className="panel-card p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
            {title}
          </p>
          {subtitle ? <p className="mt-2 text-sm text-[var(--text-muted)]">{subtitle}</p> : null}
        </div>
        {sourceLabel ? (
          <span className="rounded-full bg-amber-500/10 px-3 py-1 text-[10px] uppercase tracking-[0.12em] text-amber-300">
            {sourceLabel}
          </span>
        ) : null}
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <div key={item.label} className="panel-elevated px-4 py-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-faint)]">
              {item.label}
            </p>
            <p className="mt-2 break-words text-sm text-[var(--text-primary)]">
              {summarizeFactValue(item.value)}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
