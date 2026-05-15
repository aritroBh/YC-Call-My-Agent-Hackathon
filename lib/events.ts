type Listener = (event: CaseEvent) => void;

export type CaseEvent = {
  id: string;
  caseId: string;
  type: string;
  createdAt: string;
  payload?: Record<string, unknown>;
};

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
  type: string,
  payload?: Record<string, unknown>
) {
  const event: CaseEvent = {
    id: crypto.randomUUID(),
    caseId,
    type,
    createdAt: new Date().toISOString(),
    payload
  };

  const history = state.history.get(caseId) ?? [];
  history.push(event);
  state.history.set(caseId, history.slice(-100));

  const listeners = state.listeners.get(caseId);
  listeners?.forEach((listener) => listener(event));
  return event;
}

export function getCaseEventHistory(caseId: string) {
  return state.history.get(caseId) ?? [];
}

export function subscribeToCase(caseId: string, listener: Listener) {
  const listeners = state.listeners.get(caseId) ?? new Set<Listener>();
  listeners.add(listener);
  state.listeners.set(caseId, listeners);

  return () => {
    const current = state.listeners.get(caseId);
    current?.delete(listener);
    if (current && current.size === 0) {
      state.listeners.delete(caseId);
    }
  };
}
