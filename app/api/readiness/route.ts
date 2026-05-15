import { NextResponse } from "next/server";
import { getReadinessStatus } from "@/lib/provider-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = await getReadinessStatus();
  return NextResponse.json(status);
}
