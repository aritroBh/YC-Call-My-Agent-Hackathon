import { getEnv } from "./env";
import { logger } from "./logger";
import { processTwilioAudio, processDeepgramAudio } from "./audio";
import { buildInsuranceCarrierSystemPrompt, buildInsuranceCarrierToolDef, type CallContext } from "./prompts";
import { postCallCompleted, postCallFailed, type TranscriptTurn, type CallCompletionResult } from "./claimrunner-client";

const CALL_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes max call duration

interface AgentContext {
  caseId: string;
  taskId: string;
  agentType: string;
  callContext: CallContext;
}

interface AudioTrack {
  payload: string;
  timestamp: string;
}

export class OutboundAgent {
  private ws: import("ws") | null = null;
  private dgWs: import("ws") | null = null;
  private ctx: AgentContext;
  private streamSid: string = "";
  private transcriptTurns: TranscriptTurn[] = [];
  private startTime: number = Date.now();
  private keepAliveInterval: ReturnType<typeof setInterval> | null = null;
  private callTimeout: ReturnType<typeof setTimeout> | null = null;
  private callSid: string = "";
  private callResult: CallCompletionResult | null = null;
  private closed: boolean = false;

  constructor(
    streamSid: string,
    callSid: string,
    ctx: AgentContext
  ) {
    this.streamSid = streamSid;
    this.callSid = callSid;
    this.ctx = ctx;
  }

  getTranscript(): TranscriptTurn[] {
    return this.transcriptTurns;
  }

  getResult(): CallCompletionResult | null {
    return this.callResult;
  }

  getDurationSeconds(): number {
    return Math.floor((Date.now() - this.startTime) / 1000);
  }

  async connect(): Promise<void> {
    try {
      const env = getEnv();
      const dgUrl = "wss://agent.deepgram.com/v1/agent/converse";
      const systemPrompt = buildInsuranceCarrierSystemPrompt(this.ctx.callContext);
      const toolDef = buildInsuranceCarrierToolDef();

      const dgWs = new (require("ws"))(dgUrl, {
        headers: {
          Authorization: `Token ${env.DEEPGRAM_API_KEY}`,
        },
      }) as import("ws");

      this.dgWs = dgWs;

      this.callTimeout = setTimeout(() => {
        logger.warn("Call timeout reached, forcing completion", {
          callSid: this.callSid,
          duration: CALL_TIMEOUT_MS,
        });
        if (!this.callResult) {
          this.callResult = {
            callSuccessful: false,
            summary: "Call timed out after 5 minutes",
            claimNumber: null,
            adjusterName: null,
            adjusterPhone: null,
            adjusterEmail: null,
            coverageConfirmed: null,
            failureReason: "timeout",
          };
        }
        this.closeDeepgram();
      }, CALL_TIMEOUT_MS);

      dgWs.on("open", () => {
        logger.info("Deepgram Voice Agent connected", {
          callSid: this.callSid,
          caseId: this.ctx.caseId,
        });

        const config = {
          type: "Settings",
          audio: {
            input: { encoding: "mulaw", sample_rate: 8000 },
            output: { encoding: "mulaw", sample_rate: 8000 },
          },
          agent: {
            think: {
              provider: { type: "google" },
              model: "gemini-2.5-flash",
              instructions: systemPrompt,
            },
            speak: {
              provider: { type: "deepgram" },
              model: "aura-2-odysseus-en",
            },
            listen: {
              provider: { type: "deepgram" },
              model: "nova-2-phonecall",
            },
          },
          functions: [toolDef],
        };

        dgWs.send(JSON.stringify(config));

        this.startKeepAlive();
      });

      dgWs.on("message", (raw: Buffer) => {
        this.handleDeepgramMessage(raw);
      });

      dgWs.on("close", (code: number) => {
        logger.info("Deepgram Voice Agent closed", {
          code,
          callSid: this.callSid,
        });
        this.stopKeepAlive();
        this.complete();
      });

      dgWs.on("error", (err: Error) => {
        logger.error("Deepgram Voice Agent error", {
          error: err.message,
          callSid: this.callSid,
        });
      });
    } catch (err) {
      logger.error("Failed to connect Deepgram Voice Agent", {
        error: String(err),
        callSid: this.callSid,
      });
      this.complete();
    }
  }

