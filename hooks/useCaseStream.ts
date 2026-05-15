"use client";

import { useEffect, useRef, useState } from "react";
import type { CaseEvent } from "@/lib/events";
import type { CaseStreamState } from "@/lib/types";

type UseCaseStreamOptions = {
  caseId: string;
  onEvent?: (event: CaseEvent) => void;
  onPollingFallback?: () => void;
};

function mergeEvents(current: CaseEvent[], incoming: CaseEvent) {
  if (current.some((event) => event.id === incoming.id)) {
    return current;
  }

  return [...current, incoming].slice(-60);
}

export function useCaseStream({
  caseId,
  onEvent,
  onPollingFallback
}: UseCaseStreamOptions): CaseStreamState {
  const [state, setState] = useState<CaseStreamState>({
    connected: false,
    reconnecting: false,
    lastEvent: null,
    events: []
  });
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const onEventRef = useRef(onEvent);
  const onPollingFallbackRef = useRef(onPollingFallback);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    onPollingFallbackRef.current = onPollingFallback;
  }, [onPollingFallback]);

  useEffect(() => {
    let disposed = false;
    let attempts = 0;
    let source: EventSource | null = null;

    const clearReconnect = () => {
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
    };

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
        onPollingFallbackRef.current?.();
      }, 5000);
    };

    const connect = () => {
      if (disposed) {
        return;
      }

      clearReconnect();
      source?.close();
      source = new EventSource(`/api/cases/${caseId}/stream`);

      source.onopen = () => {
        attempts = 0;
        clearPoll();
        setState((current) => ({
          ...current,
          connected: true,
          reconnecting: false
        }));
      };

      source.onmessage = (message) => {
        if (!message.data) {
          return;
        }

        const event = JSON.parse(message.data) as CaseEvent;
        setState((current) => ({
          connected: true,
          reconnecting: false,
          lastEvent: event,
          events: mergeEvents(current.events, event)
        }));
        onEventRef.current?.(event);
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

    setState({
      connected: false,
      reconnecting: false,
      lastEvent: null,
      events: []
    });
    connect();

    return () => {
      disposed = true;
      source?.close();
      clearPoll();
      clearReconnect();
    };
  }, [caseId]);

  return state;
}
