import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { env, getMode } from "@/lib/env";
import { requireAttorneyContext } from "@/lib/auth";
import { queueBrowserUseTask } from "@/lib/browseruse";
import { getLatestProviderEvent, recordProviderEvent } from "@/lib/provider-status";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

function resolvePortalUrl(caseId: string) {
  const base = env.BROWSER_USE_PORTAL_URL ?? `${env.APP_BASE_URL.replace(/\/+$/, "")}/mock-portal`;
  const url = new URL(base);
  url.searchParams.set("caseId", caseId);
  return url.toString();
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

export async function GET() {
  const mode = getMode();
  const configured = Boolean(env.BROWSER_USE_API_KEY);
  const liveProof = await getLatestProviderEvent("browser_use", ["session.completed"], ["processed"]);

  return NextResponse.json({
    ok: true,
    mode,
    configured,
    liveVerified: Boolean(liveProof),
    status: liveProof ? "LIVE" : configured ? "CONFIGURED" : "STUB",
    detail: liveProof ? "LIVE" : configured ? "CONFIGURED" : "STUB",
    lastProof: liveProof
      ? {
          eventType: liveProof.eventType,
          createdAt: liveProof.createdAt.toISOString(),
          caseId: liveProof.caseId,
          payload: liveProof.payload
        }
      : null,
    stubNote: !configured
      ? "Browser Use is a STUB - no real API was called. Set BROWSER_USE_API_KEY for live portal automation."
      : undefined,
    note: configured
      ? liveProof
        ? "Browser Use Cloud v3 mock-portal proof recorded"
        : "Browser Use configured - run POST /api/live-test/browser-use against public mock portal"
      : "Browser Use not configured - portal automation unavailable"
  });
}

export async function POST(request: Request) {
  try {
    const attorney = await requireAttorneyContext(request);
    const body = (await request.json().catch(() => ({}))) as {
      caseId?: string;
    };

    const caseRecord = await db.case.findFirst({
      where: {
        ...(body.caseId ? { id: body.caseId } : {}),
        tenantId: attorney.tenantId,
        attorneyId: attorney.attorneyId
      },
      include: {
        insuranceClaim: true
      },
      orderBy: { createdAt: "desc" }
    });

    if (!caseRecord) {
      return NextResponse.json(
        { ok: false, error: "No case found for Browser Use proof run." },
        { status: 404 }
      );
    }

    const portalUrl = resolvePortalUrl(caseRecord.id);
    const result = await queueBrowserUseTask({
      caseId: caseRecord.id,
      carrier: caseRecord.insuranceCarrier ?? "State Farm",
      clientName: caseRecord.clientName,
      claimNumber: caseRecord.insuranceClaim?.claimNumber ?? "CLM-48291",
      portalUrl,
      purpose: "claim_form"
    });

    if (result.status !== "completed" || !result.data) {
      return NextResponse.json(
        {
          ok: false,
          status: result.status,
          error: "error" in result ? result.error : result.message
        },
        { status: 400 }
      );
    }

    const output = result.data.output ?? {};
    const confirmationText = typeof output.confirmationText === "string"
      ? output.confirmationText
      : "Browser Use mock portal run completed";

    const document = await db.caseDocument.create({
      data: {
        caseId: caseRecord.id,
        type: "OTHER",
        name: "Browser Use mock portal artifact",
        status: "RECEIVED",
        requiresAttorneyApproval: false,
        generatedAt: new Date(),
        contentPreview: confirmationText,
        metadata: toJsonValue({
          source: "browser_use",
          sessionId: result.data.sessionId,
          liveUrl: result.data.liveUrl,
          screenshotUrl: result.data.screenshotUrl,
          recordingUrl: result.data.recordingUrl,
          output
        })
      }
    });

    await recordProviderEvent({
      provider: "browser_use",
      eventType: "session.completed",
      status: "processed",
      caseId: caseRecord.id,
      payload: {
        sessionId: result.data.sessionId,
        liveUrl: result.data.liveUrl,
        screenshotUrl: result.data.screenshotUrl,
        recordingUrl: result.data.recordingUrl,
        output,
        documentId: document.id
      }
    });

    return NextResponse.json({
      ok: true,
      caseId: caseRecord.id,
      documentId: document.id,
      artifact: result.data
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
