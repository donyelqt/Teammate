import type { ApiClient } from "./client";

export interface Call {
  method: string;
  path: string;
  body?: unknown;
}

export type FakeApi = ApiClient & { calls: Call[] };

/**
 * A minimal fake ApiClient that records calls and returns canned responses,
 * so repository tests assert the HTTP contract (path, method, body) without
 * a live backend.
 */
export function fakeApi(handler: (call: Call) => unknown): FakeApi {
  const calls: Call[] = [];
  const record = (method: string, path: string, body?: unknown): Promise<unknown> => {
    calls.push({ method, path, body });
    return Promise.resolve(handler({ method, path, body }));
  };
  const api = {
    get: (path: string) => record("GET", path),
    post: (path: string, body: unknown) => record("POST", path, body),
    patch: (path: string, body: unknown) => record("PATCH", path, body),
    delete: (path: string) => record("DELETE", path),
    putVoid: (path: string, body: unknown) => record("PUT", path, body),
    calls,
  };
  return api as unknown as FakeApi;
}