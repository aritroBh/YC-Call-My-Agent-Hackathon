"use client";

import { useEffect, useRef, useState } from "react";
import type { CaseEvent } from "@/lib/events";
import type { CaseStreamState } from "@/lib/types";

type UseCaseStreamOptions = {
  caseId: string;
  onEvent?: (event: CaseEvent) => void;
  onPollingFallback?: () => void;
};

export function useCaseStream({
  caseId,
  onEvent,
  onPollingFallback
}: UseCaseStreamOptions): CaseStreamState {
  const [state, setState] = useState<CaseStreamState>({
    connected: false,
    reconnecting: false,
    lastEvent: null
  });
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let closed = false;
    let attempts = 0;
    let source: EventSource | null = null;

    const clearPoll = () => {
      if (pollTimer.current) {
        clearInterval(pollTimer.current);
        pollTimer.current = null;
      }
    };

    const startPolling = () => {
      if (pollTimer.current) {
        return;
      }

      pollTimer.current = setInterval(() => {
        onPollingFallback?.();
      }, 5000);
    };

    const connect = () => {
      if (closed) {
        return;
      }

      clearPoll();
      source = new EventSource(`/api/cases/${caseId}/stream`);

      source.onopen = () => {
        attempts = 0;
        setState((current) => ({
          ...current,
          connected: true,
          reconnecting: false
        }));
      };

      source.onmessage = (message) => {
        const event = JSON.parse(message.data) as CaseEvent;
        setState({
          connected: true,
          reconnecting: false,
          lastEvent: event
        });
        onEvent?.(event);
      };

      source.onerror = () => {
        source?.close();
        setState((current) => ({
          ...current,
          connected: false,
          reconnecting: true
        }));
        startPolling();
        attempts += 1;
        reconnectTimer.current = setTimeout(connect, Math.min(10000, attempts * 1500));
      };
    };

    connect();

    return () => {
      closed = true;
      source?.close();
      clearPoll();
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
      }
    };
  }, [caseId, onEvent, onPollingFallback]);

  return state;
}
