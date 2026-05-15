import { NextResponse } from "next/server";
import { seedDemoCase } from "@/lib/demo";

export async function POST() {
  const caseRecord = await seedDemoCase();
  return NextResponse.json({
    ok: true,
    caseId: caseRecord.id
  });
}
