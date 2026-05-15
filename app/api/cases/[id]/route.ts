import { NextResponse } from "next/server";
import { getCaseScoped } from "@/lib/case-service";
import { requireAttorneyContext } from "@/lib/auth";
import { approveAttorneyReview } from "@/lib/workflows";

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const attorney = await requireAttorneyContext(request);
  const caseItem = await getCaseScoped(params.id, attorney);

  if (!caseItem) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    case: caseItem
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const attorney = await requireAttorneyContext(request);
  const body = (await request.json()) as {
    action?: string;
  };

  if (body.action !== "approve-review") {
    return NextResponse.json(
      {
        ok: false,
        error: "Unsupported action."
      },
      { status: 400 }
    );
  }

  await approveAttorneyReview(params.id, attorney);
  const caseItem = await getCaseScoped(params.id, attorney);

  return NextResponse.json({
    ok: true,
    case: caseItem
  });
}
