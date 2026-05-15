export function FactsPanel({
  title,
  facts
}: {
  title: string;
  facts: Record<string, unknown>;
}) {
  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <div className="text-sm font-semibold text-[var(--text-primary)]">{title}</div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {Object.entries(facts).map(([key, value]) => (
          <div
            key={key}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-3"
          >
            <div className="text-[10px] uppercase tracking-[0.18em] text-[var(--text-faint)]">
              {key.replaceAll(/([A-Z])/g, " $1")}
            </div>
            <div className="mt-1 text-sm text-[var(--text-primary)]">
              {value === null || value === undefined
                ? "Unavailable"
                : typeof value === "object"
                  ? JSON.stringify(value)
                  : String(value)}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
