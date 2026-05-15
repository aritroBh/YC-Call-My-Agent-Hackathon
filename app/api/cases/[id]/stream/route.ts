import { getCaseEventHistory, subscribeCaseEvents, type CaseEvent } from "@/lib/events";
import { requireAttorneyContext } from "@/lib/auth";
import { getCaseScoped } from "@/lib/case-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const attorney = await requireAttorneyContext(request);
  const caseItem = await getCaseScoped(params.id, attorney);

  if (!caseItem) {
    return new Response("Case not found.", { status: 404 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: CaseEvent) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      send({
        id: crypto.randomUUID(),
        caseId: params.id,
        type: "connected",
        createdAt: new Date().toISOString()
      });

      getCaseEventHistory(params.id)
        .slice(-5)
        .forEach(send);

      const unsubscribe = subscribeCaseEvents(params.id, send);
      const heartbeat = setInterval(() => {
        controller.enqueue(encoder.encode(": heartbeat\n\n"));
      }, 15000);

      const cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // stream already closed
        }
      };

      request.signal.addEventListener("abort", cleanup);
    }
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive"
    }
  });
}
