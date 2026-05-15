import express from "express";
import type { Request, Response } from "express";
import { getEnv, getHealthStatus, isLiveDemoMode, allowRealThirdPartyCalls } from "./env";
import { logger } from "./logger";
import { initiateCall, validateTwilioSignature } from "./twilio";
import { OutboundAgent } from "./deepgram-agent";
import type { CallContext } from "./prompts";
import { setCallContext, getCallContext } from "./context-store";

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/health", (_req: Request, res: Response) => {
  const health = getHealthStatus();
  res.json({
    status: health.status,
    providers: health.providers,
    mode: isLiveDemoMode() ? "live_demo" : "standard",
    timestamp: new Date().toISOString(),
  });
});

app.post("/calls/start", async (req: Request, res: Response) => {
  try {
    const {
      caseId,
      taskId,
      agentType,
      to,
      clientName,
      firmName,
      attorneyName,
      accidentDate,
      insuranceCarrier,
      policyNumber,
      opposingParty,
    } = req.body;

    if (!to) {
      res.status(400).json({ error: "Missing required field: to" });
      return;
    }

    if (!caseId || !taskId || !agentType) {
      res
        .status(400)
        .json({ error: "Missing required fields: caseId, taskId, agentType" });
      return;
    }

    if (!allowRealThirdPartyCalls()) {
      const env = getEnv();
      const testNumber = env.TWILIO_TEST_OUTBOUND_NUMBER;
      if (testNumber) {
        const normalizedTo = to.replace(/[^0-9]/g, "");
        const normalizedTest = testNumber.replace(/[^0-9]/g, "");
        if (normalizedTo !== normalizedTest) {
          logger.warn("Blocked call to non-allowlisted number", {
            to,
            testNumber,
          });
          res.status(403).json({
            error:
              "Outbound calls restricted to TWILIO_TEST_OUTBOUND_NUMBER. Set ALLOW_REAL_THIRD_PARTY_CALLS=true to enable.",
            allowedNumber: testNumber,
          });
          return;
        }
      } else {
        logger.warn("No test number configured, blocking outbound call", {
          to,
        });
        res.status(403).json({
          error:
            "No TWILIO_TEST_OUTBOUND_NUMBER configured. Set ALLOW_REAL_THIRD_PARTY_CALLS=true or configure a test number.",
        });
        return;
      }
    }

    setCallContext(taskId, {
      caseId,
      taskId,
      agentType,
      to,
      callContext: {
        clientName: clientName || "",
        firmName: firmName || "",
        attorneyName: attorneyName || "",
        accidentDate: accidentDate || "",
        insuranceCarrier: insuranceCarrier || "",
        policyNumber: policyNumber || "",
        opposingParty: opposingParty || "",
      },
    });

    const result = await initiateCall({
      to,
      caseId,
      taskId,
      agentType,
    });

    res.json({
      callSid: result.callSid,
      status: "initiated",
    });
  } catch (err) {
    logger.error("Failed to start call", {
      error: String(err),
    });
    res.status(500).json({
      error: "Failed to initiate call",
      detail: String(err),
    });
  }
});