  sendTwilioAudio(payload: string): void {
    if (!this.dgWs || this.dgWs.readyState !== require("ws").OPEN) return;
    try {
      const pcm48k = processTwilioAudio(payload);
      const base64Audio = Buffer.from(pcm48k.buffer).toString("base64");

      const msg = {
        type: "UtteranceInput",
        audio: base64Audio,
      };

      this.dgWs.send(JSON.stringify(msg));
    } catch (err) {
      logger.error("Error sending audio to Deepgram", {
        error: String(err),
      });
    }
  }

  private handleDeepgramMessage(raw: Buffer): void {
    try {
      const msg = JSON.parse(raw.toString());

      switch (msg.type) {
        case "SettingsApplied":
          logger.info("Deepgram settings applied", {
            callSid: this.callSid,
          });
          break;

        case "ConversationStarted":
          logger.info("Deepgram conversation started", {
            callSid: this.callSid,
          });
          break;

        case "AudioResponse":
          this.handleAudioResponse(msg);
          break;

        case "UserTranscript":
          this.handleUserTranscript(msg);
          break;

        case "AgentTranscript":
          this.handleAgentTranscript(msg);
          break;

        case "FunctionCallRequest":
          this.handleFunctionCall(msg);
          break;

        case "FunctionCallResponse":
          this.handleFunctionCallResponse(msg);
          break;

        case "Close":
          this.closeDeepgram();
          break;

        default:
          logger.debug("Unhandled Deepgram message type", {
            type: msg.type,
          });
      }
    } catch (err) {
      logger.error("Error parsing Deepgram message", {
        error: String(err),
      });
    }
  }

  private handleAudioResponse(msg: any): void {
    if (!this.ws || this.ws.readyState !== require("ws").OPEN) return;
    try {
      const pcm24k = new Int16Array(
        Buffer.from(msg.audio, "base64").buffer.byteLength / 2
      );
      const view = new DataView(Buffer.from(msg.audio, "base64").buffer);
      for (let i = 0; i < pcm24k.length; i++) {
        pcm24k[i] = view.getInt16(i * 2, true);
      }

      const mulawBuffer = processDeepgramAudio(pcm24k);
      const payload = mulawBuffer.toString("base64");

      const twilioMsg = {
        event: "media",
        streamSid: this.streamSid,
        media: {
          payload,
        },
      };

      this.ws.send(JSON.stringify(twilioMsg));
    } catch (err) {
      logger.error("Error forwarding audio to Twilio", {
        error: String(err),
      });
    }
  }

  private handleUserTranscript(msg: any): void {
    if (msg.text && msg.text.trim()) {
      this.transcriptTurns.push({
        role: "user",
        text: msg.text.trim(),
      });
      logger.debug("User transcript received", {
        text: msg.text.trim().substring(0, 100),
        callSid: this.callSid,
      });
    }
  }

  private handleAgentTranscript(msg: any): void {
    if (msg.text && msg.text.trim()) {
      this.transcriptTurns.push({
        role: "assistant",
        text: msg.text.trim(),
      });
      logger.debug("Agent transcript received", {
        text: msg.text.trim().substring(0, 100),
        callSid: this.callSid,
      });
    }
  }

  private handleFunctionCall(msg: any): void {
    const extractArgs = (source: any): Record<string, unknown> => {
      return source.parameters || source.args || source.arguments
        || source.input?.parameters || source.input?.arguments
        || source.function?.parameters || source.function?.arguments
        || {};
    };

    const tryHandleAsSingleCall = (m: any): boolean => {
      const fnName = m.function_name || m.name
        || m.function?.name || m.function?.function_name
        || m.input?.name || m.input?.function_name
        || "";
      if (fnName === "mark_complete") {
        this.handleMarkComplete(extractArgs(m), m);
        return true;
      }
      return false;
    };

    if (tryHandleAsSingleCall(msg)) return;

    const functionCalls: any[] = msg.functions || msg.tool_calls || msg.tools || [];
    for (const fc of functionCalls) {
      if (tryHandleAsSingleCall(fc)) return;
    }

    const parallelCalls = msg.function_calls || msg.tool_call || [];
    if (Array.isArray(parallelCalls)) {
      for (const pc of parallelCalls) {
        if (tryHandleAsSingleCall(pc)) return;
      }
    }

    logger.warn("FunctionCallRequest not matched to mark_complete", {
      keys: Object.keys(msg),
      callSid: this.callSid,
    });
  }

