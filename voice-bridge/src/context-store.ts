import type { CallContext } from "./prompts";

export interface StoredCallContext {
  caseId: string;
  taskId: string;
  agentType: string;
  to: string;
  callContext: CallContext;
}

const store = new Map<string, StoredCallContext>();

export function setCallContext(taskId: string, ctx: StoredCallContext): void {
  store.set(taskId, ctx);
}

export function getCallContext(taskId: string): StoredCallContext | undefined {
  return store.get(taskId);
}

export function deleteCallContext(taskId: string): void {
  store.delete(taskId);
}