app.post("/outbound-twiml", (req: Request, res: Response) => {
  const { caseId, taskId, agentType } = req.query;

  if (isLiveDemoMode()) {
    const signature = req.headers["x-twilio-signature"] as string;
    if (!signature) {
      logger.warn("Missing Twilio signature on /outbound-twiml in live mode");
      res.status(403).send("Missing signature");
      return;
    }
    const fullUrl = `${req.protocol}://${req.get("host")}${req.originalUrl}`;
    const valid = validateTwilioSignature(
      fullUrl,
      req.body || {},
      signature
    );
    if (!valid) {
      logger.warn("Invalid Twilio signature on /outbound-twiml");
      res.status(403).send("Invalid signature");
      return;
    }
  }

  const wsUrl = `${req.protocol === "https" ? "wss" : "ws"}://${req.get("host")}/stream`;

  const storedCtx = taskId ? getCallContext(taskId as string) : null;
  const cc = storedCtx?.callContext;

  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="${wsUrl}">
      <Parameter name="caseId" value="${caseId || ""}"/>
      <Parameter name="taskId" value="${taskId || ""}"/>
      <Parameter name="agentType" value="${agentType || ""}"/>
      <Parameter name="clientName" value="${cc?.clientName || ""}"/>
      <Parameter name="firmName" value="${cc?.firmName || ""}"/>
      <Parameter name="attorneyName" value="${cc?.attorneyName || ""}"/>
      <Parameter name="accidentDate" value="${cc?.accidentDate || ""}"/>
      <Parameter name="insuranceCarrier" value="${cc?.insuranceCarrier || ""}"/>
      <Parameter name="policyNumber" value="${cc?.policyNumber || ""}"/>
      <Parameter name="opposingParty" value="${cc?.opposingParty || ""}"/>
    </Stream>
  </Connect>
</Response>`;

  res.type("text/xml").send(twiml);
});

app.post("/call-status", (req: Request, res: Response) => {
  if (isLiveDemoMode()) {
    const signature = req.headers["x-twilio-signature"] as string;
    if (!signature) {
      logger.warn("Missing Twilio signature on /call-status in live mode");
      res.status(403).send("Missing signature");
      return;
    }
    const fullUrl = `${req.protocol}://${req.get("host")}${req.originalUrl}`;
    const valid = validateTwilioSignature(
      fullUrl,
      req.body || {},
      signature
    );
    if (!valid) {
      logger.warn("Invalid Twilio signature on /call-status");
      res.status(403).send("Invalid signature");
      return;
    }
  }

  const { caseId, taskId, agentType } = req.query;
  const callStatus = req.body.CallStatus;
  const callSid = req.body.CallSid;

  logger.info("Call status update", {
    callSid,
    caseId,
    taskId,
    agentType,
    callStatus,
  });

  if (
    ["no-answer", "busy", "failed", "canceled"].includes(callStatus)
  ) {
    logger.warn("Call failed or not answered", {
      callSid,
      status: callStatus,
    });
  }

  res.status(200).end();
});

function setupWebSocket(app: any): void {
  (app as any).ws("/stream", (ws: import("ws"), req: Request) => {
    const caseId = (req.query?.caseId as string) || "";
    const taskId = (req.query?.taskId as string) || "";
    const agentType = (req.query?.agentType as string) || "";

    logger.info("WebSocket connected", { caseId, taskId, agentType });

    let agent: OutboundAgent | null = null;
    let streamSid: string = "";
    let callSid: string = "";
    let contextReceived = false;

    ws.on("message", (raw: string) => {
      try {
        const msg = JSON.parse(raw);

        switch (msg.event) {
          case "connected":
            logger.info("Twilio Media Stream connected");
            break;

          case "start": {
            streamSid = msg.streamSid;
            callSid = msg.start?.callSid || "";

            const params = msg.start?.customParameters || {};
            const agentCtx = {
              caseId: params.caseId || caseId,
              taskId: params.taskId || taskId,
              agentType: params.agentType || agentType,
              callContext: {
                clientName: params.clientName || "",
                firmName: params.firmName || "",
                attorneyName: params.attorneyName || "",
                accidentDate: params.accidentDate || "",
                insuranceCarrier: params.insuranceCarrier || "",
                policyNumber: params.policyNumber || "",
                opposingParty: params.opposingParty || "",
              },
            };

            agent = new OutboundAgent(streamSid, callSid, agentCtx);
            agent.setTwilioWs(ws);
            agent.connect();
            contextReceived = true;

            logger.info("Twilio Media Stream started", {
              streamSid,
              callSid,
              caseId: agentCtx.caseId,
              taskId: agentCtx.taskId,
            });
            break;
          }

          case "media": {
            if (agent && msg.media?.payload) {
              agent.sendTwilioAudio(msg.media.payload);
            }
            break;
          }

          case "stop": {
            logger.info("Twilio Media Stream stopped", {
              streamSid,
              callSid,
            });
            break;
          }

          default:
            logger.debug("Unhandled Twilio message", {
              event: msg.event,
            });
        }
      } catch (err) {
        logger.error("Error processing Twilio WebSocket message", {
          error: String(err),
        });
      }
    });

    ws.on("close", () => {
      logger.info("WebSocket closed", {
        streamSid,
        callSid,
        caseId,
        taskId,
      });
    });

    ws.on("error", (err: Error) => {
      logger.error("WebSocket error", {
        error: err.message,
        streamSid,
        callSid,
      });
    });
  });
}

export { app, setupWebSocket };
