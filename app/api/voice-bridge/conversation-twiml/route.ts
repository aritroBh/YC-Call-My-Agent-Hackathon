import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="Polly.Joanna">
    Please hold while I connect you. One moment please.
  </Say>
  <Pause length="2"/>
  <Say voice="Polly.Joanna">
    I am ready to proceed. Go ahead when you are ready.
  </Say>
</Response>`;

  return new NextResponse(twiml, {
    headers: {
      "content-type": "text/xml"
    }
  });
}
