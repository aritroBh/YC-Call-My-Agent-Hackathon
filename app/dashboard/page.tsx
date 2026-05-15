import { CaseList } from "@/components/CaseList";
import { requireAttorneyContext } from "@/lib/auth";
import { getDashboardStats, listCasesScoped } from "@/lib/case-service";

export default async function DashboardPage() {
  const attorney = await requireAttorneyContext();
  const [cases, stats] = await Promise.all([
    listCasesScoped(attorney),
    getDashboardStats(attorney)
  ]);

  return (
    <main className="min-h-screen bg-[var(--bg-primary)] px-4 py-6 lg:px-8">
      <div className="mx-auto max-w-[1440px]">
        <CaseList initialCases={cases} initialStats={stats} />
      </div>
    </main>
  );
}
export const dynamic = "force-dynamic";
