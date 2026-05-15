import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { providerStatus } from "@/lib/env";

export async function GET() {
  let database = false;

  try {
    await db.$queryRaw`SELECT 1`;
    database = true;
  } catch {
    database = false;
  }

  return NextResponse.json({
    ok: true,
    status: database ? "ok" : "degraded",
    providers: providerStatus(),
    database
  });
}
