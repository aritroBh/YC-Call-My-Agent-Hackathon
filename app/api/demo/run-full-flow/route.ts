import { NextResponse } from "next/server";
import { runDemoFullFlow } from "@/lib/demo";

export async function POST() {
  try {
    const result = await runDemoFullFlow();
    return NextResponse.json(result);
  } catch (error) {
    console.error("Demo full flow failed:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
