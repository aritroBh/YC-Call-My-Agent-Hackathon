import { DemoCallPanel } from "@/components/DemoCallPanel";
import { requireAttorneyContext } from "@/lib/auth";
import { listCasesScoped } from "@/lib/case-service";

export const dynamic = "force-dynamic";

export default async function DemoPage() {
  const attorney = await requireAttorneyContext();
  const cases = await listCasesScoped(attorney);
  const inboundNumber =
    process.env.NEXT_PUBLIC_AGENTPHONE_INBOUND_NUMBER ?? "(415) 555-ARIA";

  return (
    <main className="min-h-screen px-4 py-6 lg:px-8">
      <div className="mx-auto max-w-[1480px]">
        <DemoCallPanel initialCases={cases} inboundNumber={inboundNumber} />
      </div>
    </main>
  );
}