  private handleMarkComplete(args: Record<string, unknown>, sourceMsg: any): void {
    const toBool = (v: unknown): boolean | null => {
      if (typeof v === "boolean") return v;
      if (v === "true" || v === true || v === 1 || v === "1") return true;
      if (v === "false" || v === false || v === 0 || v === "0") return false;
      return null;
    };
    const toStr = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

    this.callResult = {
      callSuccessful: toBool(args.callSuccessful) ?? false,
      summary: toStr(args.summary) ?? "",
      claimNumber: toStr(args.claimNumber),
      adjusterName: toStr(args.adjusterName),
      adjusterPhone: toStr(args.adjusterPhone),
      adjusterEmail: toStr(args.adjusterEmail),
      coverageConfirmed: toBool(args.coverageConfirmed),
      failureReason: toStr(args.failureReason),
    };

    logger.info("mark_complete received", {
      callSuccessful: this.callResult.callSuccessful,
      claimNumber: this.callResult.claimNumber,
      callSid: this.callSid,
    });

    const fcId = sourceMsg.function_call_id || sourceMsg.id || sourceMsg.call_id || "";
    if (this.dgWs && this.dgWs.readyState === require("ws").OPEN) {
      const response = {
        type: "FunctionCallResponse",
        function_call_id: fcId,
        function_name: "mark_complete",
        output: JSON.stringify({ success: true }),
      };
      this.dgWs.send(JSON.stringify(response));
    }

    setTimeout(() => {
      this.closeDeepgram();
    }, 1500);
  }

  private handleFunctionCallResponse(msg: any): void {
    logger.debug("Function call response received", {
      function_name: msg.function_name,
      callSid: this.callSid,
    });
  }

  setTwilioWs(ws: import("ws")): void {
    this.ws = ws;
  }

  private startKeepAlive(): void {
    this.keepAliveInterval = setInterval(() => {
      if (this.dgWs && this.dgWs.readyState === require("ws").OPEN) {
        this.dgWs.send(JSON.stringify({ type: "KeepAlive" }));
      }
    }, 10000);
  }

  private stopKeepAlive(): void {
    if (this.keepAliveInterval) {
      clearInterval(this.keepAliveInterval);
      this.keepAliveInterval = null;
    }
    if (this.callTimeout) {
      clearTimeout(this.callTimeout);
      this.callTimeout = null;
    }
  }

  private closeDeepgram(): void {
    this.stopKeepAlive();
    if (this.dgWs && this.dgWs.readyState === require("ws").OPEN) {
      try {
        this.dgWs.send(JSON.stringify({ type: "Close" }));
      } catch (_) {
        // ignore
      }
      this.dgWs.close();
    }
  }

  private async complete(): Promise<void> {
    if (this.closed) return;
    this.closed = true;

    const duration = this.getDurationSeconds();

    if (this.callResult) {
      try {
        await postCallCompleted({
          caseId: this.ctx.caseId,
          taskId: this.ctx.taskId,
          callSid: this.callSid,
          agentType: this.ctx.agentType,
          transcript: this.transcriptTurns,
          result: this.callResult,
          durationSeconds: duration,
          provider: "twilio-deepgram",
        });
      } catch (err) {
        logger.error("Failed to post call completion", {
          error: String(err),
          callSid: this.callSid,
        });
      }
    } else {
      try {
        await postCallFailed({
          caseId: this.ctx.caseId,
          taskId: this.ctx.taskId,
          callSid: this.callSid,
          agentType: this.ctx.agentType,
          reason: "Call ended without mark_complete",
          status: "completed",
        });
      } catch (err) {
        logger.error("Failed to post call failure", {
          error: String(err),
          callSid: this.callSid,
        });
      }
    }
  }
}
