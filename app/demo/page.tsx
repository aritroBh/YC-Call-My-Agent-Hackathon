import Link from "next/link";
import { DemoCallPanel } from "@/components/DemoCallPanel";
import { DEMO_BANNER } from "@/lib/demo-content";

export default function DemoPage() {
  return (
    <main className="min-h-screen bg-[var(--bg-primary)] px-4 py-6 lg:px-8">
      <div className="mx-auto max-w-[1200px] space-y-6">
        <header className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-6">
          <div className="text-xs uppercase tracking-[0.18em] text-[var(--text-faint)]">
            ClaimRunner Demo
          </div>
          <div className="mt-2 text-3xl font-semibold text-[var(--text-primary)]">
            Mission-control walkthrough
          </div>
          <div className="mt-2 text-sm text-[var(--text-muted)]">{DEMO_BANNER}</div>
          <div className="mt-4">
            <Link
              href="/dashboard"
              className="inline-flex rounded-md border border-[var(--border)] px-4 py-2.5 text-sm text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              Open dashboard
            </Link>
          </div>
        </header>

        <DemoCallPanel />
      </div>
    </main>
  );
}
