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
    <section className="panel-card px-6 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-text-subtle">
            {title}
          </p>
          {subtitle ? <p className="mt-2 max-w-2xl text-sm leading-6 text-text-muted">{subtitle}</p> : null}
        </div>
        {sourceLabel ? (
          <span className="rounded-full border border-accent/18 bg-accent-soft px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
            {sourceLabel}
          </span>
        ) : null}
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {items.map((item) => (
          <div key={item.label} className="panel-elevated px-4 py-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-subtle">
              {item.label}
            </p>
            <p className="mt-2 break-words text-sm leading-6 text-text">
              {summarizeFactValue(item.value)}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
