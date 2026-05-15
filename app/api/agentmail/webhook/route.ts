import { NextResponse } from "next/server";
import { Webhook } from "svix";
import { db } from "@/lib/db";
import { extractAgentMailMessageText } from "@/lib/agentmail";
import { env } from "@/lib/env";
import { extractEtaDays, extractRecords } from "@/lib/extraction";
import { publishCaseEvent } from "@/lib/events";
import { recordProviderEvent, storeOrphanWebhookEvent } from "@/lib/provider-status";
import { storeCaseFactsMemory } from "@/lib/supermemory";
import { updateCaseReviewReadiness } from "@/lib/workflows";

export const dynamic = "force-dynamic";

type AgentMailWebhookPayload = {
  event_type?: string;
  type?: string;
  event_id?: string;
  message?: Record<string, unknown>;
  thread?: Record<string, unknown>;
};

function getHeader(request: Request, name: string) {
  return request.headers.get(name) ?? "";
}

function getThreadId(payload: AgentMailWebhookPayload) {
  const threadId = payload.thread?.thread_id;
  if (typeof threadId === "string" && threadId.length > 0) {
    return threadId;
  }

  const messageThreadId = payload.message?.thread_id;
  if (typeof messageThreadId === "string" && messageThreadId.length > 0) {
    return messageThreadId;
  }

  return "";
}

