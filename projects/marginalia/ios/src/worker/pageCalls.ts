/**
 * The Worker's half of the Worker→page channel (shared/protocol.ts, PageCall).
 */
import type { FromWorker, PageCall, WireReply } from "../shared/protocol.js";

let nextId = 1;
const waiting = new Map<number, { resolve(value: unknown): void; reject(err: Error): void }>();
let post: (message: FromWorker) => void = () => {
  throw new Error("page calls are not connected");
};

export function connectPageCalls(send: (message: FromWorker) => void): void {
  post = send;
}

export function callPage<T = unknown>(call: PageCall): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
    post({ type: "call", id, call });
  });
}

export function settlePageCall(reply: WireReply): void {
  const entry = waiting.get(reply.id);
  if (!entry) return;
  waiting.delete(reply.id);
  if (reply.ok) entry.resolve(reply.result);
  else entry.reject(Object.assign(new Error(reply.error ?? "page call failed"), reply.code ? { code: reply.code } : {}));
}
