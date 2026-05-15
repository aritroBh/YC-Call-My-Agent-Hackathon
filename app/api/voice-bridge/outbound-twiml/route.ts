import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const agentType = searchParams.get("agentType") ?? "INSURANCE_CARRIER";
  const caseId = searchParams.get("caseId") ?? "";
  const taskId = searchParams.get("taskId") ?? "";

  const appUrl = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const wsUrl = appUrl.replace(/^http/, "ws");

  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="Polly.Joanna">
    Hello. This is a call from ClaimRunner regarding an active personal injury case.
  </Say>
  <Start>
    <Stream url="${wsUrl}/api/voice-bridge/media-stream">
      <Parameter name="caseId" value="${caseId}" />
      <Parameter name="taskId" value="${taskId}" />
      <Parameter name="agentType" value="${agentType}" />
    </Stream>
  </Start>
  <Pause length="1"/>
  <Say voice="Polly.Joanna">
    I will now transfer you to our AI assistant who will handle the details of this request.
  </Say>
  <Pause length="1"/>
  <Redirect method="POST">${appUrl}/api/voice-bridge/conversation-twiml?agentType=${encodeURIComponent(agentType)}&caseId=${encodeURIComponent(caseId)}&taskId=${encodeURIComponent(taskId)}</Redirect>
</Response>`;

  return new NextResponse(twiml, {
    headers: {
      "content-type": "text/xml"
    }
  });
}