export async function POST(request: Request) {
  if (!env.AGENTMAIL_WEBHOOK_SECRET) {
    return NextResponse.json(
      { ok: false, error: "AGENTMAIL_WEBHOOK_SECRET not configured" },
      { status: 400 }
    );
  }

  const rawBody = await request.text();

  let payload: AgentMailWebhookPayload;
  try {
    const webhook = new Webhook(env.AGENTMAIL_WEBHOOK_SECRET);
    payload = webhook.verify(rawBody, {
      "svix-id": getHeader(request, "svix-id"),
      "svix-timestamp": getHeader(request, "svix-timestamp"),
      "svix-signature": getHeader(request, "svix-signature")
    }) as AgentMailWebhookPayload;
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Invalid AgentMail webhook signature"
      },
      { status: 401 }
    );
  }

  const eventType = String(payload.event_type ?? payload.type ?? "");
  if (eventType !== "message.received") {
    await recordProviderEvent({
      provider: "agentmail",
      eventType: eventType || "unknown",
      status: "ignored",
      payload: {
        eventId: payload.event_id ?? null
      }
    });

    return NextResponse.json({ ok: true, ignored: eventType || "unknown" });
  }

  const message = payload.message ?? {};
  const messageId = String(message.message_id ?? message.id ?? "");
  const inReplyTo = String(message.in_reply_to ?? "");
  const threadId = getThreadId(payload);
  const subject = String(message.subject ?? payload.thread?.subject ?? "");
  const bodyText = extractAgentMailMessageText(message);

  if (!messageId) {
    return NextResponse.json(
      { ok: false, error: "AgentMail webhook missing message id" },
      { status: 400 }
    );
  }

  const existingInbound = await db.clientComm.findFirst({
    where: { externalId: messageId }
  });
  if (existingInbound) {
    return NextResponse.json({ ok: true, duplicate: true, messageId });
  }

  let relatedOutbound = inReplyTo
    ? await db.clientComm.findFirst({
        where: {
          externalId: inReplyTo,
          channel: "EMAIL",
          direction: "OUTBOUND"
        }
      })
    : null;

  if (!relatedOutbound && threadId) {
    const candidates = await db.clientComm.findMany({
      where: {
        channel: "EMAIL",
        direction: "OUTBOUND"
      },
      orderBy: { createdAt: "desc" },
      take: 200
    });

    relatedOutbound = candidates.find((comm) => {
      const metadata = (comm.metadata as Record<string, unknown> | null) ?? {};
      return metadata.agentmailThreadId === threadId;
    }) ?? null;
  }

  if (!relatedOutbound) {
    await storeOrphanWebhookEvent("agentmail", "message.received", {
      eventId: payload.event_id ?? null,
      messageId,
      inReplyTo,
      threadId,
      subject
    });

    return NextResponse.json({ ok: true, orphan: true, messageId });
  }

  const outboundMetadata = (relatedOutbound.metadata as Record<string, unknown> | null) ?? {};
  const medicalRecordId = typeof outboundMetadata.medicalRecordId === "string"
    ? outboundMetadata.medicalRecordId
    : null;
  const providerName = typeof outboundMetadata.providerName === "string"
    ? outboundMetadata.providerName
    : null;
  const taskId = typeof outboundMetadata.taskId === "string"
    ? outboundMetadata.taskId
    : null;

  await db.clientComm.create({
    data: {
      caseId: relatedOutbound.caseId,
      channel: "EMAIL",
      direction: "INBOUND",
      subject: subject || null,
      body: bodyText,
      externalId: messageId,
      status: "RECEIVED",
      metadata: {
        source: "agentmail",
        eventType,
        eventId: payload.event_id ?? null,
        inReplyTo,
        threadId
      }
    }
  });

  if (!medicalRecordId) {
    await recordProviderEvent({
      provider: "agentmail",
      eventType: "message.received",
      status: "processed",
      caseId: relatedOutbound.caseId,
      taskId,
      payload: {
        messageId,
        threadId,
        mapped: false
      }
    });

    return NextResponse.json({
      ok: true,
      caseId: relatedOutbound.caseId,
      mapped: false
    });
  }

  const record = await db.medicalRecord.findUnique({
    where: { id: medicalRecordId }
  });

  if (!record) {
    await storeOrphanWebhookEvent("agentmail", "message.received", {
      eventId: payload.event_id ?? null,
      messageId,
      medicalRecordId
    });

    return NextResponse.json(
      { ok: false, error: "Related MedicalRecord not found" },
      { status: 404 }
    );
  }

  const extraction = await extractRecords(bodyText, providerName ?? record.providerName);
  const requestStatus = extraction.data.recordsReady
    ? "RECORDS_READY"
    : extraction.data.hipaaConfirmed || extraction.data.eta
      ? "REQUEST_CONFIRMED"
      : "MANUAL_FOLLOW_UP";
  const etaDays = extractEtaDays(extraction.data.eta);

  await db.medicalRecord.update({
    where: { id: record.id },
    data: {
      providerName: providerName ?? record.providerName,
      requestStatus,
      eta: extraction.data.eta,
      etaDays,
      lastContactedAt: new Date(),
      receivedConfirmedAt: extraction.data.recordsReady ? new Date() : null,
      needsManualFollowup: requestStatus === "MANUAL_FOLLOW_UP",
      notes: extraction.data.notes,
      metadata: {
        source: "agentmail-reply",
        threadId,
        inReplyTo,
        hipaaConfirmed: extraction.data.hipaaConfirmed,
        recordsReady: extraction.data.recordsReady
      }
    }
  });

  if (taskId) {
    await db.agentTask.update({
      where: { id: taskId },
      data: {
        status: requestStatus === "MANUAL_FOLLOW_UP" ? "MANUAL_NEEDED" : "COMPLETED",
        completedAt: new Date(),
        requiresReview: requestStatus === "MANUAL_FOLLOW_UP",
        lastError: requestStatus === "MANUAL_FOLLOW_UP"
          ? `AgentMail reply from ${providerName ?? record.providerName} still needs manual follow-up.`
          : null,
        extractedFacts: {
          providerName: providerName ?? record.providerName,
          eta: extraction.data.eta,
          etaDays,
          recordsReady: extraction.data.recordsReady,
          source: extraction.source
        }
      }
    });
  }

  publishCaseEvent(relatedOutbound.caseId, {
    type: "records_update",
    payload: {
      providerName: providerName ?? record.providerName,
      requestStatus,
      eta: extraction.data.eta,
      etaDays,
      source: "agentmail-reply"
    }
  });

  await storeCaseFactsMemory(
    relatedOutbound.caseId,
    {
      providerName: providerName ?? record.providerName,
      eta: extraction.data.eta,
      etaDays,
      recordsReady: extraction.data.recordsReady,
      source: "agentmail-reply"
    },
    false
  );

  await updateCaseReviewReadiness(relatedOutbound.caseId);

  await recordProviderEvent({
    provider: "agentmail",
    eventType: "message.received",
    status: "processed",
    caseId: relatedOutbound.caseId,
    taskId,
    payload: {
      messageId,
      inReplyTo,
      threadId,
      providerName: providerName ?? record.providerName,
      eta: extraction.data.eta,
      etaDays
    }
  });

  return NextResponse.json({
    ok: true,
    caseId: relatedOutbound.caseId,
    medicalRecordId: record.id,
    eta: extraction.data.eta,
    etaDays
  });
}
