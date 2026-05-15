import { notFound } from "next/navigation";
import { CaseDetail } from "@/components/CaseDetail";
import { getCaseScoped } from "@/lib/case-service";
import { requireAttorneyContext } from "@/lib/auth";

export default async function CasePage({
  params
}: {
  params: { id: string };
}) {
  const { id } = params;
  const attorney = await requireAttorneyContext();
  const caseItem = await getCaseScoped(id, attorney);

  if (!caseItem) {
    notFound();
  }

  return <CaseDetail initialCase={caseItem} />;
}
