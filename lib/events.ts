export type CaseEvent = {
  id: string;
  caseId: string;
  type: string;
  createdAt: string;
  payload?: Record<string, unknown>;
};

export type CaseEventInput =
  | string
  | {
      type: string;
      payload?: Record<string, unknown>;
      createdAt?: string;
      id?: string;
    };

type Listener = (event: CaseEvent) => void;

const globalState = globalThis as typeof globalThis & {
  __claimrunnerEvents?: {
    listeners: Map<string, Set<Listener>>;
    history: Map<string, CaseEvent[]>;
  };
};

const state =
  globalState.__claimrunnerEvents ??
  (() => {
    const value = {
      listeners: new Map<string, Set<Listener>>(),
      history: new Map<string, CaseEvent[]>()
    };
    globalState.__claimrunnerEvents = value;
    return value;
  })();

export function publishCaseEvent(
  caseId: string,
  event: CaseEventInput,
  payload?: Record<string, unknown>
) {
  const normalized: CaseEvent =
    typeof event === "string"
      ? {
          id: crypto.randomUUID(),
          caseId,
          type: event,
          createdAt: new Date().toISOString(),
          payload
        }
      : {
          id: event.id ?? crypto.randomUUID(),
          caseId,
          type: event.type,
          createdAt: event.createdAt ?? new Date().toISOString(),
          payload: event.payload
        };

  const history = state.history.get(caseId) ?? [];
  history.push(normalized);
  state.history.set(caseId, history.slice(-100));

  const listeners = state.listeners.get(caseId);
  listeners?.forEach((listener) => listener(normalized));

  return normalized;
}

export function getCaseEventHistory(caseId: string) {
  return state.history.get(caseId) ?? [];
}

export function subscribeCaseEvents(caseId: string, callback: Listener) {
  const listeners = state.listeners.get(caseId) ?? new Set<Listener>();
  listeners.add(callback);
  state.listeners.set(caseId, listeners);

  return () => {
    const current = state.listeners.get(caseId);
    current?.delete(callback);
    if (current && current.size === 0) {
      state.listeners.delete(caseId);
    }
  };
}

export const subscribeToCase = subscribeCaseEvents;

export function clearCaseEventHistory(caseId?: string) {
  if (caseId) {
    state.history.delete(caseId);
    state.listeners.delete(caseId);
    return;
  }

  state.history.clear();
  state.listeners.clear();
}
