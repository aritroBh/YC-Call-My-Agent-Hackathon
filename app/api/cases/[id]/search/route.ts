import { NextResponse } from "next/server";
import { requireAttorneyContext } from "@/lib/auth";
import { searchCaseTranscripts } from "@/lib/moss";

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const attorney = await requireAttorneyContext(request);
  const query = new URL(request.url).searchParams.get("q");

  if (!query) {
    return NextResponse.json(
      {
        ok: false,
        error: "q query param required."
      },
      { status: 400 }
    );
  }

  const results = await searchCaseTranscripts(params.id, query, attorney);
  return NextResponse.json({
    ok: true,
    results
  });
}
